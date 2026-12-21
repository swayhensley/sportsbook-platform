/**
 * withdrawal.service.ts — the branches the flow tests never reach (real Postgres).
 *
 * The happy/pinning/double-entry suites drive the mounted route, so they only ever
 * exercise the paths a well-formed HTTP request takes. This file closes the rest:
 * the failure and defensive branches of a money path that now sits under the c8
 * per-file 100%-branch gate. Every case below maps to a branch that was uncovered
 * as-found (79.01%) — none is padding.
 *
 *  CB-1  default construction (no injected deps)      → the `?? real client` defaults
 *  CB-2  resolveDestination: unknown user             → NotFoundError
 *  CB-3  resolveDestination: unparseable assertion    → mismatch, not a 500
 *  CB-4  service-level OTP gate (called directly)     → ValidationError
 *  CB-5  daily cap exceeded                           → ValidationError (+ env-set cap)
 *  CB-6  requestWithdrawal: unknown user              → NotFoundError
 *  CB-7  requestWithdrawal: user with no wallet       → ValidationError
 *  CB-8  Daraja init throws                           → hold REVERSED, B2C_FAILED, user made whole
 *  CB-9  redis present                                → B2C context cached
 *  CB-10 callback: malformed payload                  → ValidationError
 *  CB-11 callback: unknown ConversationID             → silent no-op
 *  CB-12 callback: failure w/ empty ResultDesc, and a
 *        PaymentTransaction whose hold entry is gone  → `ResultCode N` fallback + reversalOf null
 *  CB-13 getWithdrawalStatus                          → the whole PaymentStatus projection
 */
import "dotenv/config";
import assert from "node:assert/strict";
import test from "node:test";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { AuthService } from "../services/auth.service.js";
import { WalletService } from "../services/wallet.service.js";
import { config } from "../config.js";
import {
  prisma,
  VerificationStatus,
  LedgerEntryType,
  PaymentType,
  PaymentStatus,
  Prisma,
} from "@repo/db";
import type { DarajaB2CClient, DarajaB2CCallbackBody } from "../lib/daraja-b2c.client.js";
import { AppError, ValidationError, NotFoundError, ForbiddenError } from "@repo/shared";

function makeMockB2CClient(conversationId: string) {
  return {
    paymentRequest: async () => conversationId,
  } as unknown as DarajaB2CClient;
}

/** A Daraja client whose initiation always fails (network/credential error). */
const throwingB2CClient = {
  paymentRequest: async () => {
    throw new Error("daraja unreachable");
  },
} as unknown as DarajaB2CClient;

function makeMockRedis() {
  const store: Record<string, string> = {};
  return {
    store,
    get: async (k: string) => store[k] ?? null,
    setex: async (k: string, _ttl: number, v: string) => {
      store[k] = v;
    },
  };
}

function failureCallback(conversationId: string, resultDesc: string): DarajaB2CCallbackBody {
  return {
    Result: {
      ResultType: 0,
      ResultCode: 2001,
      ResultDesc: resultDesc,
      OriginatorConversationID: `orig_${conversationId}`,
      ConversationID: conversationId,
    },
  };
}

