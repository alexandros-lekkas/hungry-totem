#!/bin/bash
# push.sh [saved version] [message]: puts the working tree, or a version saved under refs/climb/, on staging. GitHub then checks it and puts it on the staging site. Nothing goes live: that is release.sh.
# It touches neither the branch you are on, the index nor any file. The working notes in docs/hill-climb stay on this machine: the repository is public.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export GIT_INDEX_FILE; GIT_INDEX_FILE=$(mktemp -u); trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git fetch -q origin staging
if [ -n "${1:-}" ]; then git read-tree "refs/climb/$1"; else git read-tree HEAD; git add -A; fi
# -f, or git refuses because the files on disk have moved on since. It only touches the temporary index.
git rm -rqf --cached --ignore-unmatch docs/hill-climb
bad=$(git grep --cached -lIE '/(home|Users)/[a-z]+/|192\.168\.|[a-z0-9._]+@gmail|BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9]|(sk|cfut|cfat|npm)[-_][A-Za-z0-9_-]{24}|AKIA[0-9A-Z]{16}|(LOG_KEY|API_TOKEN) *[=:] *.?[A-Za-z0-9_-]{16}' || true)
bad+=$'\n'$(git ls-files --cached | grep -E '(^|/)(\.env|\.dev\.vars|\.wrangler/)|\.(pem|key|p12)$' || true)
bad=$(grep -vxE 'tools/push.sh|' <<< "$bad" || true)
if [ -n "$bad" ]; then echo "Private paths or addresses in:"; echo "$bad"; exit 1; fi
tree=$(git write-tree)
[ "$tree" = "$(git rev-parse 'origin/staging^{tree}')" ] && { echo "staging already has this version."; exit 0; }
commit=$(git commit-tree "$tree" -p origin/staging -m "${2:-Version ${1:-$(date +%F' '%H:%M)}}" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>")
git diff --stat origin/staging "$commit" | tail -1
if [ -n "${DRY:-}" ]; then echo "dry run: $commit"; exit 0; fi
git push origin "$commit:refs/heads/staging"
