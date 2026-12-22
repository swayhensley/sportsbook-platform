import { SettlementService } from "../services/settlement.service.js";
import type { JobHandlers } from "./platform.worker.js";

/**
 * SETTLE_EVENT — async settlement of a whole event.
 *
 * Per-bet atomicity is guaranteed by SettlementService: each bet settles in its
 * own Prisma transaction, so a partial failure never leaves a bet half-paid.
 */
export function settlementHandlers(service = new SettlementService()): JobHandlers {
  return {
    SETTLE_EVENT: {
      process: async (job) => {
        await service.settleEvent(job.data);
      },
    },
  };
}
