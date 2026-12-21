import { OddsRepository } from "../../repositories/odds.repository.js";
import { redis } from "../../redis.js";
import { config } from "../../config.js";
import { platformQueue } from "../../queues.js";
import type { 
  EventTier, 
  CompiledEvent, 
  CompiledMarket, 
  CompiledOdds, 
  OddsSource 
} from "@repo/shared";
import { EventStatus, MarketStatus, SelectionStatus, Selection } from "@repo/db";

export class OddsCompilerService {
  private oddsRepository: OddsRepository;

  constructor() {
    this.oddsRepository = new OddsRepository();
  }

  /**
   * Determine the event tier based on sport, competition, or status
   */
  private determineEventTier(event: {
    sport: { slug: string };
    competition?: { name: string } | null;
    status: EventStatus;
  }): EventTier {
    if (event.status === EventStatus.LIVE) {
      return "LIVE";
    }

    const sportSlug = event.sport.slug.toLowerCase();
    const compName = (event.competition?.name || "").toLowerCase();

    // Tier 1: World Cup, EPL, Champions League, NBA, etc.
    if (
      compName.includes("world cup") ||
      compName.includes("premier league") ||
      compName.includes("champions league") ||
      compName.includes("nba") ||
      sportSlug === "soccer-world-cup" ||
      sportSlug === "soccer-epl"
    ) {
      return "TIER_1";
    }

    // Tier 2: La Liga, Bundesliga, Serie A, standard leagues
    if (
      compName.includes("la liga") ||
      compName.includes("bundesliga") ||
      compName.includes("serie a") ||
      compName.includes("ligue 1") ||
      sportSlug === "basketball-nba" ||
      sportSlug === "cricket-ipl"
    ) {
      return "TIER_2";
    }

    // Tier 3: All other standard pre-match sports/competitions
    return "TIER_3";
  }

  /**
   * Redis cache TTL for compiled odds, aligned to the adaptive poll interval so
   * that stale odds expire and markets suspend when the poller is quota-blocked
   * rather than silently serving wrong prices.
   *
   * TTLs are set slightly longer than the corresponding poll interval:
   *   LIVE      (poll 120 s)  → 130 s
   *   IMMINENT  (poll 180 s)  → 200 s
   *   TODAY     (poll 900 s)  → 960 s
   *   FUTURE    (poll 7200 s) → 7 500 s
   */
  private getCacheTtl(event: { status: EventStatus; startsAt: Date }): number {
    if (event.status === EventStatus.LIVE) return 130;
    const hoursUntil = (event.startsAt.getTime() - Date.now()) / 3_600_000;
    if (hoursUntil < 2)  return 200;
    if (hoursUntil < 24) return 960;
    return 7_500;
  }

  /**
   * Get target overround multiplier based on event tier
   */
  private getTargetOverround(tier: EventTier): number {
    switch (tier) {
      case "TIER_1":
        return config.marginTier1; // default 1.06
      case "TIER_2":
        return config.marginTier2; // default 1.08
      case "TIER_3":
        return config.marginTier3; // default 1.10
      case "LIVE":
        return config.marginLive;  // default 1.12
      case "SPECIALS":
        return config.marginSpecials; // default 1.15
      default:
        return 1.08;
    }
  }

