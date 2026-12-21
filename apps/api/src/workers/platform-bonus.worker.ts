import { Worker } from "bullmq";
import { BonusService } from "../services/bonus.service.js";
import { LedgerReconciliationService } from "../services/ledger-reconciliation.service.js";
import { redisConnection, platformQueue } from "../queues.js";
import { config } from "../config.js";
import {
  USER_REGISTERED_JOB,
  KYC_VERIFIED_JOB,
  BONUS_EXPIRY_SWEEP_JOB,
  LEDGER_RECONCILIATION_JOB,
  type UserRegisteredJob,
  type KycVerifiedJob,
} from "@repo/shared";

/**
 * Single BullMQ worker for the bonus lifecycle domain events on the "platform"
 * queue (ADR-0006). Both events are emitted onto ONE queue, so there must be ONE
 * consumer that dispatches by job name — two competing workers would split the
 * queue and one could silently drop the other's jobs.
 *
 *   USER_REGISTERED    → create the PENDING registration grant (B-impl-2, no money)
 *   KYC_VERIFIED       → activate that grant: PENDING → ACTIVE + credit + expiry clock
 *                        (B-impl-3, the money move into the segregated BONUS bucket)
 *   BONUS_EXPIRY_SWEEP → repeatable tick: expire overdue grants + forfeit the bucket
 *                        (B-impl-7). Handled by THIS worker (dispatch-by-name), never a
 *                        second competing consumer.
 *   LEDGER_RECONCILIATION → repeatable daily tick (Phase D lite): assert the ledger
 *                        conservation invariants over the whole book, READ-ONLY, and
 *                        alert on divergence. It joins this single-worker dispatch
 *                        rather than spawning a second consumer — the load is a fixed
 *                        handful of aggregate queries once a day, so sharing the
 *                        concurrency-1 platform worker is correct, not a bottleneck.
 *
 * Fully decoupled from register()/admin-VERIFY: a failure here retries via BullMQ
 * and can never roll back or break an action that already committed. Returns null
 * when Redis is not configured (development / tests without a queue); the grant,
 * activation and sweep logic live in BonusService and are integration-tested directly
 * against Postgres (the NODE_ENV=test queue guard, T-03 precedent).
 */
export async function createPlatformBonusWorker(): Promise<Worker | null> {
  if (!redisConnection) return null;

  const service = new BonusService();
  const reconciliation = new LedgerReconciliationService();

  const worker = new Worker(
    "platform",
    async (job) => {
      if (job.name === USER_REGISTERED_JOB) {
        const { userId } = job.data as UserRegisteredJob;
        await service.createRegistrationGrant({ userId });
        return;
      }
      if (job.name === KYC_VERIFIED_JOB) {
        const { userId } = job.data as KycVerifiedJob;
        await service.activateRegistrationGrant({ userId });
        return;
      }
      if (job.name === BONUS_EXPIRY_SWEEP_JOB) {
        await service.sweepExpiredGrants();
        return;
      }
      if (job.name === LEDGER_RECONCILIATION_JOB) {
        await reconciliation.runReconciliation(new Date());
        return;
      }
      // Any other job name on the shared queue is not ours — ignore it.
    },
    {
      connection: redisConnection,
      concurrency: 1,
    }
  );

  // Register (or refresh) the repeatable expiry-sweep tick on the SAME queue this
  // worker consumes. Remove stale schedulers first so a cadence change doesn't leave
  // a duplicate tick (the odds-ingest precedent). No-op if the platform Queue is
  // absent (tests inject their own scheduling; the sweep is tested via BonusService).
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

  worker.on("failed", (job, err) => {
    console.error(
      `[platform-bonus-worker] job ${job?.id} (${job?.name}) failed after all attempts:`,
      err.message
    );
  });

  worker.on("error", (err) => {
    console.error("[platform-bonus-worker] error:", err.message);
  });

  return worker;
}
