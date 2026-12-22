import { BonusService } from "../services/bonus.service.js";
import { LedgerReconciliationService } from "../services/ledger-reconciliation.service.js";
import { platformQueue } from "../queues.js";
import { config } from "../config.js";
import {
  USER_REGISTERED_JOB,
  KYC_VERIFIED_JOB,
  BONUS_EXPIRY_SWEEP_JOB,
  LEDGER_RECONCILIATION_JOB,
  type UserRegisteredJob,
  type KycVerifiedJob,
} from "@repo/shared";
import type { JobHandlers } from "./platform.worker.js";

/**
 * Bonus lifecycle and ledger jobs (ADR-0006), run by the single platform worker.
 *
 *   USER_REGISTERED    → create the PENDING registration grant (B-impl-2, no money)
 *   KYC_VERIFIED       → activate that grant: PENDING → ACTIVE + credit + expiry clock
 *                        (B-impl-3, the money move into the segregated BONUS bucket)
 *   BONUS_EXPIRY_SWEEP → repeatable tick: expire overdue grants + forfeit the bucket
 *                        (B-impl-7)
 *   LEDGER_RECONCILIATION → repeatable daily tick (Phase D lite): assert the ledger
 *                        conservation invariants over the whole book, READ-ONLY, and
 *                        alert on divergence.
 *
 * Fully decoupled from register()/admin-VERIFY: a failure here retries via BullMQ
 * and can never roll back or break an action that already committed. The logic lives
 * in BonusService and is integration-tested directly against Postgres.
 */
export function platformBonusHandlers(
  service = new BonusService(),
  reconciliation = new LedgerReconciliationService()
): JobHandlers {
  return {
    [USER_REGISTERED_JOB]: {
      process: async (job) => {
        const { userId } = job.data as UserRegisteredJob;
        await service.createRegistrationGrant({ userId });
      },
    },
    [KYC_VERIFIED_JOB]: {
      process: async (job) => {
        const { userId } = job.data as KycVerifiedJob;
        await service.activateRegistrationGrant({ userId });
      },
    },
    [BONUS_EXPIRY_SWEEP_JOB]: {
      process: async () => {
        await service.sweepExpiredGrants();
      },
    },
    [LEDGER_RECONCILIATION_JOB]: {
      process: async () => {
        await reconciliation.runReconciliation(new Date());
      },
    },
  };
}

/**
 * Register (or refresh) the repeatable ticks. Stale schedulers are removed first so
 * a cadence change doesn't leave a duplicate tick. No-op without a queue.
 */
export async function schedulePlatformBonusJobs(): Promise<void> {
  if (platformQueue) {
    const schedulers = await platformQueue.getJobSchedulers();
    for (const s of schedulers) {
      if (s.name === BONUS_EXPIRY_SWEEP_JOB || s.name === LEDGER_RECONCILIATION_JOB) {
        await platformQueue.removeJobScheduler(s.key);
      }
    }
    await platformQueue.add(
      BONUS_EXPIRY_SWEEP_JOB,
      {},
      {
        repeat: { every: config.bonusExpirySweepIntervalMs },
        removeOnComplete: true,
        removeOnFail: true,
      }
    );
    await platformQueue.add(
      LEDGER_RECONCILIATION_JOB,
      {},
      {
        repeat: { every: config.reconciliationIntervalMs },
        removeOnComplete: true,
        removeOnFail: true,
      }
    );
    console.log(
      `[platform-bonus-worker] expiry sweep scheduled every ${config.bonusExpirySweepIntervalMs / 1000}s; ` +
        `ledger reconciliation every ${config.reconciliationIntervalMs / 1000}s`
    );
  }
}
