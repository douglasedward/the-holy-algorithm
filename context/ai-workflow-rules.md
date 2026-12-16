# AI Workflow Rules

## Approach

Build Lamp incrementally with a spec-driven workflow:
- the context files define what to build (`project-overview.md`);
- they define how it looks (`ui-context.md`);
- they define how it's structured (`architecture.md`, `code-standards.md`);
- `progress-tracker.md` records where things stand.

Always implement against these specs. Don't infer or invent behavior.

Start each session by reading `progress-tracker.md`, then the context files the
next unit touches.

The build order is backend first: pipeline, then data API and packs, then
matching, MCP and eval, then the app. This order is deliberate: the app depends
on the packs. Don't jump ahead to app units unless the user asks.

## Scoping Rules

- Work on one unit at a time, as listed in `progress-tracker.md` under Next Up.
- Prefer small, verifiable increments over large speculative changes.
- Don't combine system boundaries in one step. Each of these is its own unit:
  the pipeline, the API, the MCP server, the admin and the mobile app.
- Build the shared components a unit needs as part of that unit, not all
  components up front.

## When to Split Work

Split an implementation step if it combines:

- the pipeline and the API, or the API and the mobile UI;
- a schema or migration change and the code that uses it in another package;
- several screens from different tabs;
- content curation (verse lists, context text) and code;
- behavior not clearly defined in the context files.

If a change can't be verified end to end quickly, the scope is too broad: split
it. Quick checks are a pytest run, a `curl` against the local API, or the iOS
simulator.

## Handling Missing Requirements

- Don't invent product behavior that the context files don't define.
- If a requirement is ambiguous, resolve it in the relevant context file before
  implementing.
- If a requirement is missing, add it as an open question in
  `progress-tracker.md` before continuing.
- Never write Bible verse text by hand, from memory, or from model output. It
  comes only from the pipeline's validated sources (Postgres, `bible.db`). In
  fixtures, copy the text from pipeline output.
- Curated content needs the user's approval in the admin tool before it ships:
  - the verse lists per moment;
  - the new-reader notes;
  - the context copy;
  - the Kids explanations.
  The pipeline drafts it with OpenAI, with status `draft`; nothing publishes it
  except approval in the admin tool.
- Credit Holy Algorithm (CC BY 4.0) wherever their data is used.

## Protected Files

Don't modify these unless explicitly instructed:

- `apps/mobile/assets/bible.db` and the bundled pack set: regenerate them only
  through the pipeline.
- Published pack versions (immutable by design).
- Applied database migrations: add a new migration instead.
- `apps/mobile/src/theme/tokens.ts` color values. They are approved and
  contrast-checked; changing one means re-checking WCAG AA and updating
  `ui-context.md`.
- `apps/api/eval/` accuracy fixtures taken from the Holy Algorithm Bible
  Accuracy Set.
- Third-party library internals and generated native folders (`ios/`,
  `android/`, if prebuilt).
- `.env*` files. Never commit secrets.

## Keeping Docs in Sync

Update the relevant context file whenever the implementation changes any of
these:

- system architecture or boundaries;
- the storage model, schema or pack format;
- the public API or MCP tool surface;
- code conventions or standards;
- feature scope or behavior;
- tokens, components or copy.

## Before Moving to the Next Unit

1. The current unit works end to end within its scope:
   - pipeline: a clean `uv run lamp all`;
   - API: local `curl` checks, including cache headers;
   - app: the iOS simulator in Light and Dark, and the Kids theme for Kids
     units.
2. No invariant in `architecture.md` was violated.
3. `progress-tracker.md` reflects the completed work.
4. These pass for every package the unit touched:
   - `pnpm turbo typecheck lint test`;
   - `uv run ruff check`, `uv run pytest` (pipeline);
   - `pnpm --filter api eval`, once the eval exists.
5. Commit messages use conventional format and contain no trailers of any kind,
   including `Co-authored-by`, `Signed-off-by`, or AI/tool attribution lines.
   Verify the exact message before committing, then inspect
   `git show -s --format=%B HEAD` before pushing to confirm no trailer was
   added.
