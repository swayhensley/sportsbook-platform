import { OddsRepository } from "../../repositories/odds.repository.js";
import { OddsCompilerService } from "./odds-compiler.service.js";
import { redis } from "../../redis.js";
import type { CompiledEvent, CachedSelectionOdds } from "@repo/shared";
import { prisma, EventStatus } from "@repo/db";

export class OddsQueryService {
  private oddsRepository: OddsRepository;
  private oddsCompiler: OddsCompilerService;

  constructor() {
    this.oddsRepository = new OddsRepository();
    this.oddsCompiler = new OddsCompilerService();
  }

  /**
   * Fetch compiled odds for a single event, falling back to database compilation on cache miss
   */
  async getEventOdds(eventId: string): Promise<CompiledEvent> {
    if (redis) {
      try {
        const cached = await redis.get(`odds:event:${eventId}`);
        if (cached) return JSON.parse(cached) as CompiledEvent;
      } catch {
        // Redis unavailable — compile from DB
      }
    }

    // Cache miss or Redis unavailable -> Compile on the fly
    return this.oddsCompiler.compileEventOdds(eventId);
  }

  /**
   * Fetch compiled odds for all events in a sport, with cache-first resolution
   */
  async getSportEventsOdds(sportKey: string, liveOnly: boolean = false): Promise<CompiledEvent[]> {
    // 1. Fetch matching events from the database
    const statuses = liveOnly 
      ? [EventStatus.LIVE] 
      : [EventStatus.SCHEDULED, EventStatus.LIVE, EventStatus.SUSPENDED];

    const events = await prisma.sportEvent.findMany({
      where: {
        sport: { slug: sportKey },
        status: { in: statuses },
        startsAt: {
          // Keep it to events starting within past 2 hours or in the future
          gte: new Date(Date.now() - 2 * 60 * 60 * 1000)
        }
      },
      select: { id: true },
      orderBy: { startsAt: "asc" }
    });

    const compiledEvents: CompiledEvent[] = [];

    // 2. Fetch compile data for each event, with cache resolution
    for (const ev of events) {
      try {
        const compiled = await this.getEventOdds(ev.id);
        compiledEvents.push(compiled);
      } catch (err) {
        console.error(`Failed to compile/get odds for event ${ev.id}:`, err);
      }
    }

    return compiledEvents;
  }

  /**
   * Fetch compiled odds for a single selection (used for bet slip odds verification)
   */
  async getSelectionOdds(selectionId: string): Promise<CachedSelectionOdds | null> {
    const cacheKey = `odds:selection:${selectionId}`;

    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) return JSON.parse(cached) as CachedSelectionOdds;
      } catch {
        // Redis unavailable — proceed to DB compilation
      }
    }

    // Cache miss -> find selection and compile event odds to populate cache
    const selection = await prisma.selection.findUnique({
      where: { id: selectionId },
      include: {
        market: {
          select: { eventId: true }
        }
      }
    });

    if (!selection) {
      return null;
    }

    // Compile entire event odds to hydrate this selection in Redis
    await this.oddsCompiler.compileEventOdds(selection.market.eventId);

    // Try reading again from cache
    if (redis) {
      try {
        const cached = await redis.get(cacheKey);
        if (cached) return JSON.parse(cached) as CachedSelectionOdds;
      } catch {
        // Redis unavailable — build inline return from DB
      }
    }

    // If Redis is still missing/unavailable, build inline return object
    const updatedSel = await prisma.selection.findUnique({
      where: { id: selectionId },
    });

    if (!updatedSel || !updatedSel.currentOdds) {
      return null;
    }

    return {
      selectionId: updatedSel.id,
      compiledOdds: Number(updatedSel.currentOdds).toFixed(2),
      trueProbability: (updatedSel.probability ? Number(updatedSel.probability) : 0.5).toFixed(8),
      marginApplied: 1.08,
      sharpSource: "database_fallback",
      bestSourceOdds: Number(updatedSel.currentOdds).toFixed(2),
      compiledAt: updatedSel.updatedAt.toISOString(),
      ttl: 5,
    };
  }
}
