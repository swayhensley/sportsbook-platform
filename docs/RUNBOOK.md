# Sportsbook Platform — Cohort Launch Runbook

**Status:** DRAFT — values marked `[EDIT]` are defaults chosen by Claude; Bug must confirm or change them before the cohort starts.
**Owner:** Bug (Jefferson Gakuya). **Responders:** Bug, Alex, Sway.
**Scope:** the closed/semi-public real-money cohort trial, from Daraja production credentials arriving until the decision to open public registration.

---

## 1. Cohort parameters

| Parameter | Value | Notes |
|---|---|---|
| Cohort size | `[EDIT: recommend 25–50]` | Small enough that every user's activity is individually reviewable. |
| Registration | Invite link, semi-public | No public marketing. Link is revocable. |
| Per-user deposit cap | `[EDIT: recommend KES 5,000/day]` | Enforce via Daraja STK config and/or app-side check. |
| Per-user withdrawal cap | `[EDIT: recommend KES 10,000/day]` | Daraja B2C supports transaction caps — set them at the Safaricom side too, not just app-side. |
| Platform-wide daily B2C ceiling | `[EDIT: recommend KES 100,000/day]` | The number that bounds a worst-case exploit in one day. Set on the B2C shortcode if Safaricom allows. |
| Max stake per bet | Existing app limit | Confirm the configured value before launch. |
| Cohort duration target | `[EDIT: recommend 2–4 weeks]` | Exit criteria in §8. |

**Principle:** every cap above bounds the blast radius of a bug we haven't met. Caps are loosened deliberately, never by default.

---

## 2. Pre-flight checklist (before flipping to production Daraja)

Do these in order. Do not skip. Each item is checkable in minutes.

