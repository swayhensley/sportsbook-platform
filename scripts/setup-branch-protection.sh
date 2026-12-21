#!/usr/bin/env bash
#
# setup-branch-protection.sh
# Locks the main branch: PR required, 2 approving reviews, stale-review dismissal,
# code-owner review, required status checks, conversation resolution, linear
# history, no force-push, no deletion, enforced for admins.
#
# Requires: gh (GitHub CLI) authenticated with admin rights on the repo.
#
set -euo pipefail

REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
BRANCH="${BRANCH:-main}"
REVIEWS="${REVIEWS:-2}"

# Status-check job names — MUST match your GitHub Actions job IDs.
# If CI is not set up yet, set CONTEXTS="" so PRs aren't permanently blocked.
CONTEXTS="${CONTEXTS:-lint,typecheck,test}"

echo "Repo:    $REPO"
echo "Branch:  $BRANCH"
echo "Reviews: $REVIEWS"
echo "Checks:  ${CONTEXTS:-<none>}"
echo

# Build the contexts JSON array from the comma-separated list.
ctx_json="[]"
if [ -n "$CONTEXTS" ]; then
  ctx_json="$(printf '%s' "$CONTEXTS" | tr ',' '\n' | grep -v '^$' \
    | sed 's/^/"/; s/$/"/' | paste -sd, -)"
  ctx_json="[$ctx_json]"
fi

read -r -d '' BODY <<JSON || true
{
  "required_status_checks": { "strict": true, "contexts": $ctx_json },
  "enforce_admins": true,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "require_code_owner_reviews": true,
    "required_approving_review_count": $REVIEWS,
    "require_last_push_approval": true
  },
  "restrictions": null,
  "required_linear_history": true,
  "required_conversation_resolution": true,
  "allow_force_pushes": false,
  "allow_deletions": false,
  "block_creations": false
}
JSON

echo "Applying protection to $REPO@$BRANCH…"
printf '%s' "$BODY" | gh api \
  -X PUT "repos/$REPO/branches/$BRANCH/protection" \
  -H "Accept: application/vnd.github+json" \
  --input - >/dev/null

echo "Done. Verify:"
echo "  gh api repos/$REPO/branches/$BRANCH/protection -q '.required_pull_request_reviews'"
echo
echo "Notes:"
echo "  * enforce_admins=true means even admins cannot bypass. To keep an"
echo "    emergency-merge escape hatch, re-run with the value set to false."
echo "  * If CI is not yet wired, re-run with CONTEXTS=\"\" so merges aren't"
echo "    permanently blocked, then add checks once T-01 lands."
