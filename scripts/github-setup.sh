#!/usr/bin/env bash
# One-time GitHub settings for this repository. Needs `gh` signed in as the owner, and a pushed `main`.
# Not meant to be run twice: rulesets and labels would already exist.
set -euo pipefail
REPO=${1:?usage: scripts/github-setup.sh OWNER/REPO}

# ---- Actions
# Only GitHub's own actions, and only pinned to a full commit
gh api -X PUT "repos/$REPO/actions/permissions" \
  -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
gh api -X PUT "repos/$REPO/actions/permissions/selected-actions" \
  -F github_owned_allowed=true -F verified_allowed=false

# The workflow token is read-only unless a job asks, and cannot approve pull requests
gh api -X PUT "repos/$REPO/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false

# Runs from outside contributors wait for your approval, every time
gh api -X PUT "repos/$REPO/actions/permissions/fork-pr-contributor-approval" \
  -f approval_policy=all_external_contributors

# ---- Security features and labels
gh api -X PUT "repos/$REPO/private-vulnerability-reporting"
gh api -X PUT "repos/$REPO/vulnerability-alerts"
gh api -X PUT "repos/$REPO/automated-security-fixes"
gh api -X PATCH "repos/$REPO" --input - <<'JSON'
{"delete_branch_on_merge": true,
 "security_and_analysis": {
   "secret_scanning": {"status": "enabled"},
   "secret_scanning_push_protection": {"status": "enabled"}}}
JSON

# Looks for security mistakes in the code and the workflows
gh api -X PATCH "repos/$REPO/code-scanning/default-setup" -f state=configured -f query_suite=default

# A published release and its tag can no longer be changed
gh api -X PUT "repos/$REPO/immutable-releases"

# The issue forms use these
gh label create "broken site" --repo "$REPO" --color d73a4a
gh label create "new site" --repo "$REPO" --color 0e8a16

# ---- main: pull request and green CI. No approval is required, because a solo maintainer cannot
# approve their own pull request. 15368 is GitHub Actions. If a job in ci.yml is renamed, change it here.
gh api -X POST "repos/$REPO/rulesets" --input - <<'JSON'
{"name": "main", "target": "branch", "enforcement": "active",
 "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
 "rules": [
   {"type": "deletion"},
   {"type": "non_fast_forward"},
   {"type": "pull_request", "parameters": {
     "required_approving_review_count": 0,
     "dismiss_stale_reviews_on_push": false,
     "require_code_owner_review": false,
     "require_last_push_approval": false,
     "required_review_thread_resolution": false}},
   {"type": "required_status_checks", "parameters": {
     "strict_required_status_checks_policy": false,
     "required_status_checks": [
       {"context": "checks", "integration_id": 15368},
       {"context": "browser (chromium)", "integration_id": 15368},
       {"context": "browser (firefox)", "integration_id": 15368}]}}
 ]}
JSON

# ---- Version tags: only an admin can create one, nobody can move or delete one.
gh api -X POST "repos/$REPO/rulesets" --input - <<'JSON'
{"name": "version tags: create", "target": "tag", "enforcement": "active",
 "conditions": {"ref_name": {"include": ["refs/tags/v*"], "exclude": []}},
 "bypass_actors": [{"actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always"}],
 "rules": [{"type": "creation"}]}
JSON
gh api -X POST "repos/$REPO/rulesets" --input - <<'JSON'
{"name": "version tags: keep", "target": "tag", "enforcement": "active",
 "conditions": {"ref_name": {"include": ["refs/tags/v*"], "exclude": []}},
 "rules": [{"type": "update"}, {"type": "deletion"}]}
JSON

# ---- The release environment: the maintainer approves, only v* tags may use it. "Prevent self-review"
# must be off, or a solo maintainer could not approve.
ME=$(gh api user --jq .id)
gh api -X PUT "repos/$REPO/environments/release" --input - <<JSON
{"prevent_self_review": false,
 "can_admins_bypass": false,
 "reviewers": [{"type": "User", "id": $ME}],
 "deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
JSON
gh api -X POST "repos/$REPO/environments/release/deployment-branch-policies" \
  -f name='v*' -f type=tag
