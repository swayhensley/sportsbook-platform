# ADR-0005: Registration bonus — ledger model + OPERATOR_PROMO account

**Date**: 2026-07-02
**Status**: Accepted (Phase A — foundation only). Product decisions in §"Open
decisions" are **unresolved** and MUST be answered before Phase B (auto-credit,
wagering, withdrawal rules).

## Context

We want to grant new players a registration bonus. Before any product logic
(when it triggers, whether it is withdrawable, wagering requirements), we need a
**money model** that represents a bonus grant correctly under the platform's
double-entry rules (CLAUDE.md §6.1): every credit to a player wallet must have an
equal-and-opposite operator counter-entry so the signed sum of all `LedgerEntry`
rows is always zero.

A bonus is unlike a deposit. In a deposit, real cash arrives and the operator's
bank-clearing account is the counterparty. In a bonus, **no external cash moves** —
the operator is granting promotional credit out of its own pocket. That grant is a
marketing **expense** the moment it is issued, and it needs its own counter-account
so bonus liability is never commingled with cash (`OPERATOR_BANK_CLEARING`), house
P&L on bets (`OPERATOR_PNL`), or tax owed to KRA (`OPERATOR_TAX`).

The existing ledger already provides everything needed to post the grant safely:
- `postDoubleEntry(...)` — posts a balanced player/operator pair in one Prisma
  transaction, sharing one `transactionGroupId`, Σ=0, idempotent on the key
  (ADR-0003 Phase B; `wallet.repository.ts`).
- `LedgerEntryType.BONUS_CREDIT` / `BONUS_DEBIT` — already in the enum.
- The `ledger_entry_wallet_xor_account` CHECK — exactly one of {walletId,
  accountId} per row.

The **only** missing primitive is a dedicated operator account to be the bonus
counterparty, plus a thin, tested call that posts the grant through the existing
primitive. This ADR adds exactly those. It deliberately does **not** decide the
product rules — it makes a bonus *representable*, not *automatic*.

## Decision

**Domain model.** A registration-bonus grant is a single balanced ledger pair:

```
player wallet   +bonus   (LedgerEntryType.BONUS_CREDIT, walletId set)
OPERATOR_PROMO  −bonus   (LedgerEntryType.BONUS_CREDIT, accountId set)
                 ─────
                    0     one transactionGroupId, Σ=0
```

- **New account type `OPERATOR_PROMO`** ("Operator Promo / Bonus Expense") — the
  singleton operator counter-account for promotional credit. Balance is computed
  from its `LedgerEntry` rows (never stored). Its running balance is, by
  construction, the negative of all outstanding + redeemed bonus credit granted —
  i.e. the operator's promotional-expense ledger.

- **Bonus context boundary.** Bonus policy (eligibility, trigger, wagering) is a
  Promotions concern; the *ledger write* is a PAM concern. Phase A introduces
  `bonus.service.ts` (Promotions) whose sole method delegates the balanced posting
  to `WalletService.postDoubleEntry` (PAM). No new posting logic is written — the
  bonus service is a semantic wrapper that fixes `type = BONUS_CREDIT`,
  `operatorAccountType = OPERATOR_PROMO`, `direction = CREDIT`. This keeps the
  ledger primitive as the single place money moves.

- **Idempotency.** The grant is idempotent on a caller-supplied **bonus key**
  (e.g. `regbonus:<userId>`). Re-invoking with the same key returns the existing
  pair and credits exactly once — the same guarantee the deposit flow relies on.
  This is what makes a future "credit once per player" rule safe to build on.

**Explicitly out of scope for Phase A** (additive-only foundation):
- No call from `register` (or any flow) invokes the primitive yet.
- No wagering-requirement tracking, no withdrawal restriction, no segregated
  bonus balance column, no expiry job. Those follow once the decisions below land.

## Open decisions (MUST resolve before Phase B)

These are product decisions, not code decisions. Phase A does not encode them; it
is built so that any of the recommended choices can be layered on without
reworking the grant primitive.

| # | Decision | Options | **Recommendation** |
|---|---|---|---|
| D1 | Withdrawable vs bet-only + wagering requirement | (a) cash-equivalent, instantly withdrawable; (b) **bet-only**, unlocked to cash only after a wagering requirement (e.g. Nx turnover) | **(b) bet-only + wagering requirement.** Withdrawable bonuses are an abuse/AML magnet (register → withdraw). Bet-only is the Kenyan-market and BCLB-aligned norm. ⚠️ *Decision needed.* |
| D2 | Credit trigger | (a) at registration; (b) at first deposit; (c) after KYC/verification | **(c/b) after verification, or on first deposit** — never bare registration. Gate on a verified, funded account to curb multi-account farming. Exact gate is a growth/compliance call. ⚠️ *Decision needed.* |
| D3 | Segregated cash vs bonus balance | (a) single commingled `availableAmount`; (b) **segregated** cash and bonus balances | **(b) segregated.** A wagering requirement (D1b) is unenforceable if bonus and cash are commingled — you cannot tell which funds are unlocked. Segregation also makes "cash first / bonus first" staking order explicit. ⚠️ *Decision needed.* Note: Phase A posts the grant to the existing single `availableAmount`; segregation is a Phase-B schema change (new balance bucket) that this ADR flags but does not yet implement. |

**Recommended target shape: bet-only, segregated, with a wagering requirement,
credited post-verification.** All three are flagged as decisions to lock before
Phase B begins.

## Consequences

**Enables**
- A registration bonus (and any future promo grant) is representable today as a
  balanced, idempotent, auditable ledger pair — no new money-movement code.
- `OPERATOR_PROMO` isolates promotional expense from cash, P&L, and tax, so GGR
  and bonus-cost reporting are clean SQL aggregates over the ledger (CLAUDE.md §6.7).
- The idempotent bonus key is the hook a "one bonus per player" rule attaches to.

**Constrains / defers**
- Phase A credits the single `availableAmount`. If D1=bet-only and D3=segregated
  are chosen (recommended), Phase B must add a segregated bonus balance and a
  wagering-progress model **before** any auto-credit ships — otherwise a granted
  bonus would be immediately withdrawable as cash. Until Phase B, the primitive is
  callable but intentionally **un-wired** from `register`.
- `ALTER TYPE ... ADD VALUE` for the enum is delivered in its own migration,
  separate from the seed INSERT, because Postgres forbids using a newly-added enum
  value in the same transaction that adds it.

## Alternatives considered

- **Reuse `OPERATOR_PNL` as the counterparty.** Rejected: commingles marketing
  spend with betting margin, corrupting both GGR and bonus-cost reporting.
- **Reuse `OPERATOR_BANK_CLEARING`.** Rejected: that account represents real
  external cash movement; a bonus moves no cash, so it would misstate the cash
  position and bank reconciliation.
- **Single-entry credit (bump the wallet, no counter-entry).** Rejected: violates
  the double-entry invariant (CLAUDE.md §6.1) — the ledger would no longer sum to
  zero.
- **Decide withdrawable/wagering/segregation now, in code.** Rejected: these are
  product + compliance calls (D1–D3). Encoding an assumption risks shipping a
  withdrawable bonus (abuse) or an unenforceable wagering rule. Foundation first,
  policy once decided.
