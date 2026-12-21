import { ReconciliationService } from "../services/reconciliation.service.js";

let reconciliationTimer: NodeJS.Timeout | null = null;

/**
 * Schedules a daily reconciliation run.
 * Fires once at startup (after a short delay to let DB settle) then repeats
 * every 24 hours.
 *
 * The job covers the previous 25-hour window to account for clock drift and
 * ensure no transactions fall through the gap between runs.
 */
export function initReconciliationJob(): void {
  const service = new ReconciliationService();

  const run = async () => {
    const to = new Date();
    const from = new Date(to.getTime() - 25 * 60 * 60 * 1000); // 25-hour window

    try {
      const result = await service.runReconciliation(from, to);
      console.info(
        `[reconciliation-job] run ${result.runId} complete — ` +
        `checked ${result.totalChecked}, discrepancies ${result.discrepancyCount}`
      );
      if (result.discrepancyCount > 0) {
        console.warn(
          `[reconciliation-job] ⚠  ${result.discrepancyCount} discrepancy(ies) require manual review. ` +
          `runId=${result.runId}`
        );
      }
    } catch (err) {
      console.error("[reconciliation-job] run failed:", err);
    }
  };

  // Initial run after 60 s (let the server finish booting)
  const initialDelay = 60_000;
  const interval = 24 * 60 * 60 * 1000; // 24 h

  setTimeout(async () => {
    await run();
    reconciliationTimer = setInterval(run, interval);
  }, initialDelay);

  console.info("[reconciliation-job] scheduled — first run in 60 s, then every 24 h");
}

export function stopReconciliationJob(): void {
  if (reconciliationTimer) {
    clearInterval(reconciliationTimer);
    reconciliationTimer = null;
  }
}
