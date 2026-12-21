# Branch Protection — `main`

Goal: nothing reaches `main` without a pull request and **two approving reviews**, and no one can rewrite or delete the branch.

## Apply it (scripted)

```bash
# from repo root, gh authenticated with admin on the repo
bash scripts/setup-branch-protection.sh
```

Tweak via env vars: `REVIEWS=2`, `BRANCH=main`, `CONTEXTS="lint,typecheck,test"`.

## What the rule enforces

| Setting | Value | Effect |
|---|---|---|
| Require a pull request | yes | No direct pushes to `main` |
| Approving reviews | **2** | Two humans must approve before merge |
| Dismiss stale reviews | yes | New commits invalidate prior approvals |
| Require Code Owner review | yes | Money/auth/schema paths need owner sign-off (see `.github/CODEOWNERS`) |
| Require last-push approval | yes | The person who pushed last can't be a required approver |
| Required status checks | `lint, typecheck, test` (strict) | CI must pass and branch must be up to date |
| Conversation resolution | yes | All PR comments resolved before merge |
| Linear history | yes | Squash/rebase only — no merge commits |
| Force pushes | blocked | History can't be rewritten |
| Deletions | blocked | `main` can't be deleted |
| Enforce for admins | yes | Even admins follow the rule |

## Important caveats

- **Status-check names must match your CI job IDs.** If CI isn't wired yet, the three checks above will never report and PRs become unmergeable. Until **T-01** lands CI, run with `CONTEXTS=""`, then add the checks.
- **`enforce_admins: true`** removes your bypass. For a licensed financial platform that's the safer default; if you need an emergency-merge escape hatch, set it to `false`.
- **Two reviewers on a small team** can stall throughput. If it's mostly you, consider `REVIEWS=1` for non-money paths and rely on CODEOWNERS to force a second set of eyes only on `apps/api/src/services/**`, `webhooks/**`, `config.ts`, and `packages/db/prisma/**`. (GitHub applies one review count per branch, so the pragmatic version is `REVIEWS=1` + strict CODEOWNERS on critical paths, or keep `REVIEWS=2` everywhere if you have the reviewers.)

## Manual alternative (GitHub UI)

Settings → Branches → Add branch ruleset (or Add rule) → branch name pattern `main`:
1. Require a pull request before merging → Required approvals **2** → check *Dismiss stale approvals* and *Require review from Code Owners*.
2. Require status checks to pass → add `lint`, `typecheck`, `test` → check *Require branches to be up to date*.
3. Require conversation resolution before merging.
4. Require linear history.
5. Do not allow force pushes / deletions.
6. Include administrators.

## Verify

```bash
gh api repos/$(gh repo view --json nameWithOwner -q .nameWithOwner)/branches/main/protection \
  -q '{reviews: .required_pull_request_reviews.required_approving_review_count, checks: .required_status_checks.contexts, force_push: .allow_force_pushes.enabled}'
```
