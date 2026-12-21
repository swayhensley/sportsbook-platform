import crypto from "node:crypto";
import { prisma, PaymentType, PaymentStatus, LedgerEntryType, AccountType, Prisma } from "@repo/db";
import type { Redis } from "ioredis";
import type { Queue } from "bullmq";
import { ValidationError, AppError, NotFoundError, ForbiddenError } from "@repo/shared";
import { DarajaClient } from "../lib/daraja.client.js";
import { PlayMoneyStkClient, isInstantClient } from "../lib/playmoney.client.js";

type StkClient = Pick<DarajaClient, "stkPush">;
import { WalletService } from "./wallet.service.js";
import { redis as redisSingleton } from "../redis.js";
import { platformQueue } from "../queues.js";
import { config } from "../config.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface MpesaCheckoutContext {
  transactionId: string;
  userId: string;
  amount: number;
  status: "PENDING" | "COMPLETED" | "FAILED";
}

interface DarajaCallbackItem {
  Name: string;
  Value: string | number;
}

export interface DarajaCallbackBody {
  Body: {
    stkCallback: {
      MerchantRequestID: string;
      CheckoutRequestID: string;
      ResultCode: number;
      ResultDesc: string;
      CallbackMetadata?: { Item: DarajaCallbackItem[] };
    };
  };
}

export interface MpesaServiceDeps {
  daraja?: StkClient;
  walletService?: WalletService;
  redis?: Redis | null;
  queue?: Queue | null;
  db?: typeof prisma;
  callbackUrl?: string;
}

// ── Redis key helpers ─────────────────────────────────────────────────────────

const checkoutKey = (id: string) => `mpesa:checkout:${id}`;
const processedKey = (id: string) => `mpesa:processed:${id}`;

const CHECKOUT_TTL = 300;   // 5 min — Daraja STK expires after ~5 min
const PROCESSED_TTL = 86400; // 24 h — idempotency fence

// ── MpesaService ──────────────────────────────────────────────────────────────

export class MpesaService {
  private daraja: StkClient;
  private walletService: WalletService;
  private redis: Redis | null;
  private queue: Queue | null;
  private db: typeof prisma;
  private callbackUrl: string;

  constructor(deps?: MpesaServiceDeps) {
    this.daraja =
      deps?.daraja ??
      (config.paymentProvider === "playmoney" ? new PlayMoneyStkClient() : new DarajaClient());
    this.walletService = deps?.walletService ?? new WalletService();
    this.redis = deps?.redis !== undefined ? deps.redis : redisSingleton;
    this.queue = deps?.queue !== undefined ? deps.queue : platformQueue;
    this.db = deps?.db ?? prisma;
    this.callbackUrl =
      deps?.callbackUrl ??
      config.mpesaCallbackUrl;
  }

  // ── initiateDeposit ─────────────────────────────────────────────────────────

  async initiateDeposit(
    userId: string,
    amount: number,
    phone: string
  ): Promise<{ checkoutRequestId: string; transactionId: string; message: string }> {
    // 1. Validate amount (Daraja hard limits per transaction)
    if (amount < 100 || amount > 150_000) {
      throw new ValidationError("Deposit amount must be between KES 100 and KES 150,000");
    }

    // 2. Normalize phone to 254XXXXXXXXX (no + prefix — Daraja requirement)
    const normalizedPhone = normalizePhone(phone);

    // 3. Generate idempotency key per transaction
    const idempotencyKey = crypto.randomUUID();

    // 4. Resolve wallet
    const wallet = await this.db.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new ValidationError("Wallet not found for user");

    // 4. Create PENDING PaymentTransaction so we have a record before the network call
    const transaction = await this.db.paymentTransaction.create({
      data: {
        userId,
        walletId: wallet.id,
        type: PaymentType.DEPOSIT,
        status: PaymentStatus.PENDING,
        amount: new Prisma.Decimal(amount),
        currency: "KES",
        customerPhone: normalizedPhone,
        idempotencyKey,
      },
    });

    // 5. Call Daraja — one STK push per deposit, no retries at this layer
    let checkoutRequestId: string;
    try {
      checkoutRequestId = await this.daraja.stkPush(
        normalizedPhone,
        amount,
        `DEP-${transaction.id.slice(0, 8)}`,
        this.callbackUrl
      );
    } catch {
      // Mark the transaction FAILED so we don't leave a dangling PENDING record
      await this.db.paymentTransaction.update({
        where: { id: transaction.id },
        data: {
          status: PaymentStatus.FAILED,
          failureReason: "STK Push initiation failed — Daraja error",
        },
      });
      throw new AppError(
        "Unable to send payment prompt. Please try again.",
        "STK_PUSH_FAILED",
        502
      );
    }

    // 6. Store checkout context in Redis (5 min TTL — Daraja times out after ~5 min)
    const context: MpesaCheckoutContext = {
      transactionId: transaction.id,
      userId,
      amount,
      status: "PENDING",
    };
    if (this.redis) {
      await this.redis.setex(checkoutKey(checkoutRequestId), CHECKOUT_TTL, JSON.stringify(context));
    }

    // Attach checkoutRequestId to the transaction record
    await this.db.paymentTransaction.update({
      where: { id: transaction.id },
      data: { providerReference: checkoutRequestId, providerStatus: "STK_SENT" },
    });

    // 7. Play money: settle now through the same callback path a real provider
    //    would hit, so the ledger and idempotency rules are identical.
    if (isInstantClient(this.daraja)) {
      await this.processWebhookCallback({
        Body: {
          stkCallback: {
            MerchantRequestID: checkoutRequestId,
            CheckoutRequestID: checkoutRequestId,
            ResultCode: 0,
            ResultDesc: "Play money deposit",
            CallbackMetadata: { Item: [{ Name: "MpesaReceiptNumber", Value: checkoutRequestId }] },
          },
        },
      });
      return {
        checkoutRequestId,
        transactionId: transaction.id,
        message: "Play money added to your wallet",
      };
    }

    // 8. Return — front-end polls our status endpoint, never Daraja
    return {
      checkoutRequestId,
      transactionId: transaction.id,
      message: "Check your phone to complete the payment",
    };
  }