- [ ] **Kill switches merged and tested** (`feat/payment-kill-switches`): flip both flags off and on via the admin route on staging; confirm 503s with typed codes, confirm a sandbox callback still processes while intake is paused.
- [ ] **Reconciliation job live** (#111): confirm at least 3 consecutive green nightly runs on staging; confirm the alert SMS actually arrives on `RECONCILIATION_ALERT_PHONE` (send a forced test — seed a discrepancy on a staging copy, never production).
- [ ] **Alert phone numbers configured** for all three responders (see §6 contact tree) — reconciliation SMS goes to `[EDIT: primary number]`.
- [ ] **Admin accounts** exist for Bug and Alex; Alex has performed at least one KYC verify on staging end-to-end. Confirm admin actions appear in the audit log.
- [ ] **Branch ruleset** — `[EDIT: enabled / still manual]`. If still manual: acknowledge in writing here that unreviewed merges to main remain possible during the cohort, and the standing rule is **no merges to main during the cohort without Bug's explicit review**.
- [ ] **Production environment config**: Daraja production keys in the production secret store only (never in chat, never in the repo — standing rule); callback URLs registered with Safaricom point at production; `NODE_ENV=production`; sandbox keys removed from the production environment.
- [ ] **Webhook signature validation** confirmed active against production Daraja callbacks (the forged-callback attack credits wallets — this is the guard).
- [ ] **Database backup** schedule confirmed (DigitalOcean managed PG: verify point-in-time recovery is on and the retention window covers the whole cohort).
- [ ] **Guard suites green on main** at the launch SHA; record the SHA here: `______`.
- [ ] **Smoke test with real money, before any user**: Bug deposits a small real amount (e.g. KES 100) via production STK, places a bet, withdraws via production B2C, and confirms the reconciliation run after is green. **This is the true launch gate.** No cohort user touches the system until this loop closes cleanly.

### 2a. Mobile app addendum (only if the cohort gets the APK — ADR-0008)

The native app (`apps/mobile`, Expo) is a **cohort surface**, not a separate launch: it hits the same production API and the same money paths. It is gated on the web §2 checklist above **plus** these, and **no cohort user receives the APK download link until they pass**:

- [ ] **OTA wired** — `expo-updates` is configured and pointed at the release channel for this APK's `runtimeVersion`; a test `eas update` reaches the installed build. (A sideloaded APK has no store update channel — OTA is the only patch path.)
- [ ] **Money-path contract tests green** on the launch SHA (deposit / stake / settlement / withdrawal / bonus / kill-switch). The app cannot ship against a red money contract.
- [ ] **Kill-switch states verified on-device** — pause deposits/withdrawals via the admin route and confirm the app renders the typed `DEPOSITS_PAUSED` / `WITHDRAWALS_PAUSED` states (not a hung spinner or generic error).
- [ ] **APK smoke test with real money, on a physical device, before any user**: install the signed `preview`-profile APK, deposit a small real amount (e.g. KES 100) via production STK, place a bet, withdraw via production B2C, and confirm the subsequent reconciliation run is green. **This is the app's true launch gate**, mirroring §2's web gate. No cohort user gets the APK link until this loop closes cleanly on-device.

---

## 3. Launch-day flip sequence

1. Confirm §2 is fully checked.
2. Deploy the launch SHA to production. Confirm health checks.
3. Kill switches: **deposits ON, withdrawals OFF** (deliberate — first hours run deposit-and-bet only).
4. Bug runs the real-money smoke test (§2 last item) — withdrawals get flipped ON temporarily for Bug's own smoke withdrawal, then OFF again.
5. Trigger a manual reconciliation run (`POST /admin/reconciliation/ledger/run`). Must be `ok:true` with the smoke-test entries in it.
6. Send the invite link to the first tranche (`[EDIT: recommend 10 users first, rest after 48h clean]`).
7. After first deposits and bets from real users: manual reconciliation run again. Green → flip **withdrawals ON**.
8. Announce in the responder group: launch live, launch SHA, who is on watch tonight.

---

## 4. Daily ritual (target: 10 minutes; designed for the time budget Bug actually has)

Every day, one responder (rotation in §6) does the following and posts a one-line "daily green" (or the exception) in the responder group:

1. **Reconciliation:** last nightly run `ok:true`? (`GET /admin/reconciliation/ledger/runs` — top entry.) Also glance at `ungroupedLegCount` — it must never grow.
2. **Main CI:** green at current SHA? (Only matters if anything merged — during the cohort, merges should be rare and reviewed.)
3. **DLQ depth:** platform + payment queues — dead letters should be zero. Any DLQ entry gets read the same day.
4. **Error logs:** scan last 24h for error-level entries (5 minutes, not an audit — you're looking for repetition and anything touching wallet/withdrawal/callback paths).
5. **Pending KYC queue:** any registrant awaiting verification? Verify or assign (SLA in §5).
6. **Pending withdrawals:** anything stuck `PENDING` beyond `[EDIT: 30 min]`? Investigate before users report it.

Weekly (Bug, ~30 min): review the week's reconciliation history, withdrawal totals vs the platform ceiling, and any pattern in rejected bets (a spike in `BONUS_MIN_ODDS` rejections is a UX finding, not an incident).

---

## 5. KYC verification (manual, admin-driven)

- **Who:** Bug or Alex, via the admin verify route. Every verify is audit-logged (who/when/user).
- **SLA:** `[EDIT: recommend same-day, target < 4 waking hours]` from registration to verified. A semi-public cohort user who can't withdraw for two days is a trust incident.
- **Rule:** verification is a money-gating action. Verify only against the DOB/details provided; anything odd (duplicate details, implausible DOB, same device pattern) → hold and flag to Bug, don't verify.
- **Known gap (accepted for cohort, blocker for public):** there is no player-facing KYC submission flow — the FE routes users to `/account/settings` which shows status only. Public launch requires a real submission flow. Tracked on the post-cohort board.

---

## 6. Incident procedure

**Contact tree:** Bug `[EDIT: number]` → Alex `[EDIT: number]` → Sway `[EDIT: number]`. Reconciliation SMS goes to the primary; the daily-watch rotation is `[EDIT: e.g. Bug weekdays, Alex weekends, Sway backup]`. Aim: no window longer than ~8h where nobody would see an alert.

**Severity and first moves:**

| Severity | Examples | First move |
|---|---|---|
| **SEV-1: money wrong** | Reconciliation `ok:false`; a user credited money they didn't deposit; ledger/balance divergence; suspected forged callback | **Flip BOTH kill switches OFF immediately.** Then diagnose. Money stops moving before understanding starts. |
| **SEV-2: money stuck** | Withdrawals failing/stuck; STK pushes not completing; callback errors | Flip the affected rail OFF (leave the other running). Check the DLQ and Daraja dashboard. Stuck-but-ledgered money is recoverable — don't panic-fix. |
| **SEV-3: product broken** | Odds not loading; pages erroring; bets rejected wrongly | No kill switch needed unless it touches placement correctness. Fix-forward via normal PR discipline. |

**SEV-1/2 rules:**
1. Kill switch first, diagnosis second. The switch is why it exists.
2. **No manual DB writes to wallet/ledger tables. Ever.** Every correction goes through a balanced posting via a reviewed PR or an admin tool that posts double-entry. A hand-`UPDATE` destroys the reconciliation evidence and creates the exact un-ledgered money the whole system exists to prevent.
3. Preserve evidence: capture the reconciliation discrepancy records, relevant ledger rows, and logs **before** any corrective action.
4. Users affected get a message (even "we've paused withdrawals while we fix an issue; funds are safe") within `[EDIT: 2 hours]`. Silence is worse than bad news.
5. Post-incident: a short write-up (what/why/fix/guard-added) before the rails come back on. Every incident should leave a new guard test behind — that's the house style.

---

## 7. Rollback story

- **Code rollback:** revert the offending merge on main (never force-push main), redeploy the last-good SHA. The launch SHA in §2 is the ultimate fallback.
- **Money rollback:** there is none — and that's by design. Money state is never "rolled back"; it is *corrected forward* with balanced postings that leave the audit trail intact. If a bug credited money wrongly, the correction is a reversing double-entry posting, reviewed, with the incident write-up linked.
- **Database restore** (last resort, catastrophic corruption only): DigitalOcean PITR to before the event. This loses everything after the restore point, including legitimate deposits — it is a Bug-only decision, taken with the kill switches off and Safaricom's transaction log as the external source of truth for reconstructing what M-Pesa actually moved.

---

## 8. Cohort exit criteria (what "ready for public" means)

- `[EDIT: N]` consecutive days of green reconciliation with real activity.
- Zero SEV-1s in the final `[EDIT: 14]` days; all incident write-ups closed with guards added.
- Withdrawal p50 completion time under `[EDIT: 5 min]`; no stuck withdrawal older than a day at any point in the final week.
- Player-facing KYC submission flow built (hard blocker — §5).
- WHT routing correction (OPERATOR_TAX vs OPERATOR_PNL) landed, with backfill for cohort-period withholding.
- Branch ruleset enabled (if it wasn't already).
- Caps consciously re-set for public scale — with a written rationale, not just removed.

---

## Appendix: accepted risks going into the cohort (known, bounded, chosen)

1. **WHT routing** — withholding books to OPERATOR_PNL, not OPERATOR_TAX. Players are treated correctly; KRA reporting recovers amounts by query. Fix scheduled at cohort exit.
2. **Legacy un-grouped ledger legs** — excluded from INV-2, gauged nightly via `ungroupedLegCount` (must only shrink; Phase C backfill scheduled post-launch).
3. **`reservedAmount` dead field** — always 0, never written; the real hold is the ledger-backed `WITHDRAWAL_HOLD`. Drop or document the column post-launch.
4. **No player-facing KYC** — manual admin verification per §5. Cohort-acceptable, public blocker.
5. **Branch ruleset** — `[EDIT: state]`. If manual: cohort-period merge freeze except Bug-reviewed PRs.
