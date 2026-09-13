#!/usr/bin/env bash
#
# Push every variable from webapp/.env.local into the linked Vercel project.
#
#   bash backend/tools/push-vercel-env.sh              # production
#   bash backend/tools/push-vercel-env.sh preview      # or preview / development
#
# `vercel env add` reads the value from stdin, which is what makes this safe for
# FIREBASE_SERVICE_ACCOUNT: the JSON never becomes a shell argument, so it is
# not word-split, not glob-expanded, and never lands in shell history.
#
# Re-running is fine. Vercel refuses a duplicate name for the same environment,
# and that refusal is reported per variable rather than stopping the run — so
# adding one new key later does not mean removing the other ten first.
set -uo pipefail

TARGET="${1:-production}"
ENV_FILE="$(cd "$(dirname "$0")/.." && pwd)/webapp/.env.local"

if [ ! -f "$ENV_FILE" ]; then
  echo "No $ENV_FILE — nothing to push." >&2
  exit 1
fi

if ! command -v vercel >/dev/null 2>&1; then
  echo "The Vercel CLI is not installed: npm i -g vercel" >&2
  exit 1
fi

echo "Pushing $ENV_FILE -> Vercel ($TARGET)"
echo

added=0
skipped=0

while IFS= read -r line || [ -n "$line" ]; do
  # Skip blanks and comments.
  case "$line" in ''|\#*) continue ;; esac

  name="${line%%=*}"
  value="${line#*=}"

  # A name with no '=' is not a variable.
  [ "$name" = "$line" ] && continue
  # An empty value is a placeholder the author never filled in. Pushing it
  # would look configured while behaving exactly like missing.
  if [ -z "$value" ]; then
    echo "  skip   $name (empty)"
    skipped=$((skipped + 1))
    continue
  fi

  if printf '%s' "$value" | vercel env add "$name" "$TARGET" >/dev/null 2>&1; then
    echo "  added  $name"
    added=$((added + 1))
  else
    echo "  exists $name (already set for $TARGET — remove it first to change)"
    skipped=$((skipped + 1))
  fi
done < "$ENV_FILE"

echo
echo "$added added, $skipped skipped."
echo
echo "Next: vercel --prod"
