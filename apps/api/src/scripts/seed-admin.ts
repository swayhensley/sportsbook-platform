/**
 * One-time admin seed script.
 *
 * Usage:
 *   SEED_ADMIN_EMAIL=you@example.com \
 *   SEED_ADMIN_PASSWORD='<choose-a-strong-password>' \
 *   SEED_ADMIN_PHONE=0700000000 \
 *   pnpm --filter @repo/api exec tsx src/scripts/seed-admin.ts
 *
 * Idempotent — re-running promotes an existing user to ADMIN without error.
 * Never prints the password.
 */

import { prisma, Role, UserStatus, VerificationStatus, WalletStatus } from "@repo/db";
import { hashPassword } from "../lib/password.js";

const MIN_PASSWORD_LENGTH = 8;

function normalizePhone(phone: string): string {
  let clean = phone.trim().replace(/^\+/, "");
  if (clean.startsWith("0")) clean = "254" + clean.substring(1);
  if (!clean.startsWith("254")) clean = "254" + clean;
  return "+" + clean;
}

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL?.trim();
  const rawPassword = process.env.SEED_ADMIN_PASSWORD;
  const rawPhone = process.env.SEED_ADMIN_PHONE?.trim();

  // ── Validation ─────────────────────────────────────────────────────────────

  if (!email) {
    console.error("Error: SEED_ADMIN_EMAIL is required.");
    process.exit(1);
  }

  if (!rawPassword) {
    console.error("Error: SEED_ADMIN_PASSWORD is required.");
    process.exit(1);
  }

  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    console.error(
      `Error: SEED_ADMIN_PASSWORD is too weak — must be at least ${MIN_PASSWORD_LENGTH} characters.`
    );
    process.exit(1);
  }

  const phone = rawPhone ? normalizePhone(rawPhone) : null;

  // ── Hash ───────────────────────────────────────────────────────────────────

  const passwordHash = await hashPassword(rawPassword);

  // ── Upsert in transaction ──────────────────────────────────────────────────

  await prisma.$transaction(async (tx) => {
    // Find by email first, fall back to phone
    const existing = await tx.user.findFirst({
      where: phone
        ? { OR: [{ email }, { phone }] }
        : { email },
    });

    let userId: string;

    if (existing) {
      const updated = await tx.user.update({
        where: { id: existing.id },
        data: {
          role: Role.ADMIN,
          status: UserStatus.ACTIVE,
          verificationStatus: VerificationStatus.VERIFIED,
          passwordHash,
          ...(email && { email }),
          ...(phone && { phone }),
        },
      });
      userId = updated.id;
      console.log(`Promoted existing user to ADMIN (id: ${userId})`);
    } else {
      if (!phone) {
        console.error(
          "Error: SEED_ADMIN_PHONE is required when creating a new admin (phone is a required field)."
        );
        process.exit(1);
      }
      const created = await tx.user.create({
        data: {
          email,
          phone,
          passwordHash,
          role: Role.ADMIN,
          status: UserStatus.ACTIVE,
          verificationStatus: VerificationStatus.VERIFIED,
          profile: {
            create: { country: "KE" },
          },
        },
      });
      userId = created.id;
      console.log(`Created new ADMIN user (id: ${userId})`);
    }

    // Create wallet only if one does not already exist
    const wallet = await tx.wallet.findUnique({ where: { userId } });
    if (!wallet) {
      await tx.wallet.create({
        data: {
          userId,
          currency: "KES",
          availableAmount: 0.0,
          reservedAmount: 0.0,
          status: WalletStatus.ACTIVE,
        },
      });
      console.log("Wallet created.");
    } else {
      console.log("Wallet already exists — skipped.");
    }
  });

  console.log(`Admin created: ${email}`);
}

main()
  .catch((e) => {
    console.error("Fatal:", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
