import { WalletRepository } from "../repositories/wallet.repository.js";
import { LedgerEntryType, AccountType, BalanceKind, Prisma } from "@repo/db";
import type { WalletBalance, LedgerEntryItem } from "@repo/shared";
import { ValidationError } from "@repo/shared";

export interface WalletServiceDeps {
  walletRepository?: WalletRepository;
}

export class WalletService {
  private walletRepository: WalletRepository;

  constructor(deps?: WalletServiceDeps) {
    this.walletRepository = deps?.walletRepository ?? new WalletRepository();
  }

  /**
   * Fetch a user's wallet balances
   */
  async getBalance(userId: string): Promise<WalletBalance> {
    const wallet = await this.walletRepository.getWalletByUserId(userId);
    if (!wallet) {
      throw new ValidationError(`Wallet not found for user: ${userId}`);
    }

    return {
      availableAmount: Number(wallet.availableAmount).toFixed(2),
      reservedAmount: Number(wallet.reservedAmount).toFixed(2),
      bonusAmount: Number(wallet.bonusAmount).toFixed(2),
      currency: wallet.currency,
    };
  }

  /**
   * Fetch paginated transaction history for a user
   */
  async getTransactionHistory(
    userId: string,
    limit: number = 20,
    offset: number = 0
  ): Promise<LedgerEntryItem[]> {
    const entries = await this.walletRepository.getLedgerEntries(userId, limit, offset);

    return entries.map((entry) => ({
      id: entry.id,
      type: entry.type as any, // Cast database type to shared type
      status: entry.status as any,
      amount: Number(entry.amount).toFixed(2),
      currency: entry.currency,
      balanceBefore: Number(entry.balanceBefore).toFixed(2),
      balanceAfter: Number(entry.balanceAfter).toFixed(2),
      reference: entry.reference,
      createdAt: entry.createdAt.toISOString(),
    }));
  }

  /**
   * Credit user wallet (Add funds)
   */
  async credit(
    params: {
      userId: string;
      amount: number;
      type: LedgerEntryType;
      idempotencyKey: string;
      reference?: string;
      paymentTransactionId?: string;
      betSlipId?: string;
      gameRoundId?: string;
      metadata?: any;
    },
    txClient?: Prisma.TransactionClient
  ) {
    if (params.amount <= 0) {
      throw new ValidationError("Credit amount must be greater than zero");
    }

    return this.walletRepository.mutateWalletBalance({
      userId: params.userId,
      amount: params.amount,
      type: params.type,
      idempotencyKey: params.idempotencyKey,
      reference: params.reference,
      paymentTransactionId: params.paymentTransactionId,
      betSlipId: params.betSlipId,
      gameRoundId: params.gameRoundId,
      metadata: params.metadata,
    }, txClient);
  }

  /**
   * Debit user wallet (Deduct funds)
   */
  async debit(
    params: {
      userId: string;
      amount: number;
      type: LedgerEntryType;
      idempotencyKey: string;
      reference?: string;
      betSlipId?: string;
      gameRoundId?: string;
      metadata?: any;
    },
    txClient?: Prisma.TransactionClient
  ) {
    if (params.amount <= 0) {
      throw new ValidationError("Debit amount must be greater than zero");
    }

    // Negate amount to represent debit deduction
    return this.walletRepository.mutateWalletBalance({
      userId: params.userId,
      amount: -params.amount,
      type: params.type,
      idempotencyKey: params.idempotencyKey,
      reference: params.reference,
      betSlipId: params.betSlipId,
      gameRoundId: params.gameRoundId,
      metadata: params.metadata,
    }, txClient);
  }

  /**
   * Double-entry posting (ADR-0003 Phase B). Posts a balanced pair — the player
   * wallet credit (+amount) and the operator counter-entry (−amount) — atomically
   * in one transaction, summing to zero. Used by the confirmed-deposit flow.
   * The legacy single-entry credit/debit primitives above are unchanged.
   */
  async postDoubleEntry(
    params: {
      userId: string;
      amount: number;
      type: LedgerEntryType;
      operatorAccountType: AccountType;
      idempotencyKey: string;
      direction?: "CREDIT" | "DEBIT";
      reference?: string;
      paymentTransactionId?: string;
      betSlipId?: string;
      metadata?: any;
      // ADR-0006 §3/§8: segregated-bucket routing + grant tagging. Defaults CASH.
      balanceKind?: BalanceKind;
      bonusGrantId?: string;
    },
    txClient?: Prisma.TransactionClient
  ) {
    return this.walletRepository.postDoubleEntry(params, txClient);
  }

  /**
   * N-entry balanced ledger-group posting (ADR-0003). Posts every entry under one
   * transactionGroupId with a write-time Σ=0 guard (see repository). Used by flows
   * that split into more than two legs — e.g. a winning payout that withholds tax
   * (player +net / OPERATOR_PNL −gross / OPERATOR_TAX +tax). The legacy 2-entry
   * primitives above are unchanged.
   */
  async postLedgerGroup(
    params: {
      userId: string;
      entries: Array<{
        target: { kind: "WALLET" } | { kind: "ACCOUNT"; accountType: AccountType };
        amount: number;
        type: LedgerEntryType;
        idempotencyKey: string;
        reference?: string;
        paymentTransactionId?: string;
        betSlipId?: string;
        metadata?: Prisma.InputJsonValue;
        // ADR-0006 §3/§5.3: per-leg segregated-bucket routing + grant tag. Defaults
        // CASH so existing 3-leg win payouts are unchanged; a bonus-funded win routes
        // its player leg to BONUS, and the CLEARED conversion moves BONUS → CASH.
        balanceKind?: BalanceKind;
        bonusGrantId?: string;
      }>;
    },
    txClient?: Prisma.TransactionClient
  ) {
    return this.walletRepository.postLedgerGroup(params, txClient);
  }
}
