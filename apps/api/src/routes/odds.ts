import { FastifyInstance, FastifyPluginAsync } from "fastify";
import { OddsQueryService } from "../services/odds/odds-query.service.js";
import { OddsCompilerService } from "../services/odds/odds-compiler.service.js";
import { ODDS_API_SPORTS, getOddsSportTitle } from "@repo/shared";
import type { CompiledEvent, OddsMatch, OddsSport } from "@repo/shared";
import { prisma, EventStatus } from "@repo/db";
import { z } from "zod";
import { requireAdmin } from "../middleware/require-admin.js";

function getSelectionOdds(event: CompiledEvent, outcome: "home" | "draw" | "away"): string | null {
  const market = event.markets[0];
  if (!market) {
    return outcome === "draw" ? null : "—";
  }

  const selection = market.selections.find((item) => {
    const name = item.selectionName.toLowerCase();
    if (outcome === "draw") {
      return name === "draw";
    }
    if (outcome === "home") {
      return event.homeTeam ? name === event.homeTeam.toLowerCase() : false;
    }
    return event.awayTeam ? name === event.awayTeam.toLowerCase() : false;
  });

  if (!selection) {
    return outcome === "draw" ? null : "—";
  }

  return selection.compiledOdds;
}

function toOddsMatch(event: CompiledEvent): OddsMatch {
  const market = event.markets[0];
  const bookmakerCount = market
    ? Math.max(...market.selections.map((selection) => selection.sources.length), 0)
    : 0;

  return {
    id: event.eventId,
    sportKey: event.sportKey,
    sportTitle: getOddsSportTitle(event.sportKey),
    homeTeam: event.homeTeam ?? "Home",
    awayTeam: event.awayTeam ?? "Away",
    commenceTime: event.startsAt,
    isLive: event.status === "LIVE",
    odds: {
      home: getSelectionOdds(event, "home") ?? "—",
      draw: getSelectionOdds(event, "draw"),
      away: getSelectionOdds(event, "away") ?? "—",
    },
    bookmakerCount,
    homeScore: null,
    awayScore: null,
  };
}

export function getSupportedOddsSports(): OddsSport[] {
  return ODDS_API_SPORTS.map((sport) => ({
    key: sport.apiKey,
    group: sport.group,
    title: sport.title,
    description: `${sport.group} odds`,
    active: true,
  }));
}

async function getFrontendOddsMatches(sportKey: string): Promise<OddsMatch[]> {
  const events = await prisma.sportEvent.findMany({
    where: {
      sport: {
        slug: sportKey.includes("_") ? sportKey : { startsWith: sportKey }
      },
      status: { in: [EventStatus.SCHEDULED, EventStatus.LIVE, EventStatus.SUSPENDED] },
      startsAt: {
        gte: new Date(Date.now() - 2 * 60 * 60 * 1000),
      },
    },
    include: {
      sport: true,
      markets: {
        include: {
          selections: {
            orderBy: { createdAt: "asc" },
          },
          _count: {
            select: { selections: true },
          },
        },
      },
    },
    orderBy: { startsAt: "asc" },
    take: 80,
  });

  return events.map((event) => {
    const market = event.markets.find((item) => item.providerMarketId === "h2h") ?? event.markets[0];
    const selections = market?.selections ?? [];
    const marketsCount = Math.max(event.markets.length, market ? 1 : 0);

    const findSelection = (outcome: "home" | "draw" | "away") => {
      return selections.find((item) => {
        const providerId = item.providerSelectionId?.toLowerCase();
        if (providerId === outcome) return true;
        const name = item.name.toLowerCase();
        if (outcome === "draw") return name === "draw";
        if (outcome === "home") return event.homeName ? name === event.homeName.toLowerCase() : false;
        return event.awayName ? name === event.awayName.toLowerCase() : false;
      });
    };

    const homeSel = findSelection("home");
    const drawSel = findSelection("draw");
    const awaySel = findSelection("away");

    return {
      id: event.id,
      sportKey: event.sport.slug,
      sportTitle: getOddsSportTitle(event.sport.slug),
      homeTeam: event.homeName ?? "Home",
      awayTeam: event.awayName ?? "Away",
      commenceTime: event.startsAt.toISOString(),
      isLive: event.status === EventStatus.LIVE,
      odds: {
        home: homeSel?.currentOdds ? Number(homeSel.currentOdds).toFixed(2) : "—",
        homeSelectionId: homeSel?.id,
        draw: drawSel?.currentOdds ? Number(drawSel.currentOdds).toFixed(2) : null,
        drawSelectionId: drawSel?.id,
        away: awaySel?.currentOdds ? Number(awaySel.currentOdds).toFixed(2) : "—",
        awaySelectionId: awaySel?.id,
      },
      bookmakerCount: marketsCount,
      homeScore: null,
      awayScore: null,
    };
  });
}

