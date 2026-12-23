#!/bin/bash
# release.sh [commit]: puts the newest commit of staging, or an older one, live by moving main forward to it. Its checks must have passed on staging.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git fetch -q origin main staging
sha=$(git rev-parse --verify "${1:-origin/staging}^{commit}")
git merge-base --is-ancestor "$sha" origin/staging || { echo "$sha is not on staging. Push it there first: npm run push"; exit 1; }
[ "$sha" = "$(git rev-parse origin/main)" ] && { echo "main is already there."; exit 0; }
git merge-base --is-ancestor origin/main "$sha" || { echo "main is ahead of $sha. To go back, revert on staging and release that."; exit 1; }
passed=$(gh run list --branch staging --commit "$sha" --workflow deploy.yml --json conclusion -q 'any(.[]; .conclusion == "success")')
[ "$passed" = true ] || { echo "The checks of $sha have not passed on staging."; exit 1; }
git log --format='%h %s' "origin/main..$sha"
if [ -n "${DRY:-}" ]; then echo "dry run"; exit 0; fi
git push origin "$sha:refs/heads/main"
