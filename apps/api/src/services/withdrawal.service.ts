import crypto from "node:crypto";
import { prisma, PaymentType, PaymentStatus, LedgerEntryType, VerificationStatus, AccountType, Prisma } from "@repo/db";
import type { Redis } from "ioredis";
import type { Queue } from "bullmq";
import { AppError, ValidationError, NotFoundError, ForbiddenError, InsufficientFundsError } from "@repo/shared";
import { DarajaB2CClient, type DarajaB2CCallbackBody, extractB2CReceipt } from "../lib/daraja-b2c.client.js";
import { PlayMoneyB2CClient, isInstantClient } from "../lib/playmoney.client.js";

type B2CClient = Pick<DarajaB2CClient, "paymentRequest">;
import { WalletService } from "./wallet.service.js";
import { redis as redisSingleton } from "../redis.js";
import { platformQueue } from "../queues.js";
import { config } from "../config.js";
import { OtpService } from "./otp.service.js";
import { normalizeKenyanPhoneNumber } from "../lib/phone.utils.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WithdrawalContext {
  withdrawalId: string;
  userId: string;
  amount: number;
  status: "PENDING" | "COMPLETED" | "FAILED";
}

export interface WithdrawalServiceDeps {
  b2cClient?: B2CClient;
  walletService?: WalletService;
  redis?: Redis | null;
  queue?: Queue | null;
  db?: typeof prisma;
  b2cResultUrl?: string;
  b2cTimeoutUrl?: string;
  otpService?: OtpService;
}

// ── Redis key helpers ─────────────────────────────────────────────────────────

const b2cContextKey = (conversationId: string) => `mpesa:b2c:${conversationId}`;
const b2cProcessedKey = (conversationId: string) => `mpesa:b2c:processed:${conversationId}`;

const B2C_CONTEXT_TTL = 300;    // 5 min
const B2C_PROCESSED_TTL = 86400; // 24 h

/** normalizeKenyanPhoneNumber, but returns null instead of throwing on a bad number. */
function safeNormalizePhone(phone: string): string | null {
  try {
    return normalizeKenyanPhoneNumber(phone);
  } catch {
    return null;
  }
}

// ── WithdrawalService ─────────────────────────────────────────────────────────

export class WithdrawalService {
  private b2cClient: B2CClient;
  private walletService: WalletService;
  private redis: Redis | null;
  private queue: Queue | null;
  private db: typeof prisma;
  private b2cResultUrl: string;
  private b2cTimeoutUrl: string;
  private otpService: OtpService;

  constructor(deps?: WithdrawalServiceDeps) {
    this.b2cClient =
      deps?.b2cClient ??
      (config.paymentProvider === "playmoney" ? new PlayMoneyB2CClient() : new DarajaB2CClient());
    this.walletService = deps?.walletService ?? new WalletService();
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.queue = deps?.queue !== undefined ? deps.queue : platformQueue;
    this.db = deps?.db ?? prisma;
    this.b2cResultUrl = deps?.b2cResultUrl ?? config.mpesaB2cResultUrl;
    this.b2cTimeoutUrl = deps?.b2cTimeoutUrl ?? config.mpesaB2cTimeoutUrl;
    this.otpService = deps?.otpService ?? new OtpService({ redis: this.redis });
  }

  // ── requestWithdrawal ───────────────────────────────────────────────────────

