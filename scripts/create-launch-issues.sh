#!/usr/bin/env bash
#
# create-launch-issues.sh
# Creates labels, the "Phase 1 Launch" milestone, and one GitHub issue per
# launch blocker from docs/launch/issues/*.md.
#
# Requires: gh (GitHub CLI), authenticated (`gh auth login`).
# Run from the repo root.  Idempotent-ish: labels are created with `|| true`,
# but re-running WILL create duplicate issues — only run once (or close dupes).
#
set -euo pipefail

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
ISSUE_DIR="${ISSUE_DIR:-docs/launch/issues}"
MILESTONE_TITLE="Phase 1 Launch"

echo "Repo:      $REPO"
echo "Issue dir: $ISSUE_DIR"
echo

# --- 1. Labels -------------------------------------------------------------
echo "Creating labels…"
create_label () { gh label create "$1" --color "$2" --description "$3" --repo "$REPO" 2>/dev/null || true; }

create_label "P0"                 "B60205" "Money/security blocker — fix before any live transaction"
create_label "P1"                 "D93F0B" "Launch-blocking"
create_label "P2"                 "FBCA04" "Required, credential-dependent / sequenced"
create_label "launch-blocker"     "5319E7" "Must close before Phase 1 GO-LIVE"
create_label "financial-integrity" "0E8A16" "Touches money paths"
create_label "security"           "B60205" "Security finding"
create_label "testing"            "0052CC" "Test infrastructure / coverage"
create_label "area:payments"      "1D76DB" ""
create_label "area:auth"          "1D76DB" ""
create_label "area:odds"          "1D76DB" ""
create_label "area:frontend"      "1D76DB" ""
create_label "area:settlement"    "1D76DB" ""
create_label "area:api"           "1D76DB" ""
create_label "area:ops"           "1D76DB" ""
create_label "epic"               "3E4B9E" ""

# --- 2. Milestone ----------------------------------------------------------
echo "Ensuring milestone '$MILESTONE_TITLE'…"
existing="$(gh api "repos/$REPO/milestones?state=all" -q ".[] | select(.title==\"$MILESTONE_TITLE\") | .number" || true)"
if [ -z "$existing" ]; then
  gh api "repos/$REPO/milestones" -f title="$MILESTONE_TITLE" \
    -f description="All P0 + P1 closed, §11.2 checklist green on staging, ledger reconciles to zero." >/dev/null
  echo "  created."
else
  echo "  already exists (#$existing)."
fi

# --- 3. Issues -------------------------------------------------------------
# title|labels (comma-sep)|issue-file
ISSUES=(
  "[P0] B-01: Mock withdrawal disbursement reachable in production|P0,launch-blocker,financial-integrity,area:payments|B-01.md"
  "[P0] B-02: Webhook signature validation skippable + unsigned legacy callback|P0,launch-blocker,security,financial-integrity,area:payments|B-02.md"
  "[P0] B-03: JWT secrets fall back to hardcoded values|P0,launch-blocker,security,area:auth|B-03.md"
  "[P0] B-07: Unauthenticated POST /odds/compile/:eventId|P0,launch-blocker,security,area:odds|B-07.md"
  "[P1] B-06: Core frontend pages missing — user journey broken|P1,launch-blocker,area:frontend|B-06.md"
  "[P1] B-11: Bet-slip split-brain — two conflicting stores|P1,launch-blocker,area:frontend|B-11.md"
  "[P1] B-10: settle-bet.worker has no DLQ on final failure|P1,launch-blocker,financial-integrity,area:settlement,area:ops|B-10.md"
  "[P1] B-04: No rate limiting on auth endpoints|P1,launch-blocker,security,area:auth|B-04.md"
  "[P1] B-05: No security headers (Helmet/CSP)|P1,launch-blocker,security,area:api|B-05.md"
  "[P1] B-08: Required API routes missing|P1,launch-blocker,area:api|B-08.md"
  "[P1] T-01: E2E suite + coverage gates + confirm unit suite green|P1,launch-blocker,testing|T-01.md"
  "[P2] B-09: Africa's Talking OTP/SMS provider not wired|P2,launch-blocker,area:auth|B-09.md"
  "[P2] B-12: Withdrawal re-authentication not implemented|P2,launch-blocker,security,area:payments|B-12.md"
  "[EPIC] Post-launch fast-follow & doc reconciliation|epic|EPIC-fast-follow.md"
)

echo "Creating issues…"
for row in "${ISSUES[@]}"; do
  IFS='|' read -r title labels file <<< "$row"
  path="$ISSUE_DIR/$file"
  [ -f "$path" ] || { echo "  SKIP (missing): $path"; continue; }
  url="$(gh issue create --repo "$REPO" \
        --title "$title" \
        --label "$labels" \
        --milestone "$MILESTONE_TITLE" \
        --body-file "$path")"
  echo "  $title -> $url"
done

echo
echo "Done. Review the milestone board, then run scripts/setup-branch-protection.sh."
