/* ─────────────────────────────────────────────────────────────────────────────
   Sportsbook Platform — Gold Palace Casino manual seed script
   Usage:
     pnpm --filter @repo/api exec tsx src/scripts/palace-seed.ts
   ───────────────────────────────────────────────────────────────────────────── */

import { prisma } from "@repo/db";
import { PalaceSyncService } from "../services/palace-sync.service.js";

async function main() {
  console.log("=== PALACE CASINO SEED SCRIPT STARTING ===");
  const syncService = new PalaceSyncService();
  await syncService.syncAll();
  console.log("=== PALACE CASINO SEED SCRIPT COMPLETED SUCCESSFULLY ===");
}

main()
  .catch((e) => {
    console.error("Fatal seed script error:", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
