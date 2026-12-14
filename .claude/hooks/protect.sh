#!/usr/bin/env bash
# PreToolUse (Edit|Write): block edits to the files listed under
# "Protected Files" in context/ai-workflow-rules.md. Exit 2 blocks the call
# and shows stderr to Claude; this holds even in bypass-permissions mode.
# Limitation: it only sees the Edit and Write tools, not shell writes.

f=$(jq -r '.tool_input.file_path // empty')
[ -z "$f" ] && exit 0

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
rel="${f#"$root"/}"

block() {
  echo "Blocked: $rel is protected ($1). See context/ai-workflow-rules.md > Protected Files. Ask the user for explicit permission first." >&2
  exit 2
}

case "$rel" in
  *.env.example) exit 0 ;;
  .env | .env.* | */.env | */.env.*) block "secrets file" ;;
  apps/mobile/assets/bible.db) block "regenerate it with the pipeline" ;;
  apps/mobile/assets/packs/*) block "bundled pack set: regenerate it with the pipeline" ;;
  apps/mobile/src/theme/tokens.ts) block "approved, contrast-checked color values" ;;
  apps/api/eval/fixtures/*) block "Holy Algorithm Bible Accuracy Set originals; put corrections in the errata file" ;;
  apps/mobile/ios/* | apps/mobile/android/*) block "generated native folder" ;;
  apps/api/src/db/migrations/*)
    [ -e "$f" ] && block "applied migration: generate a new one with drizzle-kit"
    ;;
esac
exit 0
