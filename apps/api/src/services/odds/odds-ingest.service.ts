import { OddsRepository } from "../../repositories/odds.repository.js";
import { OddsCompilerService } from "./odds-compiler.service.js";
import type { OddsProvider, OddsIngestionResult, ProviderEvent } from "@repo/shared";
import { EventStatus, MarketStatus, SelectionStatus } from "@repo/db";
import { planFeaturedMarkets } from "./featured-markets.js";
import { isSettleableMarketType } from "@repo/shared";

interface SnapshotInsert {
  selectionId: string;
  odds: number;
  source: string;
  capturedAt: Date;
}

export class OddsIngestService {
  private oddsRepository: OddsRepository;
  private oddsCompiler: OddsCompilerService;
  private provider: OddsProvider;

  constructor(provider: OddsProvider) {
    this.provider = provider;
    this.oddsRepository = new OddsRepository();
    this.oddsCompiler = new OddsCompilerService();
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
  }

  /**
   * Ingest the FEATURED market families for one event (ADR-0002, B2): 1X2,
   * Over/Under (one Market per line), and handicaps. Markets are validated at
   * the provider boundary (Zod, inside planFeaturedMarkets) before any write, so
   * malformed payloads are recorded as errors and never persisted as corrupt
   * markets. DATA LAYER ONLY — these markets are not bet-placeable until B3.
   */
  private async ingestEventMarkets(
    eventId: string,
    apiEvent: ProviderEvent,
    isLive: boolean,
    result: OddsIngestionResult
  ): Promise<void> {
    const plan = planFeaturedMarkets(apiEvent);
    result.errors.push(...plan.errors);

    for (const planned of plan.markets.values()) {
      // Enablement allowlist (B3a): a market is OPEN (bettable) IFF its type is in
      // SETTLEABLE_MARKET_TYPES — i.e. a grader exists for it. Everything else is
      // SUSPENDED and can never be bet on (bet.service rejects status !== OPEN;
      // the compiler skips non-OPEN markets). Handicaps are out of the allowlist.
      const status = isSettleableMarketType(planned.marketType)
        ? MarketStatus.OPEN
        : MarketStatus.SUSPENDED;
      const dbMarket = await this.oddsRepository.upsertMarket({
        eventId,
        providerMarketId: planned.providerMarketId,
        name: planned.name,
        marketType: planned.marketType,
        line: planned.line,
        status,
        isLive,
      });

      const roleToSelectionId = new Map<string, string>();
      for (const sel of planned.selections.values()) {
        const dbSel = await this.oddsRepository.upsertSelection({
          marketId: dbMarket.id,
          providerSelectionId: sel.role,
          name: sel.name,
          status: SelectionStatus.ACTIVE,
        });
        roleToSelectionId.set(sel.role, dbSel.id);
        result.selectionsUpdated++;
      }

      const snapshots: SnapshotInsert[] = [];
      for (const snap of planned.snapshots) {
        const selectionId = roleToSelectionId.get(snap.role);
        if (!selectionId) continue;
        snapshots.push({ selectionId, odds: snap.odds, source: snap.source, capturedAt: new Date() });
      }
      await this.oddsRepository.createOddsSnapshots(snapshots);
      result.snapshotsCreated += snapshots.length;
    }
  }

  async ingestSportOdds(sportKey: string): Promise<OddsIngestionResult> {
    const startTime = Date.now();
    const result: OddsIngestionResult = {
      sportKey,
      eventsProcessed: 0,
      selectionsUpdated: 0,
      snapshotsCreated: 0,
      errors: [],
      durationMs: 0,
    };

    try {
      const events = await this.provider.getEvents(sportKey);

      const firstEvent = events[0];
      if (firstEvent) {
        await this.oddsRepository.upsertSport({
          externalId: firstEvent.sport_key,
          name: firstEvent.sport_title,
          slug: firstEvent.sport_key,
        });
      }

      for (const apiEvent of events) {
        try {
          const sport = await this.oddsRepository.findSportBySlug(apiEvent.sport_key);
          if (!sport) continue;

          const compSlug = this.slugify(apiEvent.sport_title);
          const competition = await this.oddsRepository.upsertCompetition({
            sportId: sport.id,
            externalId: compSlug,
            name: apiEvent.sport_title,
          });

          const commenceTime = new Date(apiEvent.commence_time);
          const isLive = commenceTime <= new Date();
          const status = isLive ? EventStatus.LIVE : EventStatus.SCHEDULED;

          const event = await this.oddsRepository.upsertEvent({
            sportId: sport.id,
            competitionId: competition.id,
            externalId: apiEvent.id,
            name: `${apiEvent.home_team} vs ${apiEvent.away_team}`,
            homeName: apiEvent.home_team,
            awayName: apiEvent.away_team,
            startsAt: commenceTime,
            status,
          });

          result.eventsProcessed++;

          await this.ingestEventMarkets(event.id, apiEvent, isLive, result);

          await this.oddsCompiler.compileEventOdds(event.id);

        } catch (eventError: any) {
          result.errors.push(`Failed processing event ${apiEvent.id}: ${eventError.message}`);
        }
      }

    } catch (globalError: any) {
      result.errors.push(`Ingest failed: ${globalError.message}`);
    }

    result.durationMs = Date.now() - startTime;
    return result;
  }

