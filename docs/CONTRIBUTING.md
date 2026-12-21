# Contributing to Sportsbook Platform

This is a licensed, money-moving platform. These rules exist so that financial code stays
safe and `main` stays releasable at all times. They are not optional.

## The one contract (every PR)

A PR is ready to merge when **both** of these are fully satisfied:
1. **The issue's Acceptance Criteria** (the "Definition of Done" in the issue body), and
2. **The PR template checklist** (`.github/pull_request_template.md`).

Plus the non-negotiables from `CLAUDE.md`:
- One issue per PR. Smallest diff. **No drive-by changes** — if you spot something else, open an issue, don't fix it here.
- Route → service → repository. Strict TS, no `any`, no `@ts-ignore`. Typed errors from `@repo/shared`.
- **No secrets in code.** New env vars go through `requireEnv` and into `.env.example` with a placeholder.
- **Any financial code path gets a real-DB integration test.** Mocked-only does not count — this is a hard rule, learned the hard way.
- Paste the structured **DoD report** on the PR.

## Branching & `main`

- Branch per issue off the latest green `main`: `fix/<issue-id>-<slug>` (e.g. `fix/B-04-rate-limiting`).
- **Never commit to `main` directly. Never merge a red PR.**
- **The golden rule: `main` is always green.** If `main` goes red, fixing it is priority zero — drop other work. A red `main` blocks everyone.

## Claim before you start

Assign yourself the GitHub issue (or comment "taking this") **before** writing code, so two
people never land on the same task. If it's not your issue, don't start it.

## Respect the order

Follow `docs/launch/EXECUTION_PLAN.md`. **Do not start a task whose "Depends on" column
isn't merged into `main` yet.** If you want to parallelise, only pick tasks with no
shared-core blast radius (see the ownership split below) — never something that mutates
auth, wallet, settlement, or the bet flow without coordinating first.

## Review

`.github/CODEOWNERS` requires the owner's approval on money / auth / schema paths. Get the
required review(s) before merge. Once the branch ruleset is enabled, the PR needs the
required approvals **and** green `lint`/`typecheck`/`test` — there is no bypass.

## Ownership split (who takes what)

| Bucket | Tasks | Who | Why |
|---|---|---|---|
| **Owner-only** | B-01, B-02, B-10 | Bug | Irreversible money / webhooks / settlement. A mistake here is catastrophic and needs full context. |
| **Coordinate first** | B-09, B-12 | Bug + dev, paired | Mutate the shared auth/register/withdrawal flow that many tests touch — sequence carefully. |
| **Safe to delegate** | B-04, B-05, B-07, B-08, B-06, B-11 | Other devs | Isolated, low blast radius. CODEOWNERS still forces owner review where they touch sensitive files. |

> Delegation pattern: the issue body already contains the scope + acceptance criteria, and
> `docs/launch/EXECUTION_PLAN.md` has a ready-to-run prompt template. A dev (with or without
> Claude Code) gets everything they need from the issue alone. The owner does the dangerous
> money paths solo and hands over a clean, green `main` before opening the rest for pickup.

## When tests touch a shared flow

If your change alters a flow that other suites depend on (e.g. adding an OTP step to
`register`), you own updating **every** affected test — ideally by adding a test helper that
stubs the new dependency, so other suites aren't coupled to it. Land it only when the whole
suite is green.
