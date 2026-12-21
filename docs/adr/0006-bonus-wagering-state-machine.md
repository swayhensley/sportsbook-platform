# ADR-0006: Bonus wagering state machine + segregated balance

**Date**: 2026-07-02 (finalized 2026-07-02 — all decisions CLOSED)
**Status**: **Accepted — Phase B-DESIGN.** All §9 decisions are resolved and the
policy defaults are signed off; the design is ready for Phase B-impl (§12). This
ADR is still **design-only** — no migration applied, no service/route changes.
Builds on ADR-0005 (Phase A: `OPERATOR_PROMO` account + `BonusService.creditBonus`
balanced-pair primitive).

> This ADR is **Phase B-DESIGN**. It defines the domain model, the ledger effects
> of every transition, and a schema/migration **plan**. Implementation
> (Phase B-impl, §12) is owner-only money-path work, one small real-DB-tested PR
> per transition. The draft TS types in §7 and the migration plan in §8 are
> **not applied** by this ADR. Every §9 decision is now **CLOSED** — impl has no
> remaining ambiguity to resolve.

> **Amendment — 2026-07-04 (B-impl-5):** the min-odds floor is enforced at
> **PLACEMENT** (a below-floor bonus-funded bet is **refused** with a typed error),
> superseding the original "accept the bet, accrue zero" wording in §5.1(3)/**D4**.
> **Rationale (owner decision):** a bet that burns bonus while contributing nothing
> toward the requirement is a support-ticket generator — refuse it clearly instead.
> Consequence: a settled bonus-funded bet **always** qualifies, so
> `BonusWageringContribution.counted` **always equals `bonusFundedStake`** (the field
> is retained for audit/reconstruction; the accrue-zero branch is dead by
> construction). Cash bets remain un-gated. See §5.1(3) and D4 below.

> **Amendment — 2026-07-04 (B-impl-7 — expiry sweep, the final transition):**
> 1. **Sweep implemented.** A **repeatable `BONUS_EXPIRY_SWEEP`** job on the *single*
>    platform bonus worker (dispatch-by-name, no second consumer) batch-expires every
>    grant past `expiresAt` still in {ACTIVE, WAGERING}: per-grant CAS → **EXPIRED**
>    (new `expiredAt` timestamp) + forfeit the whole remaining bucket via a balanced
>    pair **player −rem (BONUS) / `OPERATOR_PROMO` +rem** (the exact mirror of
>    activation's credit; empty bucket → no posting). Crash-safe/idempotent per grant.
> 2. **Schema:** added `BonusGrant.expiredAt` (additive, nullable) — the EXPIRED
>    transition's timestamp (the design had `forfeitedAt` for FORFEITED but no EXPIRED
>    field). See §8.
> 3. **`now < expiresAt` on CLEARED is SUPERSEDED.** The §4.2 CLEARED guard originally
>    required `now < expiresAt`. **Owner decision:** clearing is **time-agnostic** — the
>    clearing/expiry contention resolves purely by **whichever CAS lands first** (both
>    are `updateMany`-guarded on the prior status). A bet that completes wagering in the
>    sweep-lag window (past `expiresAt`, before the sweep runs) therefore **clears to
>    cash** rather than forfeiting — honouring a genuinely-met requirement over batch
>    lag. See §4.2 (CLEARED row) and §5.6.
> 4. **Lag-window guard:** `getFundingGrant` additionally filters `expiresAt > now`, so
>    an overdue-but-unswept grant cannot fund a *new* bet in real time (§5.2).
> 5. **FORFEITED** stays **writer-less** — trigger is manual/policy/self-exclusion
>    (§4.2/§5.6), a separate future admin track; the sweep only writes EXPIRED.

---

## 1. Context

ADR-0005 made a bonus *representable* (a balanced `player +bonus / OPERATOR_PROMO
−bonus` pair, Σ=0, idempotent) but deliberately un-wired and un-restricted. The
locked product decisions are now:

- **Trigger — post-verification, grant SHAPE 2.** A `BonusGrant` is created
  **PENDING at registration** (shown to the user as "300 KES — verify to
  unlock"; **no money moves**). On the admin KYC `VERIFY` transition
  (`admin.service.setKycVerification` → `verificationStatus = VERIFIED`) the grant
  **activates** and is credited via `BonusService.creditBonus` (Phase A). The
  `register()` auth path is **not** modified to credit; grant *creation* is
  decoupled from the auth transaction (§6.1).
- **Bet-only, non-withdrawable, with a wagering requirement.** Bonus funds (and
  winnings derived from bonus stakes) can be staked but never withdrawn until the
  wagering requirement is met and the bonus **clears** to cash.
- **Segregated cash vs bonus balance** (§3 — the crux).
- **Policy is config, not hardcoded.** Wagering multiplier, min-odds floor, and
  expiry window come from promo-config/env with sensible defaults; the state
  machine must be correct for *any* values.

### 1.1 Existing seams this design attaches to (verified in code)

| Seam | Location | Relevance |
|---|---|---|
| Wallet balance | `Wallet.availableAmount` (cash) + `reservedAmount`, `Decimal(18,2)`; kept in sync with the ledger by `mutateWalletBalance` (row-locked) | Bonus needs a **distinct bucket** here |
| Posting primitive | `WalletRepository.postDoubleEntry` / `postLedgerGroup` — one `transactionGroupId`, write-time Σ=0 guard | All bonus effects post through these |
| Bonus credit | `BonusService.creditBonus` (ADR-0005) — `BONUS_CREDIT`, `OPERATOR_PROMO`, idempotent | The ACTIVE effect |
| KYC verify | `admin.service.setKycVerification` — updates `verificationStatus` + writes `AuditLog` in one `$transaction` | The **ACTIVATE** hook |
| Placement debit | `bet.service` → `postDoubleEntry` DEBIT / `OPERATOR_PNL`, drawing `availableAmount` | Where the **draw order** applies |
| Withdrawal | `withdrawal.service` — gates on `verificationStatus === VERIFIED`, debits `availableAmount` | **Cash-only** falls out structurally |
| Ledger types | `BONUS_CREDIT`, `BONUS_DEBIT`, `ADJUSTMENT_CREDIT/DEBIT` already in `LedgerEntryType` | No enum churn for effects |

### 1.2 Reconciling the legacy `UserBonus` / `BonusCampaign` scaffold

The schema already carries `UserBonus` (`UserBonusStatus`:
AVAILABLE/LOCKED/USED/EXPIRED/CANCELLED) + `BonusCampaign` (`BonusType`:
FREE_BET/DEPOSIT_MATCH/CASHBACK). These are **campaign-promo scaffolding** with no
wagering/clearance model, no ledger linkage, and no code that writes them. This
ADR introduces a **new `BonusGrant`** entity purpose-built for the wagering
lifecycle rather than overloading `UserBonus`. **Resolved (D7):** build the
purpose-built `BonusGrant`; leave the `UserBonus`/`BonusCampaign` scaffold
**untouched**. Its ultimate fate (retire vs repurpose for future campaign promos)
is logged as a **separate post-launch cleanup decision**, not part of this track.

---

## 2. Domain model overview

```
                 registration                    KYC VERIFY
   (no money)  ───────────────▶  BonusGrant  ───────────────▶  credited bonus balance
                                  PENDING          (Phase-A       (segregated, bet-only)
                                                    credit)
                                     │
        settled bonus-funded bets    │  progress toward multiplier × grant
        (min-odds floor)             ▼
                              ACTIVE → WAGERING ──── progress ≥ requirement ───▶ CLEARED
                                     │                                          (bonus → cash)
                       expiry window │  elapsed, requirement unmet
                                     ▼
                            EXPIRED / FORFEITED  (balanced reversal → OPERATOR_PROMO)
```

Two orthogonal concerns, deliberately separated:

1. **Money** lives in the ledger + wallet buckets (§3). Every state effect is a
   balanced posting; the grant row **never** holds authoritative balance.
2. **Policy/lifecycle** lives in `BonusGrant` (§4–5): status, snapshotted policy,
   accrued progress. The grant orchestrates *when* postings happen; the ledger
   remains the single source of truth for *how much*.

---

## 3. Segregated balance model (the crux)

### 3.1 Representation — CHOSEN

Two additive changes, both structural (not convention):

1. **`Wallet.bonusAmount Decimal(18,2) @default(0)`** — a second sub-balance
   alongside `availableAmount` (cash). Cash = `availableAmount`; bonus =
   `bonusAmount`; total exposure the player *sees* = cash + bonus, but they are
   **never summed for withdrawal**.
2. **`LedgerEntry.balanceKind BalanceKind`** (`CASH | BONUS`, default `CASH`) —
   every **player-side** entry is tagged with which bucket it moves. Operator-side
   entries (accountId set) are unaffected. `mutateWalletBalance` routes its signed
   delta to `availableAmount` when `CASH`, to `bonusAmount` when `BONUS`, applying
   the same row-lock + non-negative guard **per bucket**.

The bucket an entry moves is thus a **property of the row**, enforced by the
posting primitive — not a runtime "is this bonus money?" branch in each caller.

### 3.2 How Σ=0 (ledger conservation) stays intact

`balanceKind` is **orthogonal** to conservation. Conservation is per
`transactionGroupId`: the signed `amount`s of a group sum to zero regardless of
each row's kind. Examples (all Σ=0):

| Event | Entry A | Entry B | Σ |
|---|---|---|---|
| Activate (grant) | player **+bonus** (BONUS) | OPERATOR_PROMO −bonus | 0 |
| Bonus stake | player **−stake** (BONUS) | OPERATOR_PNL +stake | 0 |
| Bonus win | player **+win** (BONUS) | OPERATOR_PNL −win | 0 |
| Clear (bonus→cash) | player **−X** (BONUS) | player **+X** (CASH) | 0 |
| Expire/forfeit | player **−rem** (BONUS) | OPERATOR_PROMO +rem | 0 |

The existing write-time Σ=0 guard in `postLedgerGroup` already rejects any
unbalanced group before a row is written, so segregation adds **no new conservation
risk**. Reconciliation invariants (checkable by the Phase-D job):

```
availableAmount == Σ(player entries WHERE balanceKind = CASH)
bonusAmount     == Σ(player entries WHERE balanceKind = BONUS)
```

### 3.3 How "withdrawal = cash only, placement may draw bonus" is enforced structurally

- **Withdrawal** posts **CASH-kind** debits and reads **`availableAmount`** only.
  `bonusAmount` is a different column that no withdrawal code path references — a
  bonus balance is *unreachable* from withdrawal, not merely "checked against."
  This reinforces (does not replace) the existing `VERIFIED` gate.
- **Placement** is the *only* flow permitted to post **BONUS-kind** debits, via
  the draw-order rule in §5.4. Because bonus movements are confined to placement
  (debit) and the lifecycle transitions (credit/convert/reverse), no other flow
  can accidentally monetise bonus.

### 3.4 Alternatives considered

- **(B) Separate bonus sub-wallet row** (a second `Wallet`-like row per user).
  Rejected: breaks `Wallet.userId @unique`, doubles lock targets in placement,
  more churn for the same guarantee a tagged column gives.
- **(C) Derive bonus purely from `BonusGrant` rows, no wallet column.** Rejected:
  balance read and placement draw-order both need the live bonus figure on the hot
  path → a per-request aggregate join. Violates CLAUDE.md §1 "no N+1 / hot-path
  aggregates." The `bonusAmount` column is the same ledger-synced-cache pattern
  already used for `availableAmount`.
- **(D) Store bonus balance on `BonusGrant.remaining`.** Rejected: that reintroduces
  a derived-total column that can drift from the ledger (CLAUDE.md §6.7). The grant
  tracks *lifecycle + progress*, never authoritative money.

---

## 4. `BonusGrant` entity + lifecycle

### 4.1 Entity (see §7 for the TS/Prisma draft)

`BonusGrant` holds: owner (`userId`), the granted `amount`, `status`, the
**snapshotted policy** (`wageringMultiplier`, `minOdds`, `expiryDays` copied from
config **at creation** so a later config change never mutates a live grant), the
derived `wageringRequired` (= `amount × wageringMultiplier`), accrued
`wageringProgress`, and lifecycle timestamps (`activatedAt`, `clearedAt`,
`expiresAt`, `forfeitedAt`). **No `remaining`/balance column** — money is in the
ledger.

### 4.2 States & transitions — trigger / guard / ledger effect

| From → To | Trigger | Guard | Ledger / balance effect |
|---|---|---|---|
| — → **PENDING** | Registration (decoupled event, §6.1) | No existing non-terminal grant for user (idempotent, one-per-user) | **None** (informational only) |
| PENDING → **ACTIVE** | The **`VERIFIED` status transition** (provider-agnostic — admin-manual `setKycVerification` today, a future `KycProvider` callback later; see §6.3) | grant is PENDING | **Phase-A credit**: `creditBonus` → player **+amount** (BONUS) / `OPERATOR_PROMO` −amount, Σ=0, idempotent on `bonusgrant:activate:{grantId}`. `bonusAmount += amount`. **Starts the expiry clock: `expiresAt = activatedAt + expiryDays`** (D5 — CLOSED: clock runs from ACTIVATION, not registration) |
| ACTIVE → **WAGERING** | First qualifying settled bonus-funded bet (§5.1) | `wageringProgress` moves > 0 | **None** (progress only). D6 — CLOSED: ACTIVE and WAGERING are kept **distinct** (ACTIVE = credited, 0 progress; WAGERING = progress > 0, requirement unmet) |
| WAGERING → **CLEARED** | `wageringProgress ≥ wageringRequired` (checked at settlement) | not already terminal ~~; `now < expiresAt`~~ *(guard **superseded** 2026-07-04, B-impl-7 — clearing is time-agnostic; contention with the sweep is resolved by whichever CAS lands first)* | **Balanced conversion** (§5.3): player **−B** (BONUS) / player **+B** (CASH), Σ=0, where `B = current bonusAmount` (grant + un-cleared bonus winnings). `clearedAt = now` |
| ACTIVE/WAGERING → **EXPIRED** | Expiry job: `now ≥ expiresAt` and requirement unmet | status ∈ {ACTIVE, WAGERING} | **Balanced reversal** (§5.6): player **−rem** (BONUS) / `OPERATOR_PROMO` +rem, Σ=0. `bonusAmount → 0`, `expiredAt = now` **(B-impl-7)** |
| ACTIVE/WAGERING → **FORFEITED** | Policy violation / manual admin / self-exclusion | status ∈ {ACTIVE, WAGERING} | **Same reversal** as EXPIRED; `forfeitedAt = now`, reason in metadata |

**Terminal states:** CLEARED, EXPIRED, FORFEITED. Because the expiry clock starts
at **activation** (D5), a **PENDING grant has no bonus-expiry clock** and does not
auto-expire in v1 (no money has moved, so there is nothing to reverse). A user who
never verifies simply never activates; any housekeeping sweep of stale PENDING
grants is out of scope here and would carry **no** ledger effect if added later.

### 4.3 Idempotency & concurrency

- Every ledger-effecting transition carries a **deterministic idempotency key**
  (`bonusgrant:{transition}:{grantId}`) so a retried transition never double-posts.
- Status transitions guard on the *current* status inside the posting transaction
  (compare-and-set), so two concurrent triggers (e.g. settlement + expiry job)
  cannot both fire — the loser sees a non-matching status and no-ops.

---

## 5. Wagering, placement, clearing, expiry

### 5.1 Wagering-progress model — what counts

Progress accrues **only** from:

1. **Settled** bets (status resolved to WON/LOST) — never pending/open bets, so
   progress can't be inflated then reversed. **D3 — CLOSED:** a **VOID** bet does
   **not** count toward wagering — its stake **returns to the bonus bucket**
   (`player +stake` BONUS / `OPERATOR_PNL` −stake, Σ=0) with **zero progress
   accrued**. This deliberately closes the place → void → repeat clearing hole (a
   voided bonus bet must not advance the requirement). **Cash-out is disabled for
   launch → N/A** (no partial-settle path to account for).
2. The **bonus-funded** stake — because mixing is disallowed (§5.4, D2), a bet is
   *entirely* bonus-funded or *entirely* cash-funded; a cash-funded bet accrues
   **zero**. For a bonus-funded bet the counted amount is its whole stake.
3. Bets meeting the **min-odds floor** (`odds ≥ minOdds`, snapshotted on the
   grant). **D4 — CLOSED:** the floor is applied on the **whole-slip accumulator
   odds** (`BetSlip.totalOdds ≥ minOdds`), not per leg — a single SINGLE's odds are
   its own; a MULTI is judged on its combined odds.
   **⇒ Amended 2026-07-04 (B-impl-5):** a below-floor **bonus-funded** bet is
   **REFUSED at placement** with a typed error (owner decision — see the header
   amendment), *not* accepted-and-accrued-zero as originally written. Anti-abuse
   (no near-1.0 hedging) is thus enforced up front. Because every placed bonus bet
   already clears the floor, at settlement the counted amount is **always** the whole
   bonus-funded stake; there is no live "contribute zero" case.

At settlement, for a qualifying bet: `wageringProgress += stake` (the bonus-funded
stake). When `wageringProgress ≥ wageringRequired`, the grant clears (§5.3) in the
**same** settlement transaction.

Contribution is **auditable**. **D8 — CLOSED:** each accrual is recorded in a
dedicated **`BonusWageringContribution`** table (not just ledger metadata), linking
bet → grant → amount counted, so progress is fully reconstructable and never a bare
counter.

### 5.2 Placement draw order — CLOSED: **bonus-first**

When a player with a bonus balance places a bet, draw the stake from
**`bonusAmount` first, then `availableAmount`** for any remainder. Rationale:

- **Player benefit** — spends restricted funds first, freeing cash for withdrawal.
- **Progress** — only bonus-funded stakes count toward wagering, so bonus-first is
  the only order that lets a player actually clear the bonus.
- **Liability** — the operator's bonus liability clears or expires **faster**,
  capping exposure.
- **Industry norm** — matches standard bonus mechanics players expect.

### 5.3 Bonus-funded winnings & the CLEARED conversion

- A **bonus-funded** bet's winnings are booked into the **BONUS** bucket (player
  **+win** BONUS / `OPERATOR_PNL` −win), so winnings inherit the non-withdrawable
  restriction and still require clearance. The bonus bucket can therefore exceed
  the original grant.
- **CLEARED** converts the **entire** current bonus bucket (grant remainder +
  bonus-derived winnings) to cash as a **player-internal balanced pair**:
  `player −B (BONUS) / player +B (CASH)`, one `transactionGroupId`, Σ=0. Both rows
  are player-side (walletId set) — the XOR constraint permits multiple player rows
  in a group; conservation holds because the two legs negate. **D9 — CLOSED:** the
  `OPERATOR_PROMO` expense recognised at grant time is **left in place** (2-leg
  convert, conservative expense timing); reporting distinguishes cleared vs
  outstanding by grant status, not by re-posting. (The rejected alternative was a
  3-leg group realising the expense into `OPERATOR_PNL` at clear time.)

> **Implementation note — 2026-07-04 (B-impl-6):** two boundary behaviours that fall
> out of "winnings-to-BONUS **until cleared**" + "check at accrual", now implemented
> and tested:
> 1. **Winnings routing is status-aware.** A bonus-funded win credits **BONUS** while
>    the grant is live (ACTIVE/WAGERING); a **late in-flight** bet that settles *after*
>    another bet already CLEARED the grant credits **CASH** — the bonus phase is over,
>    so its winnings must not be stranded in a dead bonus bucket that no longer clears.
>    That late bet **still records a `BonusWageringContribution`** (D8 audit intent —
>    it did risk bonus and settle) and increments `wageringProgress`; only the CLEARED
>    **conversion** is guarded (a compare-and-set WAGERING→CLEARED, so it fires exactly
>    once — a straggler matches zero rows and converts nothing).
> 2. **Empty-bucket clear.** If the requirement is crossed by an all-in **loss** (the
>    player wagered the whole bonus away), the grant still transitions to **CLEARED**
>    but there is nothing to convert — the vacuous zero-value posting is skipped.

### 5.4 Mixed cash+bonus stake — CLOSED (D2): DISALLOW mixing in v1

**D2 — CLOSED:** a single bet is **entirely bonus-funded OR entirely cash-funded** —
never split. Combined with bonus-first (§5.2), the rule is:

- While `bonusAmount > 0`, a placed bet **draws from bonus**, and the bet's whole
  stake must fit within `bonusAmount` (a stake exceeding the bonus balance is
  **refused** with a clear "stake exceeds bonus balance" error — the player either
  lowers the stake or first exhausts the bonus with smaller bets).
- Once `bonusAmount == 0`, bets are **cash-only** and draw `availableAmount` exactly
  as today.

Effect: the stake debit stays a **single-bucket** balanced pair — bonus bet =
`player −stake (BONUS) / OPERATOR_PNL +stake`; cash bet = the existing
`player −stake (CASH) / OPERATOR_PNL +stake`. **No 3-leg split, no pro-rata
winnings** — a bonus bet's winnings go **wholly** to the BONUS bucket (§5.3), a cash
bet's wholly to CASH. This keeps wagering attribution and winnings booking
unambiguous for launch. Pro-rata splitting is explicitly a **post-v1** revisit, not
in this track.

> Rejected for v1: allow-split with pro-rata winnings — more correct/flexible but
> materially more complex (fractional funding, pro-rata winnings, partial-void
> attribution). Deferred.

### 5.5 Withdrawal interaction (cash-only)

No change to withdrawal logic is *required* by this design — it already debits
`availableAmount` and gates on `VERIFIED`. Because bonus lives in `bonusAmount`,
withdrawal **structurally** cannot touch bonus or un-cleared bonus winnings. The
only Phase-B-impl touch is defensive: ensure the withdrawable figure surfaced to
the client is `availableAmount` (cash), never cash + bonus.

### 5.6 Expiry → EXPIRED/FORFEITED (liability cap)

A BullMQ scheduled job (mirroring the existing settlement/reconciliation job
pattern, idempotent, dead-letter on failure) scans grants in {ACTIVE, WAGERING}
with `now ≥ expiresAt` and requirement unmet, and transitions each to **EXPIRED**
with the §4.2 balanced reversal (remaining bonus bucket → `OPERATOR_PROMO`),
zeroing `bonusAmount` and capping liability. **FORFEITED** is the same posting via
a different trigger (manual/policy/self-exclusion), recorded distinctly for audit.
Bonus-derived winnings sitting in the bucket are reversed too (they were never
cleared). **D10 — CLOSED:** an unmet grant forfeits the **whole remaining bonus
bucket** (no pro-rating) — the reversal zeroes `bonusAmount`, which is the simplest
rule and caps liability cleanly. Partially-wagered progress does **not** entitle a
partial cash-out; the bet-only bonus was simply not cleared in time.

---

## 6. Integration boundaries (design intent, not implemented)

### 6.1 Grant creation decoupled from `register()` — CLOSED (D1)

**D1 — CLOSED:** the PENDING grant is created **at registration but DECOUPLED from
the `register()` auth transaction** — a post-register hook / domain event, **never
inside `register()`**. Concretely: emit a `USER_REGISTERED` BullMQ event from the
registration flow (the platform is already queue-first, CLAUDE.md §2.3); a **bonus
worker** consumes it and creates the PENDING grant **idempotently** (unique on
`userId` + `campaignKey`). Benefits: `register()` is untouched, and a grant-creation
failure **cannot** roll back or slow the auth path — it retries independently via the
queue's DLQ. (Synchronous creation inside the register transaction was rejected —
it couples a promo to the auth money-adjacent path.)

### 6.2 Activation hook — CLOSED (D11)

**D11 — CLOSED:** activation is **event-driven, not in-band**. The `VERIFIED`
transition emits a domain event (`KYC_VERIFIED`, carrying `userId`); the **bonus
worker** consumes it and activates the grant, idempotent on
`bonusgrant:activate:{grantId}`. This respects the bounded-context boundary
(CLAUDE.md §2.2) — the Compliance/Identity context that owns verification does not
reach into the Promotions/PAM context to move money; it just announces the fact.
(In-band activation inside `setKycVerification`'s transaction was rejected for
coupling KYC to the bonus/ledger path.)

### 6.3 KYC-provider seam (context — NOT scope)

Activation is triggered by the **`VERIFIED` status transition**, not by any specific
verification mechanism. This is deliberate: today `verificationStatus` is set by an
**admin-manual** review (`admin.service.setKycVerification`, issue #55); tomorrow it
can be set by an **automated `KycProvider`** callback — and the bonus activation hook
**does not care which**. The seam mirrors the existing swappable `SmsProvider`
pattern (`BulkTechSmsProvider` in prod, `FakeKycProvider`/`FakeSmsProvider` in
tests/CI):

```
interface KycProvider {                      // future, mirrors SmsProvider
  submit(params): Promise<KycSubmissionRef>  // kick off a verification
  handleCallback(payload): Promise<KycResult>// provider → VERIFIED/REJECTED
}
// SmileIdentityProvider (prod)  |  FakeKycProvider (tests/CI, credentialless)
```

Whichever path flips `verificationStatus` to `VERIFIED`, it emits the same
`KYC_VERIFIED` event → the **same** activation code runs, **unchanged**. Automated
KYC is therefore a **separate future track** with its own external dependencies
(Smile Identity account, BCLB/DPA compliance sign-off, per-check cost) and is **out
of scope** for the bonus work. **Manual KYC (#55) carries launch.** Recorded here as
context so Phase B-impl builds the activation trigger against the *status transition*
/ event, never against the admin endpoint specifically.

---

## 7. DRAFT TypeScript types (for review — NOT applied)

> Location when implemented: `packages/shared/src/types/bonus.ts` (types) and the
> Prisma schema (models/enums). Shown here as a reviewable draft only.

```typescript
// ── Enums (Prisma-backed) ────────────────────────────────────────────────────

/** Which segregated wallet bucket a player-side ledger entry moves. */
export enum BalanceKind {
  CASH = "CASH",   // withdrawable; the existing Wallet.availableAmount
  BONUS = "BONUS", // bet-only, non-withdrawable; the new Wallet.bonusAmount
}

