# CI scope: design

Date: 2026-12-18. Status: approved and built.

**Changed on 2026-12-19:** the checks stay advisory. Goal 3 and "Blocking merges
and deploys" below were not adopted: there is no ruleset on `main` and no Vercel
Deployment Checks.

## Why

CI should go red on a pull request only because of something in that pull
request. Today it breaks that rule, and a red CI doesn't stop a deploy.

- The eval step downloads the Bible text from helloao on every run. All 5
  failures in the last 25 runs came from helloao changing a file (WEB, then
  BSB). None came from our code.
- helloao lets caches keep a file for up to a day, so the same pin can fail,
  pass and fail again within hours.
- `main` has no branch protection, and Vercel deployed both `main` commits whose
  CI had failed. The spec says a misquote or a missed crisis phrase fails the
  deploy.
- helloao no longer serves the BSB file that `bible.db` was built from, so a
  clean clone can't rebuild it.

## Goals

1. Pull request checks never contact helloao or Zenodo.
2. The evals run on text built by the real pipeline from the pinned sources.
3. A red required check blocks the merge and the production deploy.
4. A clean clone can rebuild the text in `bible.db`.
5. An upstream change is reported within a week without stopping other work.

## Non-goals

- Re-pinning BSB. That is a separate review of the new text.
- Calling paid APIs, publishing packs or touching production data from CI.
- Building the iOS app in CI.
- Reporting which verses changed upstream. The scheduled job only says that a
  file changed.

## Approaches

1. **Commit the pinned source files, compressed. Chosen.** CI runs the real
   pipeline offline, and a re-pin is one pull request holding the new hash, the
   source file and `bible.db`. It costs about 1.6 MB of git history per
   re-pinned translation.
2. **Run the evals from the committed `bible.db`.** No new files, but it needs a
   second loader, skips the pipeline, and leaves a clean clone unable to rebuild
   the text.
3. **Keep the source files in a GitHub Release.** Git stays smaller, but every
   re-pin gains a separate upload, so the hash and the file can get out of step.

## Design

### Pinned sources in the repo

- `pipeline/sources/` holds the three helloao files, gzipped (4.7 MB in total),
  and the four Holy Algorithm CSVs. A short README there records where each file
  came from and the CC BY 4.0 credit.
- The BSB file comes from the local `pipeline/.cache/`, whose SHA-256 matches
  the pin.
- The pins in `lamp/sources.py` don't change. They are still the SHA-256 of the
  uncompressed bytes.
- `lamp ingest` fills `pipeline/.cache/` from `pipeline/sources/` and checks each
  hash. It no longer uses the network. A missing or mismatched file fails the
  run and names the file.

### Pull request and `main` checks

There are three jobs, all required:

| Job | What it runs |
| --- | --- |
| TypeScript | Biome, typecheck, lint, tests, the API build and its import check, the migration check |
| Pipeline | ruff, mypy, pytest |
| Evals (new) | migrate an empty database, then ingest, normalize, validate and load; check `bible.db`; run the accuracy and crisis gates |

- The Evals job runs the migrations itself. Today the eval step relies on the API
  tests having migrated the same database.
- A missing eval fixture fails the job. The current "deferred" path, which exits
  green, is removed.
- The matching quality report still prints and never blocks.
- The `bible.db` check compares its schema version and every row with the
  pipeline output, and never writes the file. It doesn't compare bytes, because
  SQLite stores its own library version in the file header.

### Blocking merges and deploys

- A GitHub ruleset on `main` requires a pull request and the three checks. It
  requires no approvals, because the project has one maintainer.
- Vercel Deployment Checks hold each production deployment until the same three
  checks pass on that commit.
- If the Vercel plan doesn't include Deployment Checks, the ruleset also requires
  branches to be up to date before merging, so what lands on `main` has already
  been tested.
- These are account settings, not code. They are turned on after the new jobs
  have passed once on `main`, with the maintainer's go-ahead.

### Scheduled upstream check

- A new command, `lamp check-upstream`, downloads every source and compares its
  hash with the pin. It and the workflow that runs it are the only things that
  contact helloao or Zenodo.
- A separate workflow runs it every Monday, and on demand.
- When something changed, it opens one GitHub issue listing each changed file
  with its pinned and new hashes. If that issue is already open, it updates it.
- The run is green when it finds a change and red only when it can't check, for
  example when helloao is down.
- Only this workflow gets `issues: write`.
- The command keeps the changed files under `pipeline/.cache/upstream/`, so a
  re-pin starts from the exact bytes that were reviewed.

## Order of work

1. One pull request from `main`: the sources, the offline `ingest`, the `bible.db`
   check, the Evals job, the scheduled check, tests and docs.
2. Turn on the ruleset and Deployment Checks.
3. Update PR #21 from `main`. Its CI should then pass without a BSB re-pin.
4. Review the new BSB text as its own unit.

## How we'll know it works

- The pipeline steps and evals pass with upstream access disabled in a test.
- Changing one verse in a copy of `bible.db` fails the `bible.db` check.
- A deliberately broken quote fails the Evals job.
- Removing an eval fixture fails the Evals job.
- `lamp check-upstream` reports today's BSB change, and a second run updates the
  same issue.
- A pull request with a failing check can't be merged.

## Docs to update

- `context/architecture.md`: the build-time diagram, the CI row, the `pipeline/`
  boundary.
- `context/code-standards.md`: where pinned sources live, and the eval rule that
  defers when fixtures are missing.
- `context/progress-tracker.md`: this unit, and the unit 11 decision it replaces.
- `CLAUDE.md`: the new command.

## Left to the builder

- Names and structure inside `pipeline/lamp/`.
- How the `bible.db` check is exposed (a flag or its own command).
- The wording of the GitHub issue.
