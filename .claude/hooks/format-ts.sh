#!/usr/bin/env bash
# PostToolUse (Edit|Write): Biome format + safe fixes on TypeScript, JavaScript
# and JSON files. Biome's own `files.includes` decides what it touches.
# No-op until pnpm install has run.

f=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
case "$f" in
  *.ts | *.tsx | *.js | *.jsx | *.mjs | *.cjs | *.json | *.jsonc) ;;
  *) exit 0 ;;
esac
case "$f" in
  */pipeline/*) exit 0 ;;
esac

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
biome="$root/node_modules/.bin/biome"
[ -x "$biome" ] || exit 0

cd "$root" || exit 0
"$biome" check --write --no-errors-on-unmatched "$f" >/dev/null 2>&1
exit 0
