#!/usr/bin/env bash
# منصة مقاولون
# © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
# المؤلف: السيد بدير
#
# Deletes every Cloud Run revision that is not currently serving.
#
#   backend/tools/prune-cloud-run-revisions.sh            # dry run, lists what it would delete
#   backend/tools/prune-cloud-run-revisions.sh --delete   # actually deletes
#
# ## Why this is needed at all
#
# A 2nd-gen Cloud Function IS a Cloud Run service, and every deploy leaves a new
# revision behind. Nothing ever removes the old ones — 26 functions had
# accumulated 192 revisions by 9 September 2026 — and each revision holds a
# reservation of `cpu × maxInstances` against the region's "Total CPU
# allocation" quota whether it serves traffic or not.
#
# That reservation is what breaks deploys, and it breaks them in a way that
# looks like something else: "Container Healthcheck failed. Quota exceeded for
# total allowable CPU per project per region". The container is fine. There is
# simply no room to start it.
#
# It also gets worse every time you retry, because each failed attempt leaves
# another dead revision holding another reservation. Six functions failed, then
# a retry failed twenty-six.
#
# ## What it will not touch
#
# The revision each service is actually serving, and the one it would fall back
# to — `status.traffic[].revisionName` and `latestReadyRevisionName`. Those are
# collected first and excluded by name. Everything else is a previous deploy or
# a failed one.
#
# Deleting a revision is not reversible: you cannot roll a service back to it
# afterwards. Rolling back here means redeploying the code, which is what the
# repository is for.

set -euo pipefail

PROJECT="${PROJECT:-mokawlon-2c4da}"
REGION="${REGION:-us-central1}"
APPLY=""
[[ "${1:-}" == "--delete" ]] && APPLY="yes"

command -v gcloud >/dev/null || { echo "gcloud is not installed."; exit 2; }

echo "==> project $PROJECT, region $REGION"

# The revisions that must survive: whatever is taking traffic, plus the
# fallback each service names. Collected BEFORE anything is deleted.
keep_file="$(mktemp)"
trap 'rm -f "$keep_file" "$all_file"' EXIT
gcloud run services list --region="$REGION" --project="$PROJECT" \
  --format="value(status.traffic[].revisionName, status.latestReadyRevisionName)" \
  | tr ';,\t' '\n' | sed 's/^ *//; s/ *$//' | grep -v '^$' | sort -u > "$keep_file"

keep_count=$(wc -l < "$keep_file" | tr -d ' ')
if [[ "$keep_count" -eq 0 ]]; then
  # Deleting everything because a query came back empty is exactly the failure
  # this refuses to have.
  echo "Refusing to continue: could not determine which revisions are serving."
  exit 1
fi
echo "==> $keep_count serving revisions will be kept"

all_file="$(mktemp)"
gcloud run revisions list --region="$REGION" --project="$PROJECT" \
  --format="value(metadata.name)" | sort -u > "$all_file"

mapfile -t doomed < <(comm -23 "$all_file" "$keep_file")

if [[ "${#doomed[@]}" -eq 0 ]]; then
  echo "Nothing to prune."
  exit 0
fi

echo "==> ${#doomed[@]} revisions are not serving:"
printf '    %s\n' "${doomed[@]}"

if [[ -z "$APPLY" ]]; then
  echo
  echo "Dry run. Re-run with --delete to remove them."
  exit 0
fi

echo
for rev in "${doomed[@]}"; do
  # `|| true`: one revision that refuses to delete (still draining, say) must
  # not stop the other hundred and sixty-five.
  gcloud run revisions delete "$rev" --region="$REGION" --project="$PROJECT" \
    --quiet >/dev/null 2>&1 && echo "    deleted $rev" || echo "    SKIPPED $rev"
done
echo
echo "Done. Now re-run: firebase deploy --only functions --project $PROJECT"