/** BonusGrant lifecycle. Terminal: CLEARED | EXPIRED | FORFEITED. */
export enum BonusStatus {
  PENDING = "PENDING",     // created at registration; no money moved
  ACTIVE = "ACTIVE",       // KYC-verified & credited; 0 progress
  WAGERING = "WAGERING",   // progress > 0, requirement unmet
  CLEARED = "CLEARED",     // requirement met; bonus converted to cash
  EXPIRED = "EXPIRED",     // window elapsed, requirement unmet; bonus reversed
  FORFEITED = "FORFEITED", // policy/manual reversal; bonus reversed
}

// ── Grant ────────────────────────────────────────────────────────────────────

export interface BonusGrant {
  id: string;
  userId: string;
  campaignKey: string;          // e.g. "REGISTRATION_2026" (policy source)
  status: BonusStatus;
  amount: string;               // granted bonus, Decimal-as-string (18,2)

  // Policy SNAPSHOT (copied from config at creation; immutable per grant)
  wageringMultiplier: string;   // e.g. "5"
  minOdds: string;              // e.g. "1.50"
  expiryDays: number;           // e.g. 30

  wageringRequired: string;     // = amount × wageringMultiplier (Decimal string)
  wageringProgress: string;     // accrued bonus-funded settled stake (Decimal string)

