/**
 * Ledger-conservation reconciliation — real-Postgres tests (Phase D lite).
 *
 * RC-1  clean book → ok:true, counts correct, run row persisted.
 * RC-2  seeded raw balance divergence (OUTSIDE the primitives) → detected: correct
 *       wallet, CASH kind, drift amount.
 * RC-3  unbalanced group seeded via raw SQL → INV-2 catches it.
 * RC-4  bonus-vs-cash kind separation: bonusAmount-only divergence → BONUS kind,
 *       cash clean.
 * RC-5  re-runnable; runs append history, never overwrite.
 * RC-6  read-only proof: after a run over a dirty book, the dirty values are UNCHANGED.
 *
 * The service reconciles the WHOLE book, so the ok:false / dirty tests assert on
 * THEIR specific seeded wallet/group (robust to any ambient rows), never a global flag.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  prisma,
  AccountType,
  BalanceKind,
  LedgerEntryType,
  ReconciliationStatus,
  VerificationStatus,
} from "@repo/db";
import { AuthService } from "../services/auth.service.js";
import { WalletRepository } from "../repositories/wallet.repository.js";
import { WithdrawalService } from "../services/withdrawal.service.js";
import { LedgerReconciliationService } from "../services/ledger-reconciliation.service.js";
import { FakeSmsProvider, type SmsProvider } from "../services/sms-provider.js";

const authService = new AuthService();
const walletRepo = new WalletRepository();

function rand6(): string {
  return Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
}

async function makeUser(rand: string): Promise<{ userId: string; walletId: string }> {
  const reg = await authService.register({
    dateOfBirth: "1990-01-01",
    phone: `0755${rand}`,
    password: "Recon1!",
    email: `ledrec_${rand}@sportsbook.example`,
    firstName: "Led",
    lastName: "Rec",
  });
  const userId = reg.user.id;
  const wallet = await prisma.wallet.findUnique({ where: { userId } });
  return { userId, walletId: wallet!.id };
}

async function cleanup(userId: string, runIds: string[]): Promise<void> {
  try {
    for (const id of runIds) {
      await prisma.ledgerReconciliationRun.deleteMany({ where: { id } });
    }
    await prisma.ledgerEntry.deleteMany({ where: { userId } });
    await prisma.paymentTransaction.deleteMany({ where: { userId } });
    await prisma.wallet.deleteMany({ where: { userId } });
    await prisma.userSession.deleteMany({ where: { userId } });
    await prisma.userProfile.deleteMany({ where: { userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  } catch {
    /* best-effort cleanup */
  }
}

// ── RC-1: clean book ──────────────────────────────────────────────────────────

test("RC-1 — clean book reconciles ok:true, counts, run persisted (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  // A balanced CASH deposit: the group sums to zero AND the wallet's availableAmount
  // is moved by exactly the ledger amount → both invariants hold for this wallet.
  const { transactionGroupId } = await walletRepo.postDoubleEntry({
    userId,
    amount: 500,
    type: LedgerEntryType.DEPOSIT,
    operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
    idempotencyKey: `rc1_dep_${rand}`,
    direction: "CREDIT",
  });

  // Default-deps construction (exercises the prisma/createSmsProvider/config fallbacks).
  const svc = new LedgerReconciliationService();
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.equal(result.ok, true, "a balanced book must reconcile ok:true");
  assert.ok(result.walletsChecked >= 1, "at least our wallet was checked");
  assert.ok(result.groupsChecked >= 1, "at least our group was checked");
  assert.ok(
    !result.discrepancies.some((d) => d.walletId === walletId),
    "our wallet must not be flagged"
  );
  assert.ok(
    !result.discrepancies.some((d) => d.groupId === transactionGroupId),
    "our group must not be flagged"
  );

  const run = await prisma.ledgerReconciliationRun.findUnique({ where: { id: result.runId } });
  assert.ok(run, "run row persisted");
  assert.equal(run!.status, ReconciliationStatus.COMPLETED);
  assert.equal(run!.ok, true);
  assert.equal(run!.discrepancyCount, 0);
  assert.ok(run!.finishedAt, "finishedAt stamped");

  // Amendment 2: the legacy INV-2 blind spot is recorded as a number every run.
  assert.equal(typeof result.ungroupedLegCount, "number", "ungrouped legacy count reported");
  assert.ok(result.ungroupedLegCount >= 0);
  const meta = run!.metadata as { ungroupedLegCount?: number } | null;
  assert.equal(
    typeof meta?.ungroupedLegCount,
    "number",
    "ungroupedLegCount persisted to run metadata"
  );
});

// ── RC-2: raw balance divergence detected (INV-1, CASH) ─────────────────────────