  /**
   * The payout destination — ALWAYS the M-Pesa number registered on the account.
   *
   * `assertedPhone` (the request body's `phone`) is an ASSERTION, not an input:
   * it must equal the registered number or the request is rejected. It is never
   * used as a destination, so a stolen session cannot redirect the money — nor
   * receive the step-up code, which is sent to the number returned here.
   */
  async resolveDestination(userId: string, assertedPhone?: string): Promise<string> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { phone: true },
    });
    if (!user) throw new NotFoundError("User", userId);
    return this.assertRegisteredDestination(user.phone, assertedPhone);
  }

  /**
   * Normalises the registered number and, when the caller asserted one, checks
   * they are the same line. An unparseable assertion can never equal the
   * (already valid) registered number, so it is a mismatch — not a 500.
   */
  private assertRegisteredDestination(registeredPhone: string, assertedPhone?: string): string {
    const destination = normalizeKenyanPhoneNumber(registeredPhone);
    if (assertedPhone !== undefined && safeNormalizePhone(assertedPhone) !== destination) {
      throw new AppError(
        "Withdrawals can only be sent to the M-Pesa number registered on your account.",
        "WITHDRAWAL_PHONE_MISMATCH",
        422
      );
    }
    return destination;
  }

  async requestWithdrawal(
    userId: string,
    amount: number,
    phone?: string,
    otpCode?: string
  ): Promise<{ withdrawalId: string; message: string }> {
    // 1. Validate amount limits
    if (amount < 100 || amount > 150_000) {
      throw new ValidationError("Withdrawal amount must be between KES 100 and KES 150,000");
    }

    // OTP step-up gate — the service is the single authority for withdrawal
    // OTP; the route only SENDS the code (the 401 trigger). Fail fast if the
    // code is missing, but VERIFY-and-consume the code inside the debit
    // transaction below (step 5) so a failed debit never burns it (§6).
    const needsOtp = amount > config.withdrawalOtpThreshold && !config.bypassWithdrawalOtp;
    if (needsOtp && !otpCode) {
      throw new ValidationError(`Verification code is required for withdrawals above KES ${config.withdrawalOtpThreshold}`);
    }

    // 2. Per-day cap
    const dailyCap = Number(process.env.WITHDRAWAL_DAILY_CAP ?? "300000");
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const todayTotal = await this.db.paymentTransaction.aggregate({
      where: {
        userId,
        type: PaymentType.WITHDRAWAL,
        status: { in: [PaymentStatus.PENDING, PaymentStatus.PROCESSING, PaymentStatus.SUCCEEDED] },
        requestedAt: { gte: todayStart },
      },
      _sum: { amount: true },
    });
    const usedToday = Number(todayTotal._sum.amount ?? 0);
    if (usedToday + amount > dailyCap) {
      throw new ValidationError(
        `Daily withdrawal limit of KES ${dailyCap.toLocaleString()} would be exceeded. ` +
        `You have used KES ${usedToday.toLocaleString()} today.`
      );
    }

    // 3. KYC gate — all withdrawals require VERIFIED status (BCLB requirement)
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError("User", userId);
    if (user.verificationStatus !== VerificationStatus.VERIFIED) {
      throw new AppError(
        "Identity verification is required before you can withdraw. Please complete KYC to continue.",
        "KYC_REQUIRED",
        403
      );
    }

    // 3b. Pin the destination to the registered number. The service is the single
    // authority: it re-resolves here regardless of what the caller passed, so no
    // route can be talked into paying out to a body-supplied line. Runs BEFORE the
    // debit transaction below — a mismatch moves no money and burns no OTP.
    const normalizedPhone = this.assertRegisteredDestination(user.phone, phone);

    // 4. Resolve wallet
    const wallet = await this.db.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new ValidationError("Wallet not found");

    const idempotencyKey = crypto.randomUUID();

    // 5. Debit + create PaymentTransaction atomically
    let withdrawalId: string;
    try {
      const result = await this.db.$transaction(
        async (tx: Prisma.TransactionClient) => {
          // Double-entry hold (ADR-0003 Phase B): player −amount / operator
          // OPERATOR_BANK_CLEARING +amount, one transactionGroupId, sum zero.
          // Idempotent on the hold key — a retried request never double-debits.
          await this.walletService.postDoubleEntry(
            {
              userId,
              amount,
              type: LedgerEntryType.WITHDRAWAL_HOLD,
              operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
              idempotencyKey: `withdraw:hold:${idempotencyKey}`,
              direction: "DEBIT",
              reference: `Withdrawal hold`,
            },
            tx as Prisma.TransactionClient
          );

          // Consume the single-use OTP only after the debit hold is staged. An
          // insufficient-funds failure in postDoubleEntry throws above, so the
          // code is never burned; a verify failure here throws and rolls the
          // hold back. OTP is consumed iff the debit commits (§6).
          if (needsOtp) {
            await this.otpService.verifyOtp(normalizedPhone, otpCode!);
          }

          const record = await tx.paymentTransaction.create({
            data: {
              userId,
              walletId: wallet.id,
              type: PaymentType.WITHDRAWAL,
              status: PaymentStatus.PENDING,
              amount: new Prisma.Decimal(amount),
              currency: "KES",
              customerPhone: normalizedPhone,
              idempotencyKey,
            },
          });

          return { withdrawalId: record.id };
        },
        { maxWait: 15000, timeout: 15000 }
      );
      withdrawalId = result.withdrawalId;
    } catch (err) {
      if (err instanceof InsufficientFundsError) throw err;
      throw err;
    }

    // 6. Call Daraja B2C
    let conversationId: string;
    try {
      conversationId = await this.b2cClient.paymentRequest(
        normalizedPhone,
        amount,
        withdrawalId,
        this.b2cResultUrl,
        this.b2cTimeoutUrl
      );
    } catch {
      // Daraja call failed — reverse the hold so the user is made whole
      await this.reverseHold(withdrawalId, userId, amount, idempotencyKey);
      throw new AppError(
        "Unable to process withdrawal. Please try again.",
        "B2C_FAILED",
        502
      );
    }

    // 7. Link conversationId to the PaymentTransaction record
    await this.db.paymentTransaction.update({
      where: { id: withdrawalId },
      data: { providerReference: conversationId, providerStatus: "B2C_SENT" },
    });

    // 8. Store context in Redis (5 min TTL — fallback to DB if expired)
    if (this.redis) {
      const ctx: WithdrawalContext = { withdrawalId, userId, amount, status: "PENDING" };
      await this.redis.setex(b2cContextKey(conversationId), B2C_CONTEXT_TTL, JSON.stringify(ctx));
    }

    // 9. Play money: settle now through the same callback path a real provider
    //    would hit. The hold placed in step 5 becomes final.
    if (isInstantClient(this.b2cClient)) {
      await this.processB2CCallback({
        Result: {
          ResultType: 0,
          ResultCode: 0,
          ResultDesc: "Play money withdrawal",
          OriginatorConversationID: withdrawalId,
          ConversationID: conversationId,
          TransactionID: conversationId,
        },
      });
      return { withdrawalId, message: "Play money withdrawal completed" };
    }

    return {
      withdrawalId,
      message: "Withdrawal initiated. Funds will be sent to your M-Pesa shortly.",
    };
  }

  // ── processB2CCallback ──────────────────────────────────────────────────────

  /**
   * THE CRITICAL PATH — called from the B2C webhook route.
   * Must complete within ~4.5s so Daraja receives 200.
   * Idempotent: duplicate callbacks for the same ConversationID are no-ops.
   */
  async processB2CCallback(payload: DarajaB2CCallbackBody): Promise<void> {
    const result = payload?.Result;
    if (!result) throw new ValidationError("Invalid B2C callback structure");

    const { ConversationID: conversationId, ResultCode: resultCode, ResultDesc: resultDesc } = result;

    // Idempotency fence — Daraja retries; only process once
    if (this.redis) {
      const done = await this.redis.get(b2cProcessedKey(conversationId));
      if (done) return;
    }

    // Resolve context from Redis, fall back to DB
    let ctx: WithdrawalContext | null = null;
    if (this.redis) {
      const raw = await this.redis.get(b2cContextKey(conversationId));
      if (raw) ctx = JSON.parse(raw) as WithdrawalContext;
    }

    if (!ctx) {
      const record = await this.db.paymentTransaction.findFirst({
        where: { providerReference: conversationId, type: PaymentType.WITHDRAWAL },
      });
      if (!record) return; // Unknown conversation — nothing to process
      ctx = {
        withdrawalId: record.id,
        userId: record.userId,
        amount: Number(record.amount),
        status: "PENDING",
      };
    }

    const newStatus: WithdrawalContext["status"] = resultCode === 0 ? "COMPLETED" : "FAILED";
    const receipt = extractB2CReceipt(result);

    if (resultCode === 0) {
      // Success — hold is final, just mark the PaymentTransaction as SUCCEEDED
      await this.db.paymentTransaction.update({
        where: { id: ctx.withdrawalId },
        data: {
          status: PaymentStatus.SUCCEEDED,
          completedAt: new Date(),
          providerStatus: "SUCCESS",
          ...(receipt ? { metadata: { mpesaReceiptNumber: receipt } } : {}),
        },
      });
    } else {
      // Failure — reverse the hold so the user is made whole
      await this.db.$transaction(
        async (tx: Prisma.TransactionClient) => {
          // Re-check: don't reverse an already-reversed or already-completed record.
          // This (plus the Redis fence) makes a redelivered failure reverse ONCE —
          // a double reversal would credit the user twice (money created).
          const current = await tx.paymentTransaction.findUnique({
            where: { id: ctx!.withdrawalId },
          });
          if (!current || current.status !== PaymentStatus.PENDING) return;

          // Double-entry reversal (mirror of the hold): player +amount / operator
          // −amount, a NEW group linked to the original hold group via metadata.
          await this.postReversal(tx as Prisma.TransactionClient, {
            withdrawalId: ctx!.withdrawalId,
            userId: ctx!.userId,
            amount: ctx!.amount,
            holdIdempotencyKey: current.idempotencyKey,
            reversalIdempotencyKey: `withdraw:reversal:${ctx!.withdrawalId}`,
            reason: `Withdrawal reversal: ${resultDesc || `ResultCode ${resultCode}`}`,
          });

          await tx.paymentTransaction.update({
            where: { id: ctx!.withdrawalId },
            data: {
              status: PaymentStatus.FAILED,
              completedAt: new Date(),
              providerStatus: "FAILED",
              failureReason: resultDesc || `ResultCode ${resultCode}`,
            },
          });
        },
        { maxWait: 15000, timeout: 15000 }
      );
    }

    // Mark as processed (24 h) + update polling context
    if (this.redis) {
      await this.redis.setex(b2cProcessedKey(conversationId), B2C_PROCESSED_TTL, "1");
      const updatedCtx: WithdrawalContext = { ...ctx, status: newStatus };
      await this.redis.setex(b2cContextKey(conversationId), B2C_PROCESSED_TTL, JSON.stringify(updatedCtx));
    }
  }

  // ── getWithdrawalStatus ─────────────────────────────────────────────────────

  async getWithdrawalStatus(
    withdrawalId: string,
    requestingUserId: string
  ): Promise<{ status: WithdrawalContext["status"]; amount: number }> {
    const record = await this.db.paymentTransaction.findUnique({
      where: { id: withdrawalId },
    });

    if (!record || record.type !== PaymentType.WITHDRAWAL) {
      throw new NotFoundError("Withdrawal", withdrawalId);
    }

    if (record.userId !== requestingUserId) {
      throw new ForbiddenError("Access denied");
    }

    let status: WithdrawalContext["status"] = "PENDING";
    if (record.status === PaymentStatus.SUCCEEDED) status = "COMPLETED";
    else if (record.status === PaymentStatus.FAILED || record.status === PaymentStatus.REVERSED) status = "FAILED";

    return { status, amount: Number(record.amount) };
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  private async reverseHold(
    withdrawalId: string,
    userId: string,
    amount: number,
    idempotencyKey: string
  ): Promise<void> {
    await this.db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await this.postReversal(tx as Prisma.TransactionClient, {
          withdrawalId,
          userId,
          amount,
          holdIdempotencyKey: idempotencyKey,
          reversalIdempotencyKey: `withdraw:reversal:${idempotencyKey}`,
          reason: `Withdrawal reversal (B2C initiation failed)`,
        });

        await tx.paymentTransaction.update({
          where: { id: withdrawalId },
          data: {
            status: PaymentStatus.FAILED,
            completedAt: new Date(),
            providerStatus: "B2C_INIT_FAILED",
            failureReason: "B2C payment initiation failed",
          },
        });
      },
      { maxWait: 15000, timeout: 15000 }
    );
  }

  /**
   * Double-entry withdrawal reversal (ADR-0003 Phase B): the mirror of the hold —
   * player +amount / operator −amount (OPERATOR_BANK_CLEARING), summing to zero.
   * Posted in a NEW transactionGroupId, linked to the original hold group via
   * metadata.reversalOf for traceability. Idempotent on reversalIdempotencyKey.
   */
  private async postReversal(
    tx: Prisma.TransactionClient,
    params: {
      withdrawalId: string;
      userId: string;
      amount: number;
      holdIdempotencyKey: string;
      reversalIdempotencyKey: string;
      reason: string;
    }
  ): Promise<void> {
    const holdPlayer = await tx.ledgerEntry.findUnique({
      where: { idempotencyKey: `withdraw:hold:${params.holdIdempotencyKey}` },
    });
    await this.walletService.postDoubleEntry(
      {
        userId: params.userId,
        amount: params.amount,
        type: LedgerEntryType.WITHDRAWAL_REVERSAL,
        operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
        idempotencyKey: params.reversalIdempotencyKey,
        direction: "CREDIT",
        reference: params.reason,
        paymentTransactionId: params.withdrawalId,
        metadata: { reversalOf: holdPlayer?.transactionGroupId ?? null },
      },
      tx
    );
  }
}