test("withdrawal.service — uncovered failure + defensive branches (real Postgres)", async (t) => {
  const authService = new AuthService();
  const walletService = new WalletService();
  const rand = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  const userIds: string[] = [];

  async function makeUser(
    seq: string,
    opts: { funds?: number; verified?: boolean } = {}
  ): Promise<{ userId: string; phone: string }> {
    const phone = `07${seq}${rand}`.slice(0, 10);
    const reg = await authService.register({
      dateOfBirth: "1990-01-01",
      phone,
      password: "Withdraw1!",
      email: `wb_${seq}_${rand}@sportsbook.example`,
      firstName: "Branch",
      lastName: seq,
    });
    userIds.push(reg.user.id);
    if (opts.verified) {
      await prisma.user.update({
        where: { id: reg.user.id },
        data: { verificationStatus: VerificationStatus.VERIFIED },
      });
    }
    if (opts.funds) {
      await walletService.credit({
        userId: reg.user.id,
        amount: opts.funds,
        type: LedgerEntryType.DEPOSIT,
        idempotencyKey: `wb_fund_${seq}_${rand}`,
        reference: "TEST_FUND",
      });
    }
    return { userId: reg.user.id, phone };
  }

  const svc = (b2cClient: DarajaB2CClient, redis: ReturnType<typeof makeMockRedis> | null = null) =>
    new WithdrawalService({
      b2cClient,
      redis: redis as never,
      queue: null,
      b2cResultUrl: "https://test.sportsbook.example/b2c-result",
      b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
    });

  t.after(async () => {
    for (const userId of userIds) {
      try {
        await prisma.paymentTransaction.deleteMany({ where: { userId } });
        await prisma.ledgerEntry.deleteMany({ where: { userId } });
        await prisma.userSession.deleteMany({ where: { userId } });
        await prisma.userProfile.deleteMany({ where: { userId } });
        await prisma.wallet.deleteMany({ where: { userId } });
        await prisma.user.deleteMany({ where: { id: userId } });
      } catch (err) {
        console.error("[withdrawal-branches cleanup]", err);
      }
    }
  });

  await t.test("CB-1: constructs with real collaborators when no deps are injected", () => {
    // The `deps?.x ?? <real singleton>` defaults — production builds it this way.
    const service = new WithdrawalService();
    assert.ok(service instanceof WithdrawalService);
  });

  await t.test("CB-2: resolveDestination on an unknown user → NotFoundError", async () => {
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).resolveDestination(`ghost_${rand}`),
      NotFoundError
    );
  });

  await t.test("CB-3: an unparseable asserted phone is a mismatch, not a 500", async () => {
    const { userId } = await makeUser("31");
    // Zod would reject this at the route, but the service must not blow up on it —
    // an unparseable assertion simply cannot be the registered line.
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).resolveDestination(userId, "not-a-phone"),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal((err as AppError).code, "WITHDRAWAL_PHONE_MISMATCH");
        assert.equal((err as AppError).statusCode, 422);
        return true;
      }
    );
  });

  await t.test("CB-4: above the OTP threshold with no code (direct call) → ValidationError", async () => {
    const { userId, phone } = await makeUser("32", { funds: 30_000, verified: true });
    // The route 401s first, so only a direct service call reaches the service's own
    // gate — which exists precisely so the service is safe for any caller.
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).requestWithdrawal(userId, config.withdrawalOtpThreshold + 1, phone),
      ValidationError
    );
    assert.equal(
      await prisma.paymentTransaction.count({ where: { userId } }),
      0,
      "no transaction on a missing OTP"
    );
  });

  await t.test("CB-5: the per-day cap is enforced, from env AND from the built-in default", async () => {
    const { userId, phone } = await makeUser("33", { funds: 30_000, verified: true });
    const previous = process.env.WITHDRAWAL_DAILY_CAP;
    try {
      // (a) cap from the env var — an explicitly configured, deliberately low cap.
      process.env.WITHDRAWAL_DAILY_CAP = "1000";
      await assert.rejects(
        () => svc(makeMockB2CClient(`ws_cap_${rand}`)).requestWithdrawal(userId, 1500, phone),
        (err: unknown) => {
          assert.ok(err instanceof ValidationError);
          assert.match((err as Error).message, /Daily withdrawal limit/);
          return true;
        }
      );
      assert.equal(await prisma.paymentTransaction.count({ where: { userId } }), 0, "no transaction");
      assert.equal((await walletService.getBalance(userId)).availableAmount, "30000.00", "no debit");

      // (b) cap from the KES 300,000 default when the var is unset. Both sides are
      // asserted explicitly because which one runs otherwise depends on whether a
      // .env happens to define the var — a gate that drifts with the environment is
      // worse than no gate. `apps/api/.env` sets it; CI does not.
      delete process.env.WITHDRAWAL_DAILY_CAP;
      const { withdrawalId } = await svc(makeMockB2CClient(`ws_cap_ok_${rand}`)).requestWithdrawal(
        userId,
        600,
        phone
      );
      assert.ok(withdrawalId, "600 is far below the 300,000 default → allowed");
    } finally {
      if (previous === undefined) delete process.env.WITHDRAWAL_DAILY_CAP;
      else process.env.WITHDRAWAL_DAILY_CAP = previous;
    }
  });

  await t.test("CB-6: requestWithdrawal for an unknown user → NotFoundError", async () => {
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).requestWithdrawal(`ghost_${rand}`, 500),
      NotFoundError
    );
  });

  await t.test("CB-7: a verified user with no wallet → ValidationError", async () => {
    const { userId, phone } = await makeUser("34", { verified: true });
    await prisma.wallet.deleteMany({ where: { userId } });
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).requestWithdrawal(userId, 500, phone),
      (err: unknown) => {
        assert.ok(err instanceof ValidationError);
        assert.match((err as Error).message, /Wallet not found/);
        return true;
      }
    );
  });

  await t.test("CB-8: Daraja initiation fails → hold reversed, B2C_FAILED, user made whole", async () => {
    const { userId, phone } = await makeUser("35", { funds: 1000, verified: true });

    await assert.rejects(
      () => svc(throwingB2CClient).requestWithdrawal(userId, 600, phone),
      (err: unknown) => {
        assert.ok(err instanceof AppError);
        assert.equal((err as AppError).code, "B2C_FAILED");
        assert.equal((err as AppError).statusCode, 502);
        return true;
      }
    );

    // The money never left, so the hold must be reversed — this is the whole point.
    assert.equal(
      (await walletService.getBalance(userId)).availableAmount,
      "1000.00",
      "the user must be made whole"
    );
    const reversal = await prisma.ledgerEntry.findFirst({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_REVERSAL, walletId: { not: null } },
    });
    assert.ok(reversal, "a WITHDRAWAL_REVERSAL entry must exist");
    assert.equal(Number(reversal!.amount), 600, "credited back at +amount");

    const record = await prisma.paymentTransaction.findFirst({ where: { userId } });
    assert.equal(record!.status, PaymentStatus.FAILED);
    assert.equal(record!.providerStatus, "B2C_INIT_FAILED");
  });

  await t.test("CB-9: with Redis wired, the B2C context is cached for the callback", async () => {
    const { userId, phone } = await makeUser("36", { funds: 1000, verified: true });
    const conversationId = `ws_ctx_${rand}`;
    const redis = makeMockRedis();

    const { withdrawalId } = await svc(makeMockB2CClient(conversationId), redis).requestWithdrawal(
      userId,
      600,
      phone
    );

    const cached = redis.store[`mpesa:b2c:${conversationId}`];
    assert.ok(cached, "the conversation context must be cached");
    assert.deepEqual(JSON.parse(cached!), { withdrawalId, userId, amount: 600, status: "PENDING" });
  });

  await t.test("CB-10: a malformed callback payload → ValidationError", async () => {
    await assert.rejects(
      () => svc(makeMockB2CClient("x")).processB2CCallback({} as DarajaB2CCallbackBody),
      ValidationError
    );
  });

  await t.test("CB-11: a callback for an unknown ConversationID is a silent no-op", async () => {
    // Not an error: Daraja can call back about a conversation we have no record of.
    await svc(makeMockB2CClient("x")).processB2CCallback(failureCallback(`unknown_${rand}`, "nope"));
  });

  await t.test("CB-12: failure callback — empty ResultDesc falls back to the code; a missing hold reverses to null", async () => {
    const { userId } = await makeUser("37", { funds: 1000, verified: true });
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const conversationId = `ws_orphan_${rand}`;

    // A PENDING withdrawal whose hold ledger entry does not exist. The reversal must
    // still post (the user is owed the money) with reversalOf: null rather than crash.
    await prisma.paymentTransaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: PaymentType.WITHDRAWAL,
        status: PaymentStatus.PENDING,
        amount: new Prisma.Decimal(300),
        currency: "KES",
        customerPhone: "254711000000",
        idempotencyKey: `orphan_${rand}`,
        providerReference: conversationId,
      },
    });

    // Empty ResultDesc → the failureReason must fall back to `ResultCode 2001`.
    await svc(makeMockB2CClient("x")).processB2CCallback(failureCallback(conversationId, ""));

    const record = await prisma.paymentTransaction.findFirstOrThrow({
      where: { providerReference: conversationId },
    });
    assert.equal(record.status, PaymentStatus.FAILED);
    assert.equal(record.failureReason, "ResultCode 2001", "empty ResultDesc → code fallback");

    const reversal = await prisma.ledgerEntry.findFirstOrThrow({
      where: { userId, type: LedgerEntryType.WITHDRAWAL_REVERSAL, walletId: { not: null } },
    });
    assert.equal(
      (reversal.metadata as { reversalOf: string | null }).reversalOf,
      null,
      "no hold group to link to → null, not a crash"
    );
  });

  await t.test("CB-13: getWithdrawalStatus projects PaymentStatus onto the 3 client states", async () => {
    const { userId, phone } = await makeUser("38", { funds: 5000, verified: true });
    const other = await makeUser("39");
    const service = svc(makeMockB2CClient(`ws_status_${rand}`));

    const { withdrawalId } = await service.requestWithdrawal(userId, 600, phone);

    // PENDING (the default projection)
    assert.deepEqual(await service.getWithdrawalStatus(withdrawalId, userId), {
      status: "PENDING",
      amount: 600,
    });

    // Unknown id → NotFound
    await assert.rejects(
      () => service.getWithdrawalStatus(`ghost_${rand}`, userId),
      NotFoundError
    );

    // Someone else's withdrawal → Forbidden (never a leak, never a 404)
    await assert.rejects(
      () => service.getWithdrawalStatus(withdrawalId, other.userId),
      ForbiddenError
    );

    // A non-WITHDRAWAL PaymentTransaction is not a withdrawal, even by id.
    const wallet = await prisma.wallet.findUniqueOrThrow({ where: { userId } });
    const deposit = await prisma.paymentTransaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: PaymentType.DEPOSIT,
        status: PaymentStatus.SUCCEEDED,
        amount: new Prisma.Decimal(100),
        currency: "KES",
        customerPhone: "254711000000",
        idempotencyKey: `dep_${rand}`,
      },
    });
    await assert.rejects(() => service.getWithdrawalStatus(deposit.id, userId), NotFoundError);

    // SUCCEEDED → COMPLETED
    await prisma.paymentTransaction.update({
      where: { id: withdrawalId },
      data: { status: PaymentStatus.SUCCEEDED },
    });
    assert.equal((await service.getWithdrawalStatus(withdrawalId, userId)).status, "COMPLETED");

    // FAILED → FAILED
    await prisma.paymentTransaction.update({
      where: { id: withdrawalId },
      data: { status: PaymentStatus.FAILED },
    });
    assert.equal((await service.getWithdrawalStatus(withdrawalId, userId)).status, "FAILED");

    // REVERSED → FAILED (the client has only three states)
    await prisma.paymentTransaction.update({
      where: { id: withdrawalId },
      data: { status: PaymentStatus.REVERSED },
    });
    assert.equal((await service.getWithdrawalStatus(withdrawalId, userId)).status, "FAILED");
  });
});
