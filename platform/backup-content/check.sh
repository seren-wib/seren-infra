#!/bin/sh
# FR-46: refuse to back up a content folder that looks broken (SDD 4.7.4 step 1).
# Environment: CONTENT_DIR, BACKUP_REMOTE.
set -eu

fail() {
  echo "check failed: $*" >&2
  exit 1
}

[ -d "$CONTENT_DIR" ] || fail "content folder is missing"
[ -f "$CONTENT_DIR/category-tree.json" ] || fail "category-tree.json is missing"
count=$(find "$CONTENT_DIR" -type f -name '*.mdx' | wc -l | tr -d ' ')

# The count of the last successful run lives next to the backup so it survives a node change.
# Only "directory not found" (exit 3) means there is no earlier run. Any other error stops the Job.
rc=0
listing=$(rclone lsf "$BACKUP_REMOTE" --files-only --max-depth 1) || rc=$?
case $rc in
  0) ;;
  3) listing= ;;
  *) fail "cannot list the remote (rclone exit $rc)" ;;
esac
if printf '%s\n' "$listing" | grep -qx 'last-count'; then
  last=$(rclone cat "$BACKUP_REMOTE/last-count" | tr -d '[:space:]')
  case $last in
    '' | *[!0-9]*) fail "last-count on the remote is not a number" ;;
  esac
  [ $((count * 2)) -ge "$last" ] || fail "post count $count is below half of the last success ($last)"
fi
echo "check passed: $count posts"
