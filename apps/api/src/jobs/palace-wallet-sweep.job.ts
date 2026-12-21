/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Palace Casino Wallet Sweep Job
   Finds active Palace casino sessions older than 2 hours and ends them,
   recovering any stuck funds in user transfer wallets.
   ───────────────────────────────────────────────────────────────────────────── */

import { prisma } from "@repo/db";
import { CasinoService } from "../services/casino.service.js";

let sweepTimer: NodeJS.Timeout | null = null;

export function initPalaceWalletSweepJob(): void {
  const casinoService = new CasinoService();

  const run = async () => {
    console.info("[palace-wallet-sweep] Running stuck session sweep...");
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);

    try {
      const stuckSessions = await prisma.gameSession.findMany({
        where: {
          status: "ACTIVE",
          startedAt: {
            lt: twoHoursAgo
          },
          game: {
            provider: {
              slug: {
                startsWith: "palace-"
              }
            }
          }
        }
      });

      if (stuckSessions.length === 0) {
        return;
      }

      console.info(`[palace-wallet-sweep] Found ${stuckSessions.length} stale Palace game sessions.`);

      for (const session of stuckSessions) {
        try {
          console.info(`[palace-wallet-sweep] Closing stale session ${session.id} for userId=${session.userId}`);
          await casinoService.endPalaceSession(session.id, session.userId);
        } catch (err) {
          console.error(`[palace-wallet-sweep] Failed to close stale session ${session.id}:`, err);
        }
      }
    } catch (err) {
      console.error("[palace-wallet-sweep] Sweep run failed:", err);
    }
  };

  // Run every 15 minutes
  const interval = 15 * 60 * 1000;
  
  // First run after 30 seconds
  setTimeout(async () => {
    await run();
    sweepTimer = setInterval(run, interval);
  }, 30_000);

  console.info("[palace-wallet-sweep] Scheduled stuck session sweep to run every 15 min");
}

export function stopPalaceWalletSweepJob(): void {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
}