test("RC-2 — raw balance divergence detected: wallet, CASH kind, drift + SMS alert (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  await walletRepo.postDoubleEntry({
    userId,
    amount: 500,
    type: LedgerEntryType.DEPOSIT,
    operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
    idempotencyKey: `rc2_dep_${rand}`,
    direction: "CREDIT",
  });

  // Divergence OUTSIDE the primitives: bump availableAmount by 100 with no ledger leg.
  await prisma.$executeRaw`
    UPDATE "Wallet" SET "availableAmount" = "availableAmount" + 100 WHERE id = ${walletId}
  `;

  const fakeSms = new FakeSmsProvider();
  const svc = new LedgerReconciliationService({
    db: prisma,
    sms: fakeSms,
    alertPhone: "+254700000001",
  });
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.equal(result.ok, false, "a divergent book must reconcile ok:false");
  const d = result.discrepancies.find(
    (x) => x.walletId === walletId && x.balanceKind === BalanceKind.CASH
  );
  assert.ok(d, "our CASH divergence must be flagged");
  assert.equal(d!.invariant, "INV1_WALLET");
  assert.equal(d!.expected, "500.00", "expected = Σ ledger legs");
  assert.equal(d!.actual, "600.00", "actual = the stored (tampered) wallet balance");
  assert.equal(d!.drift, "100.00", "drift = actual − expected");

  // Persisted to the discrepancy table.
  const persisted = await prisma.ledgerReconciliationDiscrepancy.findMany({
    where: { runId: result.runId, walletId },
  });
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0]!.balanceKind, BalanceKind.CASH);
  assert.equal(Number(persisted[0]!.drift), 100);

  // Loud alert: SMS sent to the configured owner number.
  assert.equal(fakeSms.messages.length, 1, "an SMS alert is sent on ok:false");
  assert.equal(fakeSms.messages[0]!.to, "+254700000001");

  // getDiscrepancies read path.
  const viaService = await svc.getDiscrepancies(result.runId);
  assert.ok(viaService.some((x) => x.walletId === walletId));
});

// ── RC-3: unbalanced group detected (INV-2) ─────────────────────────────────────

test("RC-3 — unbalanced group seeded via raw SQL is caught by INV-2 (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId } = await makeUser(rand);
  const runIds: string[] = [];
  const groupId = randomUUID();
  t.after(async () => {
    await prisma.ledgerEntry.deleteMany({ where: { transactionGroupId: groupId } });
    await cleanup(userId, runIds);
  });

  const bank = await prisma.account.findUnique({
    where: { type: AccountType.OPERATOR_BANK_CLEARING },
  });

  // A single operator-side leg (walletId NULL, satisfies the wallet-XOR-account CHECK)
  // whose group fails to net to zero — the exact shape a partial/orphan write leaves.
  // Operator side → no wallet bucket touched, so INV-1 stays clean and this isolates INV-2.
  await prisma.$executeRaw`
    INSERT INTO "LedgerEntry"
      (id, "accountId", "userId", type, status, "balanceKind", amount, currency,
       "balanceBefore", "balanceAfter", "idempotencyKey", "transactionGroupId", "createdAt")
    VALUES
      (${`rc3_leg_${rand}`}, ${bank!.id}, ${userId},
       'ADJUSTMENT_CREDIT'::"LedgerEntryType",
       'POSTED'::"LedgerEntryStatus",
       'CASH'::"BalanceKind",
       250, 'KES', 0, 0, ${`rc3_key_${rand}`}, ${groupId}, now())
  `;

  const svc = new LedgerReconciliationService();
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.equal(result.ok, false);
  const d = result.discrepancies.find((x) => x.groupId === groupId);
  assert.ok(d, "the unbalanced group must be flagged");
  assert.equal(d!.invariant, "INV2_GROUP");
  assert.equal(d!.expected, "0");
  assert.equal(d!.actual, "250.00", "actual = the group's non-zero leg sum");
  assert.equal(d!.drift, "250.00");
});

// ── RC-4: bonus-vs-cash kind separation ─────────────────────────────────────────

