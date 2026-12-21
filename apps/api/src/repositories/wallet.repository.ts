import { prisma, Wallet, LedgerEntry, LedgerEntryType, LedgerEntryStatus, WalletStatus, AccountType, BalanceKind } from "@repo/db";
import { randomUUID } from "node:crypto";
import { InsufficientFundsError, IdempotencyConflictError, ValidationError } from "@repo/shared";
import { Prisma } from "@repo/db";

export class WalletRepository {
  async createWallet(userId: string, txClient?: Prisma.TransactionClient): Promise<Wallet> {
    const client = txClient ?? prisma;
    return client.wallet.create({
      data: {
        userId,
        currency: "KES",
        availableAmount: 0.0,
        reservedAmount: 0.0,
        status: WalletStatus.ACTIVE,
      },
    });
  }

  /**
   * Find wallet by userId
   */
  async getWalletByUserId(userId: string): Promise<Wallet | null> {
    return prisma.wallet.findUnique({
      where: { userId },
    });
  }

  /**
   * Fetch paginated ledger entries for a user
   */
  async getLedgerEntries(userId: string, limit: number = 20, offset: number = 0): Promise<LedgerEntry[]> {
    return prisma.ledgerEntry.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    });
  }

  /**
   * Check if a ledger entry with the given idempotency key already exists
   */
  async getLedgerEntryByIdempotencyKey(idempotencyKey: string): Promise<LedgerEntry | null> {
    return prisma.ledgerEntry.findUnique({
      where: { idempotencyKey },
    });
  }

  /**
   * Perform atomic row-locked balance mutation and ledger creation inside a transaction
   */
  async mutateWalletBalance(
    data: {
      userId: string;
      amount: number; // positive for credits, negative for debits
      type: LedgerEntryType;
      idempotencyKey: string;
      reference?: string;
      paymentTransactionId?: string;
      betSlipId?: string;
      gameRoundId?: string;
      metadata?: any;
      // ADR-0003 Phase B: links a player entry to its operator counter-entry.
      // Optional and defaulted — existing single-entry callers pass nothing and
      // behave exactly as before (entry.transactionGroupId stays null).
      transactionGroupId?: string;
      // ADR-0006 §3: which segregated bucket this entry moves. Defaults CASH so
      // every existing caller keeps hitting availableAmount byte-identically;
      // BONUS routes the delta to the non-withdrawable Wallet.bonusAmount instead.
      balanceKind?: BalanceKind;
      // ADR-0006 §8: links a bonus-effecting entry to the grant that caused it.
      bonusGrantId?: string;
    },
    txClient?: Prisma.TransactionClient
  ): Promise<LedgerEntry> {
    const {
      userId,
      amount,
      type,
      idempotencyKey,
      reference,
      paymentTransactionId,
      betSlipId,
      gameRoundId,
      metadata,
      transactionGroupId,
      balanceKind = BalanceKind.CASH,
      bonusGrantId,
    } = data;
    const isBonus = balanceKind === BalanceKind.BONUS;

    // 1. Safe outer check for idempotency to avoid transactions overhead
    const existing = await this.getLedgerEntryByIdempotencyKey(idempotencyKey);
    if (existing) {
      return existing;
    }

    const execute = async (client: Prisma.TransactionClient) => {
      // Re-verify idempotency inside transaction to prevent race conditions
      const innerExisting = await client.ledgerEntry.findUnique({
        where: { idempotencyKey },
      });
      if (innerExisting) {
        return innerExisting;
      }

      // Lock the player's wallet using row-level locking (SELECT ... FOR UPDATE).
      // bonusAmount is selected too so a BONUS-kind entry can mutate that bucket.
      const walletsLocked: any[] = await client.$queryRaw`
        SELECT id, "availableAmount", "reservedAmount", "bonusAmount", status
        FROM "Wallet"
        WHERE "userId" = ${userId}
        LIMIT 1
        FOR UPDATE
      `;

      const wallet = walletsLocked[0];
      if (!wallet) {
        throw new Error(`Wallet not found for user: ${userId}`);
      }

      if (wallet.status !== WalletStatus.ACTIVE) {
        throw new Error(`Wallet is not active: ${wallet.status}`);
      }

      // Route the delta to the segregated bucket named by balanceKind. CASH →
      // availableAmount (withdrawable); BONUS → bonusAmount (bet-only). Σ=0 and
      // idempotency are orthogonal to which bucket moves.
      const balanceBefore = Number(isBonus ? wallet.bonusAmount : wallet.availableAmount);
      const balanceAfter = balanceBefore + amount;

      // Prevent negative balances (Insufficient Funds check for debits)
      if (balanceAfter < 0) {
        throw new InsufficientFundsError(`Insufficient funds. Available: ${balanceBefore} KES, Proposed debit: ${Math.abs(amount)} KES`);
      }

      // Update the affected bucket only; the other bucket is left untouched.
      await client.wallet.update({
        where: { id: wallet.id },
        data: isBonus
          ? { bonusAmount: new Prisma.Decimal(balanceAfter) }
          : { availableAmount: new Prisma.Decimal(balanceAfter) },
      });

      // Write the double-entry LedgerEntry record
      const ledger = await client.ledgerEntry.create({
        data: {
          walletId: wallet.id,
          userId,
          type,
          status: LedgerEntryStatus.POSTED,
          balanceKind,
          amount: new Prisma.Decimal(amount),
          currency: "KES",
          balanceBefore: new Prisma.Decimal(balanceBefore),
          balanceAfter: new Prisma.Decimal(balanceAfter),
          idempotencyKey,
          reference: reference || null,
          paymentTransactionId: paymentTransactionId || null,
          betSlipId: betSlipId || null,
          gameRoundId: gameRoundId || null,
          bonusGrantId: bonusGrantId || null,
          transactionGroupId: transactionGroupId || null,
          metadata: metadata || {},
          postedAt: new Date(),
        },
      });

      return ledger;
    };

    if (txClient) {
      return execute(txClient);
    }

    // 2. Perform interactive transactional lock and write
    return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      return execute(tx);
    }, {
      // Keep timeout short to prevent lock resource hogs during high concurrent loads
      maxWait: 15000,
      timeout: 15000,
    });
  }

  /**
   * Double-entry posting primitive (ADR-0003 Phase B). Posts BOTH sides of a
   * balanced transaction in ONE Prisma transaction, sharing a generated
   * transactionGroupId:
   *   - player side: walletId set, +amount, wallet balance updated (reuses the
   *     row-locked single-entry primitive);
   *   - operator side: accountId set, walletId null, −amount, userId = related user.
   * The two amounts sum to zero. If EITHER insert fails the whole tx rolls back —
   * no orphan single-side entry. The legacy single-entry primitive is untouched;
   * only this new method writes paired entries.
   */
  async postDoubleEntry(
    data: {
      userId: string;            // related user (e.g. the depositor / withdrawer)
      amount: number;            // magnitude > 0
      type: LedgerEntryType;
      operatorAccountType: AccountType;
      idempotencyKey: string;    // player key; operator key = `${key}:op`
      // CREDIT (default): player +amount / operator −amount (e.g. deposit, reversal).
      // DEBIT: player −amount / operator +amount (e.g. withdrawal hold, bet stake).
      direction?: "CREDIT" | "DEBIT";
      reference?: string;
      paymentTransactionId?: string;
      betSlipId?: string;
      metadata?: any;
      // ADR-0006: post the pair against a segregated bucket. Defaults CASH so all
      // existing callers are unchanged; BONUS routes the player side to
      // Wallet.bonusAmount and tags both entries with the grant (bonusGrantId).
      balanceKind?: BalanceKind;
      bonusGrantId?: string;
    },
    txClient?: Prisma.TransactionClient
  ): Promise<{ transactionGroupId: string; playerEntry: LedgerEntry; operatorEntry: LedgerEntry }> {
    if (data.amount <= 0) {
      throw new ValidationError("postDoubleEntry amount must be greater than zero");
    }
    // Player-side signed delta; operator gets the exact negation → pair sums to zero.
    const playerDelta = data.direction === "DEBIT" ? -data.amount : data.amount;
    const playerKey = data.idempotencyKey;
    const operatorKey = `${data.idempotencyKey}:op`;

    // Outer idempotency: if this pair was already posted, return it — never
    // create a second player entry or an orphan operator entry.
    const existingPlayer = await this.getLedgerEntryByIdempotencyKey(playerKey);
    if (existingPlayer) {
      const existingOperator = await this.getLedgerEntryByIdempotencyKey(operatorKey);
      return {
        transactionGroupId: existingPlayer.transactionGroupId ?? "",
        playerEntry: existingPlayer,
        operatorEntry: existingOperator ?? existingPlayer,
      };
    }

    const execute = async (client: Prisma.TransactionClient) => {
      const transactionGroupId = randomUUID();

      // Player side — reuse the row-locked primitive; signed delta updates the wallet.
      const playerEntry = await this.mutateWalletBalance(
        {
          userId: data.userId,
          amount: playerDelta,
          type: data.type,
          idempotencyKey: playerKey,
          reference: data.reference,
          paymentTransactionId: data.paymentTransactionId,
          betSlipId: data.betSlipId,
          metadata: data.metadata,
          transactionGroupId,
          balanceKind: data.balanceKind,
          bonusGrantId: data.bonusGrantId,
        },
        client
      );

      // Operator side — the netting counter-entry (no wallet; balance computed).
      const account = await client.account.findUnique({
        where: { type: data.operatorAccountType },
      });
      if (!account) {
        throw new Error(`Operator account not found: ${data.operatorAccountType}`);
      }

      const operatorEntry = await client.ledgerEntry.create({
        data: {
          accountId: account.id,
          walletId: null,
          userId: data.userId,
          type: data.type,
          status: LedgerEntryStatus.POSTED,
          // Tag the operator counter-entry with the same kind/grant so the whole
          // pair is filterable as one BONUS grant movement for reconciliation.
          balanceKind: data.balanceKind ?? BalanceKind.CASH,
          amount: new Prisma.Decimal(-playerDelta),
          currency: "KES",
          balanceBefore: new Prisma.Decimal(0),
          balanceAfter: new Prisma.Decimal(0),
          idempotencyKey: operatorKey,
          reference: data.reference || null,
          paymentTransactionId: data.paymentTransactionId || null,
          betSlipId: data.betSlipId || null,
          bonusGrantId: data.bonusGrantId || null,
          transactionGroupId,
          metadata: data.metadata || {},
          postedAt: new Date(),
        },
      });

      return { transactionGroupId, playerEntry, operatorEntry };
    };

    if (txClient) {
      return execute(txClient);
    }
    return prisma.$transaction(execute, { maxWait: 15000, timeout: 15000 });
  }

  /**
   * N-entry balanced ledger-group primitive (ADR-0003). Posts an arbitrary number
   * of LedgerEntry rows in ONE transaction, all sharing one generated
   * transactionGroupId. Each entry targets either:
   *   - WALLET  → the related user's wallet (row-locked, balance updated, walletId set);
   *   - ACCOUNT → an operator account (accountId set, walletId null, balance computed).
   *
   * WRITE-TIME Σ=0 GUARD: the signed amounts are summed and asserted to equal zero
   * BEFORE any row is written — an unbalanced group throws and never reaches the DB.
   * This complements (does not replace) the Phase D reconciliation gate.
   *
   * Idempotent on entries[0].idempotencyKey (the group anchor): if that key already
   * exists the whole group is treated as already-posted and returned, so a re-run
   * never double-posts or leaves an orphan operator entry. The existing 2-entry flows
   * stay on postDoubleEntry for now; a future follow-up can make postDoubleEntry a
   * thin wrapper over this method.
   */
  async postLedgerGroup(
    data: {
      userId: string; // related user (shared by every entry in the group)
      entries: Array<{
        target: { kind: "WALLET" } | { kind: "ACCOUNT"; accountType: AccountType };
        amount: number; // signed; the whole group must sum to zero
        type: LedgerEntryType;
        idempotencyKey: string;
        reference?: string;
        paymentTransactionId?: string;
        betSlipId?: string;
        metadata?: Prisma.InputJsonValue;
        // ADR-0006 §3/§5.3: which segregated bucket a WALLET leg moves (defaults CASH
        // when omitted, so every existing caller is byte-identical) + the grant tag.
        // Lets a group route legs to DIFFERENT buckets — e.g. the bonus→cash CLEARED
        // conversion (player −B BONUS / player +B CASH) and bonus-funded win credits.
        balanceKind?: BalanceKind;
        bonusGrantId?: string;
      }>;
    },
    txClient?: Prisma.TransactionClient
  ): Promise<{ transactionGroupId: string; entries: LedgerEntry[] }> {
    if (data.entries.length < 2) {
      throw new ValidationError("postLedgerGroup requires at least two entries");
    }

    // Write-time conservation guard — reject an unbalanced group before any insert.
    const signedSum = data.entries.reduce((s, e) => s + e.amount, 0);
    if (Math.abs(signedSum) > 1e-6) {
      throw new ValidationError(
        `Unbalanced ledger group: signed amounts sum to ${signedSum}, expected 0`
      );
    }

    // Outer idempotency on the anchor (first) entry — return the existing group
    // instead of re-posting. Mirrors postDoubleEntry's outer short-circuit.
    const anchorKey = data.entries[0]!.idempotencyKey;
    const existingAnchor = await this.getLedgerEntryByIdempotencyKey(anchorKey);
    if (existingAnchor) {
      const groupId = existingAnchor.transactionGroupId;
      const entries = groupId
        ? await prisma.ledgerEntry.findMany({ where: { transactionGroupId: groupId } })
        : [existingAnchor];
      return { transactionGroupId: groupId ?? "", entries };
    }

    const execute = async (client: Prisma.TransactionClient) => {
      const transactionGroupId = randomUUID();
      const created: LedgerEntry[] = [];

      for (const e of data.entries) {
        if (e.target.kind === "WALLET") {
          // Player side — reuse the row-locked primitive; signed delta updates the wallet.
          created.push(
            await this.mutateWalletBalance(
              {
                userId: data.userId,
                amount: e.amount,
                type: e.type,
                idempotencyKey: e.idempotencyKey,
                reference: e.reference,
                paymentTransactionId: e.paymentTransactionId,
                betSlipId: e.betSlipId,
                metadata: e.metadata,
                transactionGroupId,
                // Route this leg to the named bucket (mutateWalletBalance defaults
                // CASH when undefined) and tag it to the grant for reconciliation.
                balanceKind: e.balanceKind,
                bonusGrantId: e.bonusGrantId,
              },
              client
            )
          );
          continue;
        }

        // Operator side — counter-entry against an operator account (no wallet).
        const account = await client.account.findUnique({
          where: { type: e.target.accountType },
        });
        if (!account) {
          throw new Error(`Operator account not found: ${e.target.accountType}`);
        }
        created.push(
          await client.ledgerEntry.create({
            data: {
              accountId: account.id,
              walletId: null,
              userId: data.userId,
              type: e.type,
              status: LedgerEntryStatus.POSTED,
              // Tag the operator counter-entry with the same kind/grant so the whole
              // group is filterable as one bonus movement (mirrors postDoubleEntry).
              // Bare pass-through: Prisma treats undefined as "use the column default"
              // (balanceKind → CASH, bonusGrantId → null), so no extra branch here.
              balanceKind: e.balanceKind,
              bonusGrantId: e.bonusGrantId,
              amount: new Prisma.Decimal(e.amount),
              currency: "KES",
              balanceBefore: new Prisma.Decimal(0),
              balanceAfter: new Prisma.Decimal(0),
              idempotencyKey: e.idempotencyKey,
              reference: e.reference || null,
              paymentTransactionId: e.paymentTransactionId || null,
              betSlipId: e.betSlipId || null,
              transactionGroupId,
              metadata: e.metadata ?? {},
              postedAt: new Date(),
            },
          })
        );
      }

      return { transactionGroupId, entries: created };
    };

    if (txClient) {
      return execute(txClient);
    }
    return prisma.$transaction(execute, { maxWait: 15000, timeout: 15000 });
  }
}
