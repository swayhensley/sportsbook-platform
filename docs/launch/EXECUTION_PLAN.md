# Sportsbook Platform — MVP Launch Execution Plan

> The ordered path from NO-GO to GO-LIVE. One task → one PR → one DoD report.
> Source of truth for *order*; the issues in [`./issues/`](./issues) are the source of truth for *scope*.

## The loop (how we run this)

1. Claude (chat) hands you the **prompt for the current task**.
2. You paste it into **Claude Code** at the repo root. It branches, makes the smallest change, adds tests, opens a PR that closes the issue, and prints a **DoD report**.
3. You paste the DoD report (or PR link) back into chat.
4. Claude verifies it against the acceptance criteria, then hands you the **next** prompt.
5. Repeat until the launch gate.

**Rules that hold for every task**
- One issue per PR. No drive-by changes — if you spot something else, note it, don't fix it here.
- `CLAUDE.md` is law. Route → service → repository. Strict TS, no `any`.
- Any financial path gets a **real-DB integration test** (mocked-only doesn't count).
- PR fills `.github/pull_request_template.md` and references the issue.

## Order & dependencies

| # | Task | Issue | Why here | Depends on |
|---|---|---|---|---|
| 1 | CI workflow (lint/typecheck/test on PRs) | T-01 (a) | Gates every PR after it; feeds the ruleset's required checks | — |
| 2 | Fail-fast on missing JWT/secrets | B-03 | Smallest P0; builds the `requireEnv` helper B-02 reuses | 1 |
| 3 | Webhook signatures + remove unsigned legacy callback | B-02 | Forgeable wallet credit — highest live danger | 2 |
| 4 | Remove mock withdrawal path; consolidate route | B-01 | Real withdrawals must hit Daraja B2C | 2 |
| 5 | Auth-guard `POST /odds/compile/:eventId` | B-07 | Tiny; closes anon DB/Redis abuse | 1 |
| 6 | Rate limiting on auth/deposit endpoints | B-04 | Backend security, independent | 1 |
| 7 | Helmet/CSP security headers | B-05 | Backend security, tiny | 1 |
| 8 | Add missing API routes (admin metrics, sports/events) | B-08 | Frontend pages need endpoints to call | 1 |
| 9 | Settlement worker DLQ | B-10 | No silent loss of settlements | 1 |
| 10 | Collapse the two bet-slip stores into one | B-11 | Must precede page work that uses the slip | 1 |
| 11 | Build the four missing frontend pages | B-06 | Unblocks the deposit→bet funnel | 8, 10 |
| 12 | Coverage thresholds + Playwright E2E | T-01 (b) | E2E needs the full funnel built first | 11 |
| 13 | Bulk Technologies OTP adapter | B-09 | Credential-gated; unblocks B-12 | Bulk Technologies creds |
| 14 | Withdrawal re-authentication | B-12 | Above-threshold withdrawals need OTP | 13 |

### Launch gate (after task 14)
- [ ] Enable the branch ruleset with `CONTEXTS="lint,typecheck,test"` (once the repo plan/admin is sorted).
- [ ] Run the architecture §11.2 pre-production checklist on staging.
- [ ] Ledger reconciliation: 100 bets, sums to zero.
- [ ] Then, and only then: **GO-LIVE.**

> T-01 is split: the CI workflow lands first (task 1) so every PR is validated; the heavier E2E + coverage work lands at task 12 once the funnel exists. Both close the one T-01 issue together (or split it into T-01a/T-01b on GitHub if you prefer).

> The fast-follow EPIC is **post-launch** and deliberately excluded from this path.

## Prompt template (what each task prompt is built from)

```
You are working on the Sportsbook Platform. Read CLAUDE.md fully first — it is law.

TASK: <one-line goal>  (closes issue <B-xx> — find its number with: gh issue list --search "<B-xx>")

CONTEXT
<the problem, lifted from the issue>

SCOPE — do exactly this and nothing else
<the issue's Tasks list>

CONSTRAINTS
- Single issue only. No drive-by refactors. If you find something else, note it in the DoD report; do not fix it.
- Route → service → repository. Strict TS, no `any`, no `@ts-ignore`.
- Typed errors from packages/shared. No secrets in code; document new env in .env.example.
- Financial path? Add a REAL-DB integration test (mocked-only is rejected).

WORKFLOW
1. git checkout -b fix/<B-xx>-<slug>
2. Make the smallest change that satisfies the acceptance criteria.
3. Run: pnpm lint && pnpm typecheck && pnpm test  (fix to green, zero skips)
4. Open a PR that closes the issue, filled per .github/pull_request_template.md.
5. Print a DoD REPORT (structure below).

ACCEPTANCE CRITERIA
<the issue's Definition of Done>

DoD REPORT (print at the end)
- Task / issue:
- Branch + PR link:
- Files changed (path — one-line why):
- Tests added (name real-DB integration tests explicitly):
- Verification (commands run + result):
- Anti-pattern check (CLAUDE.md §11): pass/fail per category touched
- Risks / follow-ups discovered (do NOT fix here):
- Acceptance criteria: tick each, with evidence
```