test("RC-4 — bonus-only divergence reported as BONUS, cash bucket clean (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  // Balanced CASH deposit (available == cash legs) — cash must stay clean.
  await walletRepo.postDoubleEntry({
    userId,
    amount: 500,
    type: LedgerEntryType.DEPOSIT,
    operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
    idempotencyKey: `rc4_cash_${rand}`,
    direction: "CREDIT",
  });
  // Balanced BONUS credit into the segregated bucket (bonusAmount == bonus legs).
  await walletRepo.postDoubleEntry({
    userId,
    amount: 300,
    type: LedgerEntryType.BONUS_CREDIT,
    operatorAccountType: AccountType.OPERATOR_PROMO,
    idempotencyKey: `rc4_bonus_${rand}`,
    direction: "CREDIT",
    balanceKind: BalanceKind.BONUS,
  });

  // Divergence in the BONUS bucket ONLY, outside the primitives.
  await prisma.$executeRaw`
    UPDATE "Wallet" SET "bonusAmount" = "bonusAmount" - 50 WHERE id = ${walletId}
  `;

  const svc = new LedgerReconciliationService();
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.equal(result.ok, false);
  const bonusD = result.discrepancies.find(
    (x) => x.walletId === walletId && x.balanceKind === BalanceKind.BONUS
  );
  assert.ok(bonusD, "BONUS divergence must be flagged");
  assert.equal(bonusD!.expected, "300.00", "expected = Σ BONUS legs");
  assert.equal(bonusD!.actual, "250.00", "actual = tampered bonusAmount");
  assert.equal(bonusD!.drift, "-50.00");

  const cashD = result.discrepancies.find(
    (x) => x.walletId === walletId && x.balanceKind === BalanceKind.CASH
  );
  assert.equal(cashD, undefined, "the CASH bucket for this wallet must be clean");
});

// ── RC-5: re-runnable, history appends ──────────────────────────────────────────

test("RC-5 — re-runnable; runs append history, never overwrite (real Postgres)", async (t) => {
  const runIds: string[] = [];
  t.after(async () => {
    for (const id of runIds) {
      await prisma.ledgerReconciliationRun.deleteMany({ where: { id } });
    }
  });

  const svc = new LedgerReconciliationService();
  const first = await svc.runReconciliation(new Date());
  runIds.push(first.runId);
  const second = await svc.runReconciliation(new Date());
  runIds.push(second.runId);

  assert.notEqual(first.runId, second.runId, "each run is a distinct new row");

  const runs = await svc.getRuns(50);
  assert.ok(runs.some((r) => r.id === first.runId), "first run is in history");
  assert.ok(runs.some((r) => r.id === second.runId), "second run is in history");

  // The first run row is untouched by the second run (append, not overwrite).
  const firstRow = await prisma.ledgerReconciliationRun.findUnique({ where: { id: first.runId } });
  assert.ok(firstRow);
  assert.equal(firstRow!.status, ReconciliationStatus.COMPLETED);
  assert.ok(firstRow!.finishedAt);
});

// ── RC-6: read-only proof ───────────────────────────────────────────────────────

test("RC-6 — read-only: dirty balances + ledger rows UNCHANGED after a run (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  await walletRepo.postDoubleEntry({
    userId,
    amount: 500,
    type: LedgerEntryType.DEPOSIT,
    operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
    idempotencyKey: `rc6_dep_${rand}`,
    direction: "CREDIT",
  });

  // Make the book dirty: force availableAmount to a wrong value.
  await prisma.$executeRaw`UPDATE "Wallet" SET "availableAmount" = 999 WHERE id = ${walletId}`;

  const before = await prisma.wallet.findUnique({ where: { id: walletId } });
  const beforeLegCount = await prisma.ledgerEntry.count({ where: { walletId } });

  const svc = new LedgerReconciliationService();
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  // It REPORTED the divergence…
  assert.equal(result.ok, false);
  assert.ok(
    result.discrepancies.some((d) => d.walletId === walletId),
    "the dirty wallet is reported"
  );

  // …but did NOT fix it: the dirty values are exactly as they were.
  const after = await prisma.wallet.findUnique({ where: { id: walletId } });
  assert.equal(
    after!.availableAmount.toString(),
    before!.availableAmount.toString(),
    "availableAmount must be untouched"
  );
  assert.equal(
    after!.bonusAmount.toString(),
    before!.bonusAmount.toString(),
    "bonusAmount must be untouched"
  );
  const afterLegCount = await prisma.ledgerEntry.count({ where: { walletId } });
  assert.equal(afterLegCount, beforeLegCount, "no ledger rows added or removed");
});

// ── RC-7 (hardening): a crashed run is marked FAILED and rethrown ───────────────

