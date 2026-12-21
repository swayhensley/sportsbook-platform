/**
 * Dev/test wallet credit script.
 *
 * Usage:
 *   CREDIT_EMAIL=jeffersongakuya@gmail.com \
 *   CREDIT_AMOUNT=5000 \
 *   pnpm --filter @repo/api exec tsx src/scripts/credit-wallet.ts
 *
 * Creates a LedgerEntry (ADJUSTMENT_CREDIT) and increments wallet.availableAmount
 * atomically via walletService.credit() — the same path real deposits use.
 *
 * Refuses to run in NODE_ENV=production.
 */

import { prisma, LedgerEntryType } from "@repo/db";
import { WalletService } from "../services/wallet.service.js";
import { WalletRepository } from "../repositories/wallet.repository.js";

if (process.env.NODE_ENV === "production") {
  console.error("ERROR: credit-wallet is a dev/test tool and must not run in production.");
  console.error("       Fund accounts through the M-Pesa deposit flow instead.");
  process.exit(1);
}

const email = process.env.CREDIT_EMAIL?.trim();
const amountRaw = process.env.CREDIT_AMOUNT?.trim();

if (!email || !amountRaw) {
  console.error("Usage: CREDIT_EMAIL=<email> CREDIT_AMOUNT=<kes> pnpm --filter @repo/api exec tsx src/scripts/credit-wallet.ts");
  process.exit(1);
}

const amount = parseFloat(amountRaw);
if (!Number.isFinite(amount) || amount <= 0) {
  console.error(`ERROR: CREDIT_AMOUNT must be a positive number, got: ${amountRaw}`);
  process.exit(1);
}

async function main() {
  const walletRepo = new WalletRepository();
  const walletService = new WalletService({ walletRepository: walletRepo });

  // Look up user
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`ERROR: No user found with email: ${email}`);
    process.exit(1);
  }

  // Ensure wallet exists — create if missing
  let wallet = await walletRepo.getWalletByUserId(user.id);
  if (!wallet) {
    wallet = await walletRepo.createWallet(user.id);
    console.log(`  Created new wallet for ${email}`);
  }

  const balanceBefore = Number(wallet.availableAmount);
  const idempotencyKey = `admin_credit_${user.id}_${Date.now()}`;

  const entry = await walletService.credit({
    userId: user.id,
    amount,
    type: LedgerEntryType.ADJUSTMENT_CREDIT,
    idempotencyKey,
    reference: `dev-credit-${idempotencyKey}`,
    metadata: { source: "credit-wallet-script", creditedBy: "dev-tool" },
  });

  const balanceAfter = Number(entry.balanceAfter);

  console.log("");
  console.log(`  User:           ${email}`);
  console.log(`  Credited:       +${amount.toFixed(2)} KES`);
  console.log(`  Balance before: ${balanceBefore.toFixed(2)} KES`);
  console.log(`  Balance after:  ${balanceAfter.toFixed(2)} KES`);
  console.log(`  LedgerEntry:    ${entry.id} (${entry.status})`);
  console.log(`  Idempotency:    ${idempotencyKey}`);
  console.log("");
}

main()
  .catch((err) => {
    console.error("ERROR:", err.message ?? err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
