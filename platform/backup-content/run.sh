#!/bin/sh
# Content backup Job (SDD 4.7.4): check, mirror to current/, then record the success.
# Environment: CONTENT_DIR, BACKUP_REMOTE, BACKUP_PROJECT, PUSHGATEWAY_URL, BACKUP_NOW (optional, Unix seconds).
set -eu
export LC_ALL=C

max_delete=50
now=${BACKUP_NOW:-$(date +%s)}
day=$(date -u -d "@$((now + 9 * 3600))" +%Y-%m-%d) # KST
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

sh "$(dirname "$0")/check.sh"

# rclone --max-delete stops only after it has already removed that many files, so count first (FR-45).
rc=0
rclone lsf "$BACKUP_REMOTE/current" -R --files-only >"$work/remote.raw" || rc=$?
case $rc in
  0) ;;
  3) : >"$work/remote.raw" ;;
  *) echo "cannot list the backup (rclone exit $rc)" >&2 && exit 1 ;;
esac
rclone lsf "$CONTENT_DIR" -R --files-only >"$work/local.raw"
sort "$work/remote.raw" >"$work/remote"
sort "$work/local.raw" >"$work/local"
gone=$(comm -23 "$work/remote" "$work/local" | wc -l | tr -d ' ')
if [ "$gone" -gt "$max_delete" ]; then
  echo "refusing to sync: $gone files would be removed (limit $max_delete)" >&2
  exit 1
fi

rclone sync "$CONTENT_DIR" "$BACKUP_REMOTE/current" \
  --backup-dir "$BACKUP_REMOTE/changed/$day" --max-delete "$max_delete" --stats-one-line -v

count=$(find "$CONTENT_DIR" -type f -name '*.mdx' | wc -l | tr -d ' ')
printf '%s\n' "$count" | rclone rcat "$BACKUP_REMOTE/last-count"

# FR-47: the metric is pushed last, so a failure anywhere above leaves the old value for the alert.
printf '# TYPE content_backup_last_success_timestamp_seconds gauge\ncontent_backup_last_success_timestamp_seconds %s\n' \
  "$now" >"$work/metric"
wget -q -O /dev/null --post-file="$work/metric" \
  "$PUSHGATEWAY_URL/metrics/job/content-backup/project/$BACKUP_PROJECT"
echo "backup done: $count posts"