  createdAt: string;            // PENDING at registration
  activatedAt: string | null;   // ACTIVE (credited)
  clearedAt: string | null;
  expiresAt: string | null;     // = activatedAt + expiryDays (D5: clock from ACTIVATION)
  forfeitedAt: string | null;
}

// ── Wagering progress (read model / accrual) ─────────────────────────────────

export interface WageringProgress {
  grantId: string;
  required: string;             // Decimal string
  accrued: string;              // Decimal string, monotonic non-decreasing
  remaining: string;            // max(required − accrued, 0)
  fraction: number;             // accrued / required, clamped [0,1] (display only)
  isMet: boolean;               // accrued ≥ required
}

/** One auditable accrual: a settled bonus-funded qualifying bet's contribution. */
export interface WageringContribution {
  grantId: string;
  betSlipId: string;
  bonusFundedStake: string;     // = the bet's whole stake (D2: no mixing) (Decimal string)
  counted: string;              // = bonusFundedStake (below-floor bets refused at placement, B-impl-5); 0-branch dead
  oddsBasis: string;            // BetSlip.totalOdds compared against minOdds (D4: accumulator basis)
  settledAt: string;
}
```

---

## 8. Prisma schema / migration PLAN (NOT applied)

Additive, expand/contract, zero-downtime. **Nothing here is migrated in this ADR.**

**Enum**
- `CREATE TYPE "BalanceKind" AS ENUM ('CASH','BONUS');`
- `CREATE TYPE "BonusStatus" AS ENUM ('PENDING','ACTIVE','WAGERING','CLEARED','EXPIRED','FORFEITED');`

**`Wallet`**
- `+ bonusAmount Decimal @default(0) @db.Decimal(18,2)` — additive, defaulted;
  existing wallets read `0`, existing flows (cash) unaffected.

**`LedgerEntry`**
- `+ balanceKind BalanceKind @default(CASH)` — additive, defaulted. **Backfill:**
  every existing row is cash → default covers it; no data migration needed.
- `+ bonusGrantId String?` (nullable FK) — links bonus-effecting entries to their
  grant for audit/reconciliation.
- New index: `@@index([bonusGrantId])`.

**`BetSlip`**
- `+ bonusGrantId String?` (nullable FK) — the grant a bonus-funded bet draws from
  (null for cash bets).
- `+ bonusFundedStake Decimal @default(0) @db.Decimal(18,2)` — for a bonus bet this
  equals the whole stake (D2: no mixing); cash-only bets keep `0`. Kept as an
  explicit column so wagering accrual and winnings-bucket routing read one field.

**`BonusGrant`** (new model)
```
id, userId (FK, idx), campaignKey, status BonusStatus @default(PENDING),
amount, wageringMultiplier, minOdds, expiryDays,
wageringRequired, wageringProgress @default(0),
createdAt, activatedAt?, clearedAt?, expiresAt?, forfeitedAt?, metadata Json?
@@unique([userId, campaignKey])   // one registration grant per user (idempotent)
@@index([status, expiresAt])      // expiry-sweep job
```

**`BonusWageringContribution`** (new model — D8 CLOSED = dedicated table)
```
id, bonusGrantId (FK, idx), betSlipId (FK), bonusFundedStake, counted, oddsBasis,
settledAt, createdAt
@@unique([bonusGrantId, betSlipId])   // idempotent accrual per bet
```

**Migration ordering / safety**
- Single expand migration (all additive columns + new tables + `CREATE TYPE`).
  Unlike ADR-0005's enum *value* addition, these are brand-new enum **types**
  created whole, so the enum-then-use split is **not** needed here.
- No change to `mutateWalletBalance`/placement/withdrawal in this migration —
  those are Phase-B-impl code changes, separately reviewed.
- Legacy `UserBonus`/`BonusCampaign`: **untouched** (D7 — CLOSED); their fate is a
  separate post-launch cleanup decision.

---

## 9. Decisions — ALL CLOSED

Every decision below is **resolved**; Phase B-impl proceeds against these with no
remaining ambiguity.

| # | Decision | **CLOSED as** |
|---|---|---|
| **D1** | Grant creation coupling | **Decoupled** — PENDING grant created via `USER_REGISTERED` event + bonus worker, **not** inside `register()` (§6.1). |
| **D2** | Mixed cash+bonus stake | **Disallow mixing (v1)** — a bet is fully bonus OR fully cash (bonus-first: bonus until exhausted, then cash-only). No pro-rata splitting (§5.4). |
| **D3** | Void / cash-out toward wagering | **Void does NOT count** — stake returns to the bonus bucket, zero progress (closes place/void/repeat hole). **Cash-out disabled for launch → N/A** (§5.1). |
| **D4** | Multi min-odds basis | **Whole-slip accumulator odds** (`BetSlip.totalOdds ≥ minOdds`), not per leg (§5.1). *Amended 2026-07-04 (B-impl-5): a below-floor bonus-funded bet is **refused at placement** (typed error), not accepted-and-accrued-zero — so `counted` always equals the whole stake.* |
| **D5** | Expiry clock start | **From ACTIVATION** (KYC verify) — 30-day window runs from ACTIVE; PENDING has no bonus-expiry clock (§4.2). |
| **D6** | ACTIVE vs WAGERING | **Kept distinct** — ACTIVE = credited/0 progress; WAGERING = progress > 0, unmet (§4.2). |
| **D7** | Legacy `UserBonus`/`BonusCampaign` | **Build purpose-built `BonusGrant`; leave scaffold untouched.** Its fate = a separate post-launch cleanup decision (§1.2). |
| **D8** | Wagering accrual audit | **Dedicated `BonusWageringContribution` table** (not just ledger metadata) (§5.1, §8). |
| **D9** | Promo expense timing on CLEAR | **Leave expense at grant** — 2-leg bonus→cash convert; conservative timing (§5.3). |
| **D10** | Forfeit of partially-wagered grant | **Reverse the whole remaining bonus bucket** — no pro-rating; caps liability (§5.6). |
| **D11** | Activation hook | **Event-driven** (`KYC_VERIFIED` → bonus worker), not in-band in the KYC tx; provider-agnostic (§6.2–6.3). |
| **Defaults** | multiplier / min-odds / expiry | **SIGNED OFF as starting values** — `5×` / `1.50` / `30 days`, **snapshotted per-grant** so they are tunable later **without mutating live grants** (§4.1). |

---

## 10. Consequences

**Enables** — a correct, config-driven bonus wagering lifecycle with segregated,
structurally-enforced cash-vs-bonus balances; every money effect a balanced Σ=0
posting through the existing primitives; withdrawal cash-only by construction;
bounded operator liability via expiry.

**Constrains / defers** — Phase-B-impl (owner-only money path) must: extend
`mutateWalletBalance` to route deltas by `balanceKind`; implement bonus-first
draw + winnings booking in placement; add the settlement accrual + CLEAR
conversion; add the expiry sweep job; surface cash-only withdrawable balance. Each
lands behind its own reviewed PR (the ordered sequence is §12). The reconciliation
job (Phase D) gains the two per-bucket invariants in §3.2. **All decisions are now
closed and the defaults signed off (§9), so Phase B-impl is cleared to begin.**

## 11. Alternatives considered (summary)

Covered inline: balance representation §3.4 (sub-wallet row / pure-derivation /
grant-balance column — all rejected for lock-cost, hot-path, or drift reasons);
draw order §5.2 (cash-first rejected — can never clear); expense timing §5.3/D9;
grant coupling §6.1 (synchronous rejected — couples promo to auth path); mixed
stake §5.4 (allow-split/pro-rata deferred post-v1); in-band activation §6.2
(rejected — couples KYC to the ledger path).

---

## 12. Phase B-impl PR plan (ordered, owner-only money path)

An ordered sequence of **small, independently reviewable** PRs — each additive,
each with a **real-DB integration test** for its transition, each keeping the full
suite green + coverage held (the Phase-A discipline). No PR spans more than one
transition; money-path PRs are owner-only. Later PRs depend on earlier ones as
noted; the schema PR (B-impl-1) unblocks everything.

| PR | Scope | Real-DB test proves | Depends on |
|---|---|---|---|
| **B-impl-1 — Schema (additive)** | `BalanceKind` + `BonusStatus` enums; `Wallet.bonusAmount`; `LedgerEntry.balanceKind` (default CASH) + `bonusGrantId`; `BetSlip.bonusGrantId` + `bonusFundedStake`; `BonusGrant` + `BonusWageringContribution` models. **No behaviour change** — columns defaulted/backfilled; existing flows stay CASH. | Migration applies cleanly; existing suite green; every pre-existing entry reads `balanceKind = CASH`; `bonusAmount` defaults 0. | — |
| **B-impl-2 — PENDING grant on register hook** | `USER_REGISTERED` event + bonus worker creating the PENDING grant, idempotent on `(userId, campaignKey)`; policy snapshot (5×/1.50/30d) written onto the grant. `register()` **untouched**. | Registering emits the event; worker creates exactly one PENDING grant; re-delivery creates none extra; **no ledger entry, no `register()` diff**. | B-impl-1 |
| **B-impl-3 — Activation credit on VERIFIED** | `KYC_VERIFIED` event on the `VERIFIED` transition (provider-agnostic, §6.3) → worker activates: PENDING→ACTIVE via Phase-A `creditBonus`, sets `activatedAt` + `expiresAt = activatedAt + expiryDays`. Idempotent on `bonusgrant:activate:{grantId}`. | Verify → balanced pair Σ=0 (player +bonus BONUS / OPERATOR_PROMO −bonus), `bonusAmount += grant`, status ACTIVE, `expiresAt` set; re-fire credits once; non-PENDING grant no-ops. | B-impl-1,2; ADR-0005 |
| **B-impl-4 — `balanceKind` routing + bonus-first placement draw** | Extend `mutateWalletBalance` to route the signed delta to `availableAmount` (CASH) or `bonusAmount` (BONUS) with per-bucket lock + non-negative guard. Placement: bonus-first, **no mixing** (D2) — stake > `bonusAmount` while bonus>0 is refused; else single-bucket debit. | Bonus bet debits BONUS bucket only (pair Σ=0), cash untouched; cash bet unchanged; over-bonus stake refused; withdrawal still cash-only (unchanged). | B-impl-1,3 |
| **B-impl-5 — Wagering accrual + min-odds** | Min-odds gated at **placement** (below-floor bonus bets refused, typed error — amended D4); at settlement accrue `wageringProgress += stake` for settled bonus-funded bets; write a `BonusWageringContribution`; ACTIVE→WAGERING on first accrual; **VOID returns stake to bonus bucket, zero progress** (D3). | Qualifying settle accrues once (idempotent per bet); below-floor **refused at placement**; void refunds to BONUS with no progress; status → WAGERING; a WAGERING grant still funds bonus bets. | B-impl-1,4 |
| **B-impl-6 — CLEARED conversion** | When `wageringProgress ≥ wageringRequired` at settlement, convert the whole bonus bucket bonus→cash as a player-internal 2-leg group (−BONUS / +CASH, Σ=0), set `clearedAt`, status CLEARED. Bonus-funded winnings already booked to BONUS bucket (part of B-impl-4/5 winnings path). | Reaching the requirement converts entire `bonusAmount` to `availableAmount` (Σ=0), status CLEARED; now withdrawable; idempotent (no double-convert). | B-impl-1,5 |
| **B-impl-7 — Expiry sweep → EXPIRED/FORFEITED** | BullMQ scheduled job: {ACTIVE,WAGERING} past `expiresAt` & unmet → EXPIRED with balanced reversal of the whole remaining bonus bucket → OPERATOR_PROMO (D10), zeroing `bonusAmount`. Manual/policy path → FORFEITED (same posting, distinct trigger + audit). | Past-expiry unmet grant reverses remaining bonus (Σ=0), `bonusAmount → 0`, status EXPIRED; met/cleared grants untouched; job idempotent + DLQ. | B-impl-1,3 |

**Cross-cutting (fold into the PR that first needs it, not a separate PR):**
surface the withdrawable figure as cash-only (`availableAmount`, never cash+bonus)
in the balance/response shape (B-impl-4); add the two per-bucket reconciliation
invariants (§3.2) to the Phase-D job (B-impl-6 or a dedicated follow-up).

**Out of this track:** automated KYC (`KycProvider`/SmileIdentity — §6.3), pro-rata
mixed stakes (§5.4), and the legacy `UserBonus` cleanup (D7) — each its own future
decision/track.
