import { redis } from "../../redis.js";
import { config } from "../../config.js";
import { prisma } from "@repo/db";
import type { EventExposure, SelectionExposure } from "@repo/shared";

export class ExposureService {
  /**
   * Record bet placement exposure in Redis
   */
  async addExposure(
    eventId: string,
    selectionId: string,
    potentialPayout: number,
    stakeAmount: number
  ): Promise<void> {
    if (!redis) return;

    const pipeline = redis.pipeline();

    // Increment selection potential payout liability
    pipeline.incrbyfloat(`exposure:selection:${selectionId}:payout`, potentialPayout);
    // Increment selection total stakes collected
    pipeline.incrbyfloat(`exposure:selection:${selectionId}:stakes`, stakeAmount);
    // Increment selection total bet count
    pipeline.incr(`exposure:selection:${selectionId}:count`);
    // Increment event-wide total stakes collected
    pipeline.incrbyfloat(`exposure:event:${eventId}:stakes`, stakeAmount);

    await pipeline.exec();
  }

  /**
   * Remove exposure (e.g. on bet cancellation or voiding)
   */
  async removeExposure(
    eventId: string,
    selectionId: string,
    potentialPayout: number,
    stakeAmount: number
  ): Promise<void> {
    if (!redis) return;

    const pipeline = redis.pipeline();

    // Decrement values (use negative values for incrbyfloat)
    pipeline.incrbyfloat(`exposure:selection:${selectionId}:payout`, -potentialPayout);
    pipeline.incrbyfloat(`exposure:selection:${selectionId}:stakes`, -stakeAmount);
    
    // Decrement count, clamping at 0
    const currentCount = await redis.get(`exposure:selection:${selectionId}:count`);
    const newCount = Math.max(0, (Number(currentCount || 0) - 1));
    pipeline.set(`exposure:selection:${selectionId}:count`, newCount);

    pipeline.incrbyfloat(`exposure:event:${eventId}:stakes`, -stakeAmount);

    await pipeline.exec();
  }

  /**
   * Get selection exposure details from Redis
   */
  async getSelectionExposure(selectionId: string, selectionName: string): Promise<SelectionExposure> {
    if (!redis) {
      return {
        selectionId,
        selectionName,
        potentialPayout: "0.00",
        betCount: 0,
        totalStaked: "0.00",
      };
    }

    const [payout, stakes, count] = await Promise.all([
      redis.get(`exposure:selection:${selectionId}:payout`),
      redis.get(`exposure:selection:${selectionId}:stakes`),
      redis.get(`exposure:selection:${selectionId}:count`),
    ]);

    return {
      selectionId,
      selectionName,
      potentialPayout: Math.max(0, Number(payout || 0)).toFixed(2),
      betCount: Math.max(0, Number(count || 0)),
      totalStaked: Math.max(0, Number(stakes || 0)).toFixed(2),
    };
  }

  /**
   * Compile and evaluate event-wide exposure and liability
   */
  async getEventExposure(eventId: string): Promise<EventExposure> {
    const defaultExposure: EventExposure = {
      eventId,
      selectionExposures: [],
      maxLiability: "0.00",
      totalStakes: "0.00",
      exposureRatio: 0,
    };

    // Load event selections to query
    const event = await prisma.sportEvent.findUnique({
      where: { id: eventId },
      include: {
        markets: {
          include: {
            selections: true,
          },
        },
      },
    });

    if (!event) {
      return defaultExposure;
    }

    const selectionExposures: SelectionExposure[] = [];
    let eventStakes = "0.00";

    if (redis) {
      const stakes = await redis.get(`exposure:event:${eventId}:stakes`);
      eventStakes = Math.max(0, Number(stakes || 0)).toFixed(2);
    }

    // Load exposures for each selection in event markets
    for (const market of event.markets) {
      for (const sel of market.selections) {
        const selExp = await this.getSelectionExposure(sel.id, sel.name);
        selectionExposures.push(selExp);
      }
    }

    // Max liability calculation:
    // Payouts within a single market are mutually exclusive (only one selection wins).
    // Therefore, the max liability of a market is the max potential payout of any selection in it.
    // Summing the max liability of each market gives the total event max liability.
    let totalMaxLiability = 0;

    for (const market of event.markets) {
      let marketMaxLiability = 0;
      for (const sel of market.selections) {
        const selExp = selectionExposures.find(s => s.selectionId === sel.id);
        if (selExp) {
          const payout = Number(selExp.potentialPayout);
          if (payout > marketMaxLiability) {
            marketMaxLiability = payout;
          }
        }
      }
      totalMaxLiability += marketMaxLiability;
    }

    const maxLimit = config.maxEventExposure; // default 500k
    const exposureRatio = maxLimit > 0 ? Math.min(1.0, totalMaxLiability / maxLimit) : 0;

    return {
      eventId,
      selectionExposures,
      maxLiability: totalMaxLiability.toFixed(2),
      totalStakes: eventStakes,
      exposureRatio,
    };
  }
}
