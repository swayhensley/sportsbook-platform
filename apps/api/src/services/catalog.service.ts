import { EventStatus } from "@repo/db";
import type { CompiledEvent } from "@repo/shared";
import { CatalogRepository } from "../repositories/catalog.repository.js";
import { OddsQueryService } from "./odds/odds-query.service.js";

/**
 * Catalog (sports / events) read service backing the public §3.4 routes.
 * Route → service → repository; odds are delegated to OddsQueryService so the
 * compiled-odds logic stays in one place.
 */

export interface SportSummary {
  id: string;
  name: string;
  slug: string;
  displayOrder: number;
  activeEventCount: number;
}

export interface EventSummary {
  id: string;
  name: string;
  homeName: string | null;
  awayName: string | null;
  startsAt: string;
  status: string;
  competitionId: string | null;
}

export interface EventDetail extends EventSummary {
  sport: { id: string; name: string; slug: string };
  competition: { id: string; name: string } | null;
  markets: Array<{
    id: string;
    name: string;
    status: string;
    selections: Array<{ id: string; name: string; status: string; currentOdds: string | null }>;
  }>;
}

export interface EventListResult {
  items: EventSummary[];
  nextCursor: string | null;
}

export class CatalogService {
  private repo: CatalogRepository;
  private oddsQuery: OddsQueryService;

  constructor(deps?: { repo?: CatalogRepository; oddsQuery?: OddsQueryService }) {
    this.repo = deps?.repo ?? new CatalogRepository();
    this.oddsQuery = deps?.oddsQuery ?? new OddsQueryService();
  }

  async listSports(): Promise<SportSummary[]> {
    const sports = await this.repo.listSportsWithActiveCounts();
    return sports.map((s) => ({
      id: s.id,
      name: s.name,
      slug: s.slug,
      displayOrder: s.displayOrder,
      activeEventCount: s._count.events,
    }));
  }

  async listEventsForSport(params: {
    sportId: string;
    status?: EventStatus;
    cursor?: string;
    limit: number;
  }): Promise<EventListResult> {
    const rows = await this.repo.listEventsForSport(params);
    const hasMore = rows.length > params.limit;
    const page = hasMore ? rows.slice(0, params.limit) : rows;

    return {
      items: page.map((e) => ({
        id: e.id,
        name: e.name,
        homeName: e.homeName,
        awayName: e.awayName,
        startsAt: e.startsAt.toISOString(),
        status: e.status,
        competitionId: e.competitionId,
      })),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  /** Returns null when the event does not exist. */
  async getEvent(eventId: string): Promise<EventDetail | null> {
    const event = await this.repo.getEventWithMarkets(eventId);
    if (!event) return null;

    return {
      id: event.id,
      name: event.name,
      homeName: event.homeName,
      awayName: event.awayName,
      startsAt: event.startsAt.toISOString(),
      status: event.status,
      competitionId: event.competitionId,
      sport: event.sport,
      competition: event.competition,
      markets: event.markets.map((m) => ({
        id: m.id,
        name: m.name,
        status: m.status,
        selections: m.selections.map((sel) => ({
          id: sel.id,
          name: sel.name,
          status: sel.status,
          currentOdds: sel.currentOdds != null ? Number(sel.currentOdds).toFixed(2) : null,
        })),
      })),
    };
  }

  /** Compiled odds for all markets on an event (delegates to OddsQueryService). */
  async getEventOdds(eventId: string): Promise<CompiledEvent> {
    return this.oddsQuery.getEventOdds(eventId);
  }
}
