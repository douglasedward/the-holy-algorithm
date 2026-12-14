#!/usr/bin/env bash
# PostToolUse (Edit|Write): ruff format + safe fixes on pipeline Python files.
# No-op until uv and pipeline/pyproject.toml exist (unit 1).

f=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
case "$f" in
  */pipeline/*.py) ;;
  *) exit 0 ;;
esac

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
command -v uv >/dev/null 2>&1 || exit 0
[ -f "$root/pipeline/pyproject.toml" ] || exit 0

cd "$root/pipeline" || exit 0
uv run ruff format --quiet "$f" 2>/dev/null
uv run ruff check --fix --quiet "$f" 2>/dev/null
exit 0