  // ── processWebhookCallback ──────────────────────────────────────────────────

  /**
   * THE CRITICAL PATH — money is credited here.
   * Called from the webhook route; must complete within ~4.5s so Daraja receives 200.
   * Idempotent: duplicate callbacks for the same checkoutRequestId are no-ops.
   */
  async processWebhookCallback(payload: DarajaCallbackBody): Promise<void> {
    const callback = payload?.Body?.stkCallback;
    if (!callback) throw new ValidationError("Invalid M-Pesa callback structure");

    const { CheckoutRequestID: checkoutId, ResultCode: resultCode, ResultDesc: resultDesc } =
      callback;

    // 3. Idempotency fence — Daraja retries callbacks; only process once
    if (this.redis) {
      const done = await this.redis.get(processedKey(checkoutId));
      if (done) return;
    }

    // 4. Resolve transaction context from Redis (fallback: DB lookup)
    let ctx: MpesaCheckoutContext | null = null;
    if (this.redis) {
      const raw = await this.redis.get(checkoutKey(checkoutId));
      if (raw) ctx = JSON.parse(raw) as MpesaCheckoutContext;
    }

    if (!ctx) {
      const tx = await this.db.paymentTransaction.findFirst({
        where: { providerReference: checkoutId },
      });
      if (!tx) return; // Unknown checkout — nothing to process
      ctx = {
        transactionId: tx.id,
        userId: tx.userId,
        amount: Number(tx.amount),
        status: "PENDING",
      };
    }

    const mpesaReceiptNumber = extractReceipt(callback);
    const newStatus: MpesaCheckoutContext["status"] = resultCode === 0 ? "COMPLETED" : "FAILED";

    // 5. Success path — credit wallet atomically
    if (resultCode === 0) {
      await this.db.$transaction(async (tx: Prisma.TransactionClient) => {
        await tx.paymentTransaction.update({
          where: { id: ctx!.transactionId },
          data: {
            status: PaymentStatus.SUCCEEDED,
            completedAt: new Date(),
            providerStatus: "SUCCESS",
            ...(mpesaReceiptNumber ? { metadata: { mpesaReceiptNumber } } : {}),
          },
        });

        // Double-entry deposit (ADR-0003 Phase B): post the player credit (+amount)
        // AND the OPERATOR_BANK_CLEARING counter-entry (−amount) atomically in this
        // same transaction — the pair sums to zero. (STK initiation is untouched;
        // only this confirmed-deposit credit posts double-entry.)
        await this.walletService.postDoubleEntry(
          {
            userId: ctx!.userId,
            amount: ctx!.amount,
            type: LedgerEntryType.DEPOSIT,
            operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
            idempotencyKey: `mpesa_credit_${checkoutId}`,
            paymentTransactionId: ctx!.transactionId,
            reference: checkoutId,
            metadata: { mpesaReceiptNumber },
          },
          tx as Prisma.TransactionClient
        );
      });
    } else {
      // 6. Failure / cancellation — mark FAILED, wallet untouched
      await this.db.paymentTransaction.update({
        where: { id: ctx.transactionId },
        data: {
          status: PaymentStatus.FAILED,
          completedAt: new Date(),
          providerStatus: "FAILED",
          failureReason: resultDesc || `ResultCode ${resultCode}`,
        },
      });
    }

    // 7. Mark as processed (24 h) so duplicate callbacks are no-ops
    if (this.redis) {
      await this.redis.setex(processedKey(checkoutId), PROCESSED_TTL, "1");
      // 8. Update checkout context status for polling
      const updatedCtx: MpesaCheckoutContext = { ...ctx, status: newStatus };
      await this.redis.setex(checkoutKey(checkoutId), PROCESSED_TTL, JSON.stringify(updatedCtx));
    }
  }

  // ── getDepositStatus ────────────────────────────────────────────────────────

  /**
   * Status poll — reads from Redis only; never calls Daraja.
   * Authorisation: the checkoutRequestId must belong to the requesting user.
   */
  async getDepositStatus(
    checkoutRequestId: string,
    requestingUserId: string
  ): Promise<{ status: MpesaCheckoutContext["status"]; amount: number }> {
    if (!this.redis) {
      throw new AppError("Status polling unavailable (Redis not configured)", "SERVICE_UNAVAILABLE", 503);
    }

    const raw = await this.redis.get(checkoutKey(checkoutRequestId));
    if (!raw) throw new NotFoundError("Checkout session", checkoutRequestId);

    const ctx = JSON.parse(raw) as MpesaCheckoutContext;

    if (ctx.userId !== requestingUserId) {
      throw new ForbiddenError("Access denied");
    }

    return { status: ctx.status, amount: ctx.amount };
  }
}

// ── Private helpers ───────────────────────────────────────────────────────────

function normalizePhone(phone: string): string {
  let clean = phone.replace(/^\+/, "");
  if (clean.startsWith("0")) clean = "254" + clean.slice(1);
  if (!clean.startsWith("254")) clean = "254" + clean;
  return clean;
}

function extractReceipt(
  callback: DarajaCallbackBody["Body"]["stkCallback"]
): string | undefined {
  return (callback.CallbackMetadata?.Item ?? []).find(
    (i) => i.Name === "MpesaReceiptNumber"
  )?.Value as string | undefined;
}