export const oddsRoutes: FastifyPluginAsync = async (fastify: FastifyInstance) => {
  const oddsQueryService = new OddsQueryService();
  const oddsCompilerService = new OddsCompilerService();

  /**
   * GET /odds/:sportKey
   * Frontend-compatible odds endpoint.
   */
  fastify.get("/:sportKey", async (request, reply) => {
    const paramsSchema = z.object({
      sportKey: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid sportKey parameter",
      });
    }

    try {
      const matches = await getFrontendOddsMatches(paramsResult.data.sportKey);
      return {
        matches,
        sport: getSupportedOddsSports().find((sport) => sport.key === paramsResult.data.sportKey) ?? null,
        requestsRemaining: 0,
        lastUpdated: new Date().toISOString(),
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to fetch sport odds",
      });
    }
  });

  /**
   * GET /odds/events/:sportKey
   * Fetch compiled odds for all events in a sport
   */
  fastify.get("/events/:sportKey", async (request, reply) => {
    const paramsSchema = z.object({
      sportKey: z.string().min(1),
    });

    const querySchema = z.object({
      liveOnly: z.string().optional().transform((val: string | undefined) => val === "true"),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    const queryResult = querySchema.safeParse(request.query);

    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid sportKey parameter",
      });
    }

    const liveOnly = queryResult.success ? queryResult.data.liveOnly : false;
    const { sportKey } = paramsResult.data;

    try {
      const data = await oddsQueryService.getSportEventsOdds(sportKey, liveOnly);
      return {
        success: true,
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to fetch sport events odds",
      });
    }
  });

  // GET /odds/event/:eventId removed (B-15 de-dup, ADR-0001): canonical compiled
  // event odds is GET /api/v1/events/:eventId/odds (catalog → identical
  // oddsQueryService.getEventOdds). Callers use the canonical path.

  /**
   * GET /odds/selection/:selectionId
   * Fetch detailed compiled odds for a single selection (bet validation)
   */
  fastify.get("/selection/:selectionId", async (request, reply) => {
    const paramsSchema = z.object({
      selectionId: z.string().min(1),
    });

    const paramsResult = paramsSchema.safeParse(request.params);
    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid selectionId parameter",
      });
    }

    try {
      const data = await oddsQueryService.getSelectionOdds(paramsResult.data.selectionId);
      if (!data) {
        return reply.status(404).send({
          success: false,
          error: "Selection not found",
        });
      }
      return {
        success: true,
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to fetch selection odds",
      });
    }
  });

  /**
   * POST /odds/compile/:eventId
   * Trigger forced compilation for an event (admin route)
   */
  fastify.post("/compile/:eventId", { preHandler: [requireAdmin] }, async (request, reply) => {
    const paramsSchema = z.object({
      eventId: z.string().min(1),
    });

    const bodySchema = z.object({
      tier: z.enum(["TIER_1", "TIER_2", "TIER_3", "LIVE", "SPECIALS"]).optional(),
    }).optional();

    const paramsResult = paramsSchema.safeParse(request.params);
    const bodyResult = bodySchema.safeParse(request.body);

    if (!paramsResult.success) {
      return reply.status(400).send({
        success: false,
        error: "Invalid eventId parameter",
      });
    }

    const tier = bodyResult.success ? bodyResult.data?.tier : undefined;

    try {
      const data = await oddsCompilerService.compileEventOdds(paramsResult.data.eventId, tier);
      return {
        success: true,
        message: "Compilation successful",
        data,
      };
    } catch (error: any) {
      fastify.log.error(error);
      return reply.status(500).send({
        success: false,
        error: error.message || "Failed to compile event odds",
      });
    }
  });
};
