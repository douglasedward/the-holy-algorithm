---
name: unit-done
description: Close out the current Lamp unit. Runs the "Before Moving to the Next Unit" checklist from context/ai-workflow-rules.md (checks, invariant review, doc sync, progress tracker) and drafts the commit message.
disable-model-invocation: true
---

# /unit-done

Close out the unit currently In Progress in `context/progress-tracker.md`.
Run every step and report each one's real result. Never skip a step without
saying so, and never claim a check passed without its output.

## 1. Identify the unit and its scope

- Read `context/progress-tracker.md`. Name the unit and its bullet list.
- Run `git status` and `git diff --stat` (including untracked files) to see
  what changed.
- Work out which packages were touched: `apps/api`, `apps/mobile`,
  `packages/shared`, `pipeline/`.

## 2. Run the checks for every touched package

Run these from the repo root. Skip a line only when its package or script
doesn't exist yet, and say so.

```bash
pnpm turbo typecheck lint test                  # any JS/TS package touched
(cd pipeline && uv run ruff check && uv run pytest)  # pipeline touched
pnpm --filter api eval                          # once apps/api/eval exists
```

If anything fails, stop here. Report the failure with its output, and don't
continue to the steps below.

## 3. Verify end to end, as the unit's kind requires

- **Pipeline:** a clean `uv run lamp all` (or the steps the unit added).
- **API:** start it locally and `curl` the new routes. Show the status, the
  `ETag` and `Cache-Control` headers, and a `304` on `If-None-Match`.
- **App:** you can't drive the simulator alone. List exactly what the user
  should check in the iOS simulator: Light and Dark, plus the Kids theme for
  Kids units.

## 4. Review the invariants

Dispatch the `invariant-reviewer` agent on the unit's diff. Report its
findings verbatim and fix any real violation before continuing.

## 5. Sync the docs

- Update `context/progress-tracker.md`:
  - move the unit to Completed, with one line on what shipped;
  - set Current Goal and In Progress for the next unit;
  - add any new open question.
- If the unit changed architecture, boundaries, schema, the pack format, the
  public API or MCP surface, conventions, scope, tokens or copy, update the
  matching context file (see "Keeping Docs in Sync").

## 6. Draft the commit

Propose a conventional commit message, for example `feat(api): …` or
`feat(pipeline): …`, that describes the unit.

- No `Co-Authored-By` trailer and no AI or tool attribution of any kind.
- End the message at the last line of real content.

Show the message and **wait for the user to say commit** before running
`git commit`.