  /**
   * Compile odds for a single event and cache results in Redis and DB
   */
  async compileEventOdds(eventId: string, forceTier?: EventTier): Promise<CompiledEvent> {
    const event = await this.oddsRepository.getEventWithOdds(eventId);
    if (!event) {
      throw new Error(`Event not found: ${eventId}`);
    }

    const tier = forceTier || this.determineEventTier({
      sport: event.sport,
      competition: event.competition,
      status: event.status,
    });

    const targetOverround = this.getTargetOverround(tier);
    const compiledMarkets: CompiledMarket[] = [];

    // Extract all selection IDs for batch querying snapshots
    const selectionIds: string[] = [];
    for (const market of event.markets) {
      for (const sel of market.selections) {
        selectionIds.push(sel.id);
      }
    }

    // Fetch latest snapshots for all selections in this event
    const snapshots = await this.oddsRepository.getLatestSnapshotsForSelections(selectionIds);

    // Group snapshots by selectionId -> source -> latest snapshot data
    // Snapshots are fetched ordered by capturedAt desc, so the first entry we see is the latest
    const selectionSourceLatest = new Map<string, Map<string, { odds: number; capturedAt: Date }>>();

    for (const snap of snapshots) {
      const selId = snap.selectionId;
      const source = (snap.source || "unknown").toLowerCase();
      
      if (!selectionSourceLatest.has(selId)) {
        selectionSourceLatest.set(selId, new Map());
      }
      
      const sourceMap = selectionSourceLatest.get(selId)!;
      if (!sourceMap.has(source)) {
        sourceMap.set(source, {
          odds: Number(snap.odds),
          capturedAt: snap.capturedAt,
        });
      }
    }

    // Compile each market
    for (const market of event.markets) {
      if (market.status !== MarketStatus.OPEN) {
        continue;
      }

      const selections = market.selections.filter((s: Selection) => s.status === SelectionStatus.ACTIVE);
      if (selections.length === 0) {
        continue;
      }

      const marketSelIds = selections.map((s: Selection) => s.id);
      
      // Determine what bookmaker sources we have and if they have complete odds for this market
      const sourcesForMarket = new Set<string>();
      for (const selId of marketSelIds) {
        const sourceMap = selectionSourceLatest.get(selId);
        if (sourceMap) {
          for (const src of sourceMap.keys()) {
            sourcesForMarket.add(src);
          }
        }
      }

      // Check which sources are complete (have odds for all active selections in this market)
      const completeSources: string[] = [];
      for (const src of sourcesForMarket) {
        let isComplete = true;
        for (const selId of marketSelIds) {
          const sourceMap = selectionSourceLatest.get(selId);
          if (!sourceMap || !sourceMap.has(src)) {
            isComplete = false;
            break;
          }
        }
        if (isComplete) {
          completeSources.push(src);
        }
      }

      const sharpSource = config.sharpSource.toLowerCase();
      const hasSharpSource = completeSources.includes(sharpSource);
      
      const trueProbabilities = new Map<string, number>(); // selectionId -> true probability
      const compiledSelections: CompiledOdds[] = [];
      const sourcesUsed = new Set<string>();

      // 1. Math pipeline to extract true probability
      if (hasSharpSource) {
        // Option A: Use Pinnacle/Sharp source exclusively
        let impliedSum = 0;
        const impliedProbs = new Map<string, number>();

        for (const sel of selections) {
          const snap = selectionSourceLatest.get(sel.id)!.get(sharpSource)!;
          const implied = 1 / snap.odds;
          impliedProbs.set(sel.id, implied);
          impliedSum += implied;
        }

        // Normalize to sum = 1.0 (remove vig)
        for (const sel of selections) {
          const implied = impliedProbs.get(sel.id)!;
          trueProbabilities.set(sel.id, implied / impliedSum);
        }
        sourcesUsed.add(sharpSource);
      } else if (completeSources.length > 0) {
        // Option B: Pinnacle is missing, average true probabilities from other complete sources
        const selectionTrueProbsAccumulator = new Map<string, number>();
        for (const selId of marketSelIds) {
          selectionTrueProbsAccumulator.set(selId, 0);
        }

        for (const src of completeSources) {
          let sourceImpliedSum = 0;
          const sourceImplieds = new Map<string, number>();
          
          for (const sel of selections) {
            const snap = selectionSourceLatest.get(sel.id)!.get(src)!;
            const implied = 1 / snap.odds;
            sourceImplieds.set(sel.id, implied);
            sourceImpliedSum += implied;
          }

          for (const sel of selections) {
            const trueProb = sourceImplieds.get(sel.id)! / sourceImpliedSum;
            selectionTrueProbsAccumulator.set(
              sel.id, 
              selectionTrueProbsAccumulator.get(sel.id)! + trueProb
            );
          }
          sourcesUsed.add(src);
        }

        // Divide by number of complete sources to get average
        for (const sel of selections) {
          const avgTrueProb = selectionTrueProbsAccumulator.get(sel.id)! / completeSources.length;
          trueProbabilities.set(sel.id, avgTrueProb);
        }
      } else {
        // Option C: No complete sources. Take best available odds (highest odds = lowest implied prob)
        // or fall back to DB currentOdds if snapshots are completely empty.
        let hasAnySnapshots = false;
        const bestOddsMap = new Map<string, { odds: number; source: string }>();

        for (const sel of selections) {
          const sourceMap = selectionSourceLatest.get(sel.id);
          if (sourceMap && sourceMap.size > 0) {
            hasAnySnapshots = true;
            let maxOdds = 0;
            let maxSource = "unknown";
            for (const [src, data] of sourceMap.entries()) {
              if (data.odds > maxOdds) {
                maxOdds = data.odds;
                maxSource = src;
              }
            }
            bestOddsMap.set(sel.id, { odds: maxOdds, source: maxSource });
          }
        }

        if (hasAnySnapshots && bestOddsMap.size === selections.length) {
          let impliedSum = 0;
          const impliedProbs = new Map<string, number>();

          for (const sel of selections) {
            const data = bestOddsMap.get(sel.id)!;
            const implied = 1 / data.odds;
            impliedProbs.set(sel.id, implied);
            impliedSum += implied;
            sourcesUsed.add(data.source);
          }

          for (const sel of selections) {
            const implied = impliedProbs.get(sel.id)!;
            trueProbabilities.set(sel.id, implied / impliedSum);
          }
        } else {
          // Option D: Fallback to DB currentOdds if available, else equal probability
          let dbImpliedSum = 0;
          const dbImplieds = new Map<string, number>();
          let hasDbOdds = true;

          for (const sel of selections) {
            const odds = sel.currentOdds ? Number(sel.currentOdds) : 0;
            if (odds > 1.0) {
              const implied = 1 / odds;
              dbImplieds.set(sel.id, implied);
              dbImpliedSum += implied;
            } else {
              hasDbOdds = false;
              break;
            }
          }

          if (hasDbOdds && dbImpliedSum > 0) {
            for (const sel of selections) {
              const implied = dbImplieds.get(sel.id)!;
              trueProbabilities.set(sel.id, implied / dbImpliedSum);
            }
            sourcesUsed.add("database_fallback");
          } else {
            // Equal probability default
            const equalProb = 1 / selections.length;
            for (const sel of selections) {
              trueProbabilities.set(sel.id, equalProb);
            }
            sourcesUsed.add("equal_probability_default");
          }
        }
      }

      // 2. Apply target overround to get Sportsbook Platform compiled odds
      let actualOverroundAccumulator = 0;
      const initialCompiled = selections.map((sel: Selection) => {
        const trueProb = trueProbabilities.get(sel.id)!;
        const impliedProb = trueProb * targetOverround;
        const rawCompiledOdds = 1 / impliedProb;
        
        // Cap compiled odds to be at least 1.01
        const finalOdds = Math.max(1.01, Math.round(rawCompiledOdds * 100) / 100);
        actualOverroundAccumulator += 1 / finalOdds;

        return {
          sel,
          trueProb,
          impliedProb,
          finalOdds,
        };
      });

      // Format compiled selections and update database
      for (const item of initialCompiled) {
        const { sel, trueProb, impliedProb, finalOdds } = item;

        // Collect all odds sources to return in API
        const sourcesList: OddsSource[] = [];
        const sourceMap = selectionSourceLatest.get(sel.id);
        if (sourceMap) {
          for (const [src, data] of sourceMap.entries()) {
            sourcesList.push({
              bookmaker: src,
              odds: data.odds,
              lastUpdated: data.capturedAt.toISOString(),
            });
          }
        }

        const compiledOddsStr = finalOdds.toFixed(2);
        
        // Update database with Sportsbook Platform's compiled odds and true probability
        await this.oddsRepository.upsertSelection({
          marketId: market.id,
          providerSelectionId: sel.providerSelectionId || "",
          name: sel.name,
          currentOdds: finalOdds,
          probability: trueProb,
        });

        const cacheTTL = this.getCacheTtl(event);
        const cacheKey = `odds:selection:${sel.id}`;
        
        if (redis) {
          const cachedData = {
            selectionId: sel.id,
            compiledOdds: compiledOddsStr,
            trueProbability: trueProb.toFixed(8),
            marginApplied: targetOverround,
            sharpSource: hasSharpSource ? sharpSource : [...sourcesUsed].join(","),
            bestSourceOdds: sourcesList.length > 0 ? Math.max(...sourcesList.map(s => s.odds)).toFixed(2) : compiledOddsStr,
            compiledAt: new Date().toISOString(),
            ttl: cacheTTL,
          };
          redis.setex(cacheKey, cacheTTL, JSON.stringify(cachedData)).catch(() => {});
        }

        compiledSelections.push({
          selectionId: sel.id,
          selectionName: sel.name,
          compiledOdds: compiledOddsStr,
          trueProbability: trueProb.toFixed(6),
          impliedProbability: impliedProb.toFixed(6),
          marginApplied: targetOverround,
          sharpSource: hasSharpSource ? sharpSource : [...sourcesUsed].join(", "),
          sources: sourcesList,
          bestSourceOdds: sourcesList.length > 0 ? Math.max(...sourcesList.map(s => s.odds)).toFixed(2) : compiledOddsStr,
          compiledAt: new Date().toISOString(),
        });
      }

      compiledMarkets.push({
        marketId: market.id,
        marketName: market.name,
        eventId: event.id,
        overround: actualOverroundAccumulator.toFixed(4),
        isLive: market.isLive,
        tier,
        selections: compiledSelections,
      });
    }

    const compiledEvent: CompiledEvent = {
      eventId: event.id,
      eventName: event.name,
      homeTeam: event.homeName,
      awayTeam: event.awayName,
      sportKey: event.sport.slug,
      competitionName: event.competition?.name || null,
      startsAt: event.startsAt.toISOString(),
      status: event.status,
      markets: compiledMarkets,
      compiledAt: new Date().toISOString(),
    };

    // Cache the entire compiled event structure in Redis
    if (redis) {
      redis.setex(`odds:event:${event.id}`, this.getCacheTtl(event), JSON.stringify(compiledEvent)).catch(() => {});
    }

    // Publish ODDS_COMPILED event via BullMQ
    if (platformQueue) {
      platformQueue.add("ODDS_COMPILED", {
        eventId: event.id,
        sportKey: event.sport.slug,
        compiledAt: compiledEvent.compiledAt,
      }).catch(() => {});
    }

    return compiledEvent;
  }
}
