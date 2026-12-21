/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Palace Casino Catalog Sync Job
   Periodically synchronises providers and games list from Gold Palace API
   into the local database to keep the casino lobby catalog fresh.
   ───────────────────────────────────────────────────────────────────────────── */

import { PalaceSyncService } from "../services/palace-sync.service.js";

let syncTimer: NodeJS.Timeout | null = null;

export function initPalaceSyncJob(): void {
  const syncService = new PalaceSyncService();

  const run = async () => {
    console.info("[palace-sync-job] Starting scheduled Palace Casino catalog sync...");
    try {
      await syncService.syncAll();
      console.info("[palace-sync-job] Palace Casino catalog sync completed successfully.");
    } catch (err) {
      console.error("[palace-sync-job] Palace Casino catalog sync failed:", err);
    }
  };

  // Run every 6 hours (6 * 60 * 60 * 1000 ms)
  const interval = 6 * 60 * 60 * 1000;
  
  // First run after 2 minutes to let server start up
  setTimeout(async () => {
    await run();
    syncTimer = setInterval(run, interval);
  }, 120_000);

  console.info("[palace-sync-job] Scheduled Palace Casino catalog sync to run every 6 hours");
}

export function stopPalaceSyncJob(): void {
  if (syncTimer) {
    clearInterval(syncTimer);
    syncTimer = null;
  }
}