test("RC-7 — query failure marks the run FAILED and rethrows (real Postgres)", async (t) => {
  const runIds: string[] = [];
  t.after(async () => {
    for (const id of runIds) {
      await prisma.ledgerReconciliationRun.deleteMany({ where: { id } });
    }
  });

  // Delegate everything to the real client EXCEPT $queryRaw, which throws — so the
  // run row is created for real, the invariant query blows up, and the catch path
  // that flips the run to FAILED (and rethrows) is exercised.
  const throwingDb = new Proxy(prisma, {
    get(target, prop, receiver) {
      if (prop === "$queryRaw") {
        return () => {
          throw new Error("boom-queryraw");
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as typeof prisma;

  const failedBefore = await prisma.ledgerReconciliationRun.count({
    where: { status: ReconciliationStatus.FAILED },
  });

  const svc = new LedgerReconciliationService({ db: throwingDb });
  await assert.rejects(() => svc.runReconciliation(new Date()), /boom-queryraw/);

  const failedRows = await prisma.ledgerReconciliationRun.findMany({
    where: { status: ReconciliationStatus.FAILED },
    orderBy: { startedAt: "desc" },
  });
  assert.equal(failedRows.length, failedBefore + 1, "exactly one new FAILED run");
  const failed = failedRows[0]!;
  runIds.push(failed.id);
  assert.equal(failed.status, ReconciliationStatus.FAILED);
  assert.ok(failed.finishedAt, "FAILED run is stamped finishedAt");
  assert.equal(failed.ok, false);
});

// ── RC-8 (hardening): a failed SMS alert never breaks the run ───────────────────

test("RC-8 — SMS alert failure is swallowed; the run still completes (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  await walletRepo.postDoubleEntry({
    userId,
    amount: 500,
    type: LedgerEntryType.DEPOSIT,
    operatorAccountType: AccountType.OPERATOR_BANK_CLEARING,
    idempotencyKey: `rc8_dep_${rand}`,
    direction: "CREDIT",
  });
  await prisma.$executeRaw`UPDATE "Wallet" SET "availableAmount" = "availableAmount" + 10 WHERE id = ${walletId}`;

  const throwingSms: SmsProvider = {
    async send() {
      throw new Error("sms-down");
    },
  };
  const svc = new LedgerReconciliationService({
    db: prisma,
    sms: throwingSms,
    alertPhone: "+254700000002",
  });

  // Must NOT reject even though the alert SMS throws.
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.equal(result.ok, false, "divergence still detected");
  const run = await prisma.ledgerReconciliationRun.findUnique({ where: { id: result.runId } });
  assert.equal(run!.status, ReconciliationStatus.COMPLETED, "run completes despite alert failure");
});

// ── RC-9: in-flight withdrawal (reserve/hold) is NOT a false alarm ──────────────

test("RC-9 — in-flight withdrawal reconciles ok:true (reserve is a ledger-backed hold) (real Postgres)", async (t) => {
  const rand = rand6();
  const { userId, walletId } = await makeUser(rand);
  const runIds: string[] = [];
  t.after(async () => cleanup(userId, runIds));

  // KYC-verify + fund KES 1000 (single-entry CASH credit).
  await prisma.user.update({
    where: { id: userId },
    data: { verificationStatus: VerificationStatus.VERIFIED },
  });
  await walletRepo.mutateWalletBalance({
    userId,
    amount: 1000,
    type: LedgerEntryType.DEPOSIT,
    idempotencyKey: `rc9_fund_${rand}`,
  });

  // Real withdrawal path with a fake B2C client: the request posts a WITHDRAWAL_HOLD
  // double-entry (player −500 CASH / operator +500) and leaves the PaymentTransaction
  // PENDING — B2C not yet resolved. This is the "in-flight / reserved" state.
  const conversationId = `rc9_b2c_${rand}`;
  const mockB2C = { paymentRequest: async () => conversationId };
  const withdrawalService = new WithdrawalService({
    b2cClient: mockB2C as never,
    redis: null,
    queue: null,
    b2cResultUrl: "https://test.sportsbook.example/b2c-result",
    b2cTimeoutUrl: "https://test.sportsbook.example/b2c-timeout",
  });
  await withdrawalService.requestWithdrawal(userId, 500, `0755${rand}`);

  // As-found mechanics: availableAmount dropped by 500, reservedAmount UNTOUCHED (0),
  // and a WITHDRAWAL_HOLD player leg of −500 was posted.
  const w = await prisma.wallet.findUnique({ where: { id: walletId } });
  assert.equal(w!.availableAmount.toString(), "500", "hold debits availableAmount");
  assert.equal(Number(w!.reservedAmount), 0, "reserve does NOT move reservedAmount");
  const hold = await prisma.ledgerEntry.findFirst({
    where: { userId, type: LedgerEntryType.WITHDRAWAL_HOLD, walletId: { not: null } },
  });
  assert.ok(hold, "WITHDRAWAL_HOLD leg posted at reserve time");
  assert.equal(Number(hold!.amount), -500);

  // The invariant must NOT false-alarm on this perfectly normal in-flight state.
  const svc = new LedgerReconciliationService();
  const result = await svc.runReconciliation(new Date());
  runIds.push(result.runId);

  assert.ok(
    !result.discrepancies.some((d) => d.walletId === walletId),
    "in-flight withdrawal wallet must reconcile clean — no false alarm"
  );
});
