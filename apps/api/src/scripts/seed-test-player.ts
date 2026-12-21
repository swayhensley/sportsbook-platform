/**
 * One-off test player seed/top-up script.
 *
 * Usage on DigitalOcean API console after deploy:
 *   TEST_PLAYER_PHONE=0745087969 \
 *   TEST_PLAYER_PASSWORD='TestUser123!' \
 *   TEST_PLAYER_TARGET_BALANCE=1000 \
 *   node apps/api/dist/scripts/seed-test-player.js
 *
 * The script tops up to the target balance through WalletService.credit(),
 * creating an ADJUSTMENT_CREDIT ledger row instead of editing balances directly.
 */

import {
  LedgerEntryType,
  Role,
  UserStatus,
  VerificationStatus,
  WalletStatus,
  prisma,
} from "@repo/db";
import { hashPassword } from "../lib/password.js";
import { WalletRepository } from "../repositories/wallet.repository.js";
import { WalletService } from "../services/wallet.service.js";

const DEFAULT_TARGET_BALANCE = 1000;
const MIN_PASSWORD_LENGTH = 8;

function normalizeKenyanPhone(rawPhone: string): string {
  let phone = rawPhone.trim().replace(/[\s-]/g, "");
  phone = phone.replace(/^\+/, "");

  if (phone.startsWith("0")) {
    phone = `254${phone.slice(1)}`;
  } else if (phone.startsWith("7") || phone.startsWith("1")) {
    phone = `254${phone}`;
  }

  const normalized = `+${phone}`;
  if (!/^\+254[17]\d{8}$/.test(normalized)) {
    throw new Error(`TEST_PLAYER_PHONE must be a valid Kenyan mobile number, got: ${rawPhone}`);
  }

  return normalized;
}

function parseTargetBalance(rawAmount: string | undefined): number {
  if (!rawAmount) {
    return DEFAULT_TARGET_BALANCE;
  }

  const amount = Number(rawAmount);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`TEST_PLAYER_TARGET_BALANCE must be a non-negative number, got: ${rawAmount}`);
  }

  return amount;
}

async function main() {
  const rawPhone = process.env.TEST_PLAYER_PHONE;
  if (!rawPhone) {
    throw new Error("TEST_PLAYER_PHONE is required.");
  }

  const phone = normalizeKenyanPhone(rawPhone);
  const password = process.env.TEST_PLAYER_PASSWORD;
  const targetBalance = parseTargetBalance(process.env.TEST_PLAYER_TARGET_BALANCE);

  const user = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { phone },
      include: { wallet: true },
    });

    if (!existing && !password) {
      throw new Error("TEST_PLAYER_PASSWORD is required when creating a new test player.");
    }

    if (password && password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`TEST_PLAYER_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }

    const passwordHash = password ? await hashPassword(password) : undefined;

    const upserted = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: {
            status: UserStatus.ACTIVE,
            verificationStatus: VerificationStatus.VERIFIED,
            ...(passwordHash ? { passwordHash } : {}),
          },
        })
      : await tx.user.create({
          data: {
            phone,
            passwordHash,
            role: Role.PLAYER,
            status: UserStatus.ACTIVE,
            verificationStatus: VerificationStatus.VERIFIED,
            profile: {
              create: {
                country: "KE",
                currency: "KES",
                metadata: {
                  source: "seed-test-player",
                },
              },
            },
          },
        });

    await tx.wallet.upsert({
      where: { userId: upserted.id },
      create: {
        userId: upserted.id,
        currency: "KES",
        availableAmount: 0,
        reservedAmount: 0,
        status: WalletStatus.ACTIVE,
      },
      update: {
        status: WalletStatus.ACTIVE,
      },
    });

    return upserted;
  });

  const walletRepository = new WalletRepository();
  const walletService = new WalletService({ walletRepository });
  const wallet = await walletRepository.getWalletByUserId(user.id);
  if (!wallet) {
    throw new Error(`Wallet was not created for user ${user.id}.`);
  }

  const currentBalance = Number(wallet.availableAmount);
  let ledgerEntryId: string | null = null;
  let creditedAmount = 0;

  if (currentBalance < targetBalance) {
    creditedAmount = Number((targetBalance - currentBalance).toFixed(2));
    const currentCents = Math.round(currentBalance * 100);
    const targetCents = Math.round(targetBalance * 100);
    const idempotencyKey = [
      "seed-test-player-topup",
      phone,
      currentCents,
      targetCents,
      wallet.updatedAt.getTime(),
    ].join(":");

    const entry = await walletService.credit({
      userId: user.id,
      amount: creditedAmount,
      type: LedgerEntryType.ADJUSTMENT_CREDIT,
      idempotencyKey,
      reference: `test-player-topup-${phone}`,
      metadata: {
        source: "seed-test-player",
        targetBalance,
        balanceBefore: currentBalance,
      },
    });
    ledgerEntryId = entry.id;
  }

  const finalWallet = await walletRepository.getWalletByUserId(user.id);
  if (!finalWallet) {
    throw new Error(`Wallet missing after top-up for user ${user.id}.`);
  }

  console.log(JSON.stringify(
    {
      userId: user.id,
      phone,
      role: user.role,
      status: user.status,
      verificationStatus: user.verificationStatus,
      targetBalance: targetBalance.toFixed(2),
      creditedAmount: creditedAmount.toFixed(2),
      finalAvailableAmount: Number(finalWallet.availableAmount).toFixed(2),
      ledgerEntryId,
    },
    null,
    2
  ));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
