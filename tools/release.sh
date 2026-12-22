#!/bin/bash
# release.sh [saved version] [message]: puts the working tree, or a version saved under refs/climb/, on main. GitHub then checks it and puts it live.
# It touches neither the branch you are on, the index nor any file. The working notes in docs/hill-climb stay on this machine: the repository is public.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export GIT_INDEX_FILE; GIT_INDEX_FILE=$(mktemp -u); trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git fetch -q origin main
if [ -n "${1:-}" ]; then git read-tree "refs/climb/$1"; else git read-tree HEAD; git add -A; fi
# -f, or git refuses because the files on disk have moved on since. It only touches the temporary index.
git rm -rqf --cached --ignore-unmatch docs/hill-climb
bad=$(git grep --cached -lIE '/home/[a-z]+/|192\.168\.|[a-z0-9._]+@gmail|BEGIN [A-Z ]*PRIVATE KEY' || true)
bad=$(grep -vx 'tools/release.sh' <<< "$bad" || true)
if [ -n "$bad" ]; then echo "Private paths or addresses in:"; echo "$bad"; exit 1; fi
tree=$(git write-tree)
[ "$tree" = "$(git rev-parse 'origin/main^{tree}')" ] && { echo "main already has this version."; exit 0; }
commit=$(git commit-tree "$tree" -p origin/main -m "${2:-Release ${1:-$(date +%F' '%H:%M)}}" -m "Co-Authored-By: Claude Code <noreply@anthropic.com>")
git diff --stat origin/main "$commit" | tail -1
if [ -n "${DRY:-}" ]; then echo "dry run: $commit"; exit 0; fi
git push origin "$commit:refs/heads/main"