  /**
   * Ingest odds for multiple sport keys in as few provider HTTP calls as possible.
   * Uses the provider's getBatchedEvents() when available (OddsPapiProvider batches
   * all soccer leagues into one request); falls back to sequential per-sport calls.
   */
  async ingestSportsBatch(sportKeys: string[]): Promise<OddsIngestionResult> {
    const startTime = Date.now();
    const result: OddsIngestionResult = {
      sportKey: "batch:" + sportKeys.join(","),
      eventsProcessed: 0,
      selectionsUpdated: 0,
      snapshotsCreated: 0,
      errors: [],
      durationMs: 0,
    };

    try {
      let events: ProviderEvent[];

      if (typeof (this.provider as any).getBatchedEvents === "function") {
        events = await (this.provider as any).getBatchedEvents(sportKeys);
      } else {
        events = [];
        for (const sportKey of sportKeys) {
          try {
            const sportEvents = await this.provider.getEvents(sportKey);
            events.push(...sportEvents);
          } catch (sportError: any) {
            result.errors.push(`getEvents(${sportKey}) failed: ${sportError.message}`);
          }
        }
      }

      // Upsert each sport exactly once
      const sportKeysSeen = new Set<string>();
      for (const apiEvent of events) {
        if (!sportKeysSeen.has(apiEvent.sport_key)) {
          await this.oddsRepository.upsertSport({
            externalId: apiEvent.sport_key,
            name: apiEvent.sport_title,
            slug: apiEvent.sport_key,
          });
          sportKeysSeen.add(apiEvent.sport_key);
        }
      }

      // Pre-upsert all unique competitions sequentially to prevent concurrent transaction deadlock
      const uniqueComps = new Map<string, { sportKey: string; sportTitle: string }>();
      for (const apiEvent of events) {
        const compSlug = this.slugify(apiEvent.sport_title);
        uniqueComps.set(compSlug, {
          sportKey: apiEvent.sport_key,
          sportTitle: apiEvent.sport_title,
        });
      }

      for (const [compSlug, info] of uniqueComps.entries()) {
        const sport = await this.oddsRepository.findSportBySlug(info.sportKey);
        if (sport) {
          await this.oddsRepository.upsertCompetition({
            sportId: sport.id,
            externalId: compSlug,
            name: info.sportTitle,
          });
        }
      }

      // Helper function to process items in batches concurrently
      const runInChunks = async <T>(items: T[], batchSize: number, fn: (item: T) => Promise<void>) => {
        for (let i = 0; i < items.length; i += batchSize) {
          const chunk = items.slice(i, i + batchSize);
          await Promise.all(chunk.map(fn));
        }
      };

      // Process events in chunks of 10 concurrently
      await runInChunks(events, 10, async (apiEvent) => {
        try {
          const sport = await this.oddsRepository.findSportBySlug(apiEvent.sport_key);
          if (!sport) return;

          const compSlug = this.slugify(apiEvent.sport_title);
          const competition = await this.oddsRepository.upsertCompetition({
            sportId: sport.id,
            externalId: compSlug,
            name: apiEvent.sport_title,
          });

          const commenceTime = new Date(apiEvent.commence_time);
          const isLive = commenceTime <= new Date();
          const status = isLive ? EventStatus.LIVE : EventStatus.SCHEDULED;

          const event = await this.oddsRepository.upsertEvent({
            sportId: sport.id,
            competitionId: competition.id,
            externalId: apiEvent.id,
            name: `${apiEvent.home_team} vs ${apiEvent.away_team}`,
            homeName: apiEvent.home_team,
            awayName: apiEvent.away_team,
            startsAt: commenceTime,
            status,
          });

          result.eventsProcessed++;

          await this.ingestEventMarkets(event.id, apiEvent, isLive, result);

          await this.oddsCompiler.compileEventOdds(event.id);
        } catch (eventError: any) {
          result.errors.push(`Failed processing event ${apiEvent.id}: ${eventError.message}`);
        }
      });
    } catch (globalError: any) {
      result.errors.push(`Batch ingest failed: ${globalError.message}`);
    }

    result.durationMs = Date.now() - startTime;
    return result;
  }
}
