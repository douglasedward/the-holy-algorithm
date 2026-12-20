# Unit 21: Daily Ritual Implementation Plan

**Goal:** A person can finish the Read, Reflect, Pray ritual offline, see today marked done, and come back to the thoughts they wrote.

**Architecture:** `lamp.db` gets ordered migrations and a `ritual_days` table. `src/data/ritual.ts` owns every read and write, with subscriptions like `user.ts`. One `/ritual` route holds the step; two more routes list and edit past thoughts.

**Tech Stack:** Expo Router, expo-sqlite, Reanimated, jest-expo. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-19-mobile-ritual-design.md`

## Global Constraints

- Mobile only. Protected files stay untouched (`bible.db`, `assets/packs/`, `tokens.ts` colors).
- Theme tokens only. References only through `@lamp/shared/refs`. SQLite only in `src/data/`.
- Verse text in tests comes from `fixtures/api/bible-sample.json`.
- The approved copy is verbatim from the spec. No streak or guilt copy.
- Every verse shows its reference and translation.
- No commits until the user asks.

## Review Focus

1. A device already on version 1 with saves and notes: they survive the migration (Task 1).
2. A ritual open across midnight or a pack sync: it keeps its date and verse (Task 2).
3. "Read again", even twice: the count stays the same and the thought is prefilled (Tasks 1, 2).
4. Closing with an unsaved thought: it asks before discarding (Task 2).
5. A malformed or unknown date in a thought link: an unavailable message, not a crash (Task 4).

## Tasks

### Task 1: Data

**Files:** create `src/data/migrations.ts`, `src/data/ritual.ts`, `src/testing/sqlite.ts` (a real in-memory SQLite through `node:sqlite`); modify `src/data/user.ts`, `src/data/today.ts`. Tests in `src/data/__tests__/`.

**Produces:**
- `migrateUserDatabase(db: SQLiteDatabase): void`: applies each version above `MAX(version)`, one transaction each
- `localDateKey(date: Date): string` (`2026-12-19`), in `today.ts`
- `type RitualDay = { date: string; osis: string; translation: Translation; thought: string | null; completedAt: number }`
- `getRitualDay(db, date)`, `completeRitual(db, { date, osis, translation, thought })`, `setRitualThought(db, date, thought)`, `getRitualThoughts(db)`, `countRitualDays(db, date)`
- `useRitualDay(date): RitualDay | null`, `useRitualThoughts(): RitualDay[]`

- [ ] Failing tests: a new database reaches version 2; a version 1 database keeps its rows; a second run changes nothing; a failed migration leaves the version unchanged; completing twice keeps one day and its first `completedAt`; the count covers only that month; blank thoughts become null; deleting a thought keeps the day; thoughts list newest first
- [ ] Implement, then `pnpm --filter @lamp/mobile test`

### Task 2: Ritual

**Files:** create `src/components/ProgressDots.tsx`, `src/features/ritual/RitualScreen.tsx`, `src/app/ritual/index.tsx`; modify `src/app/_layout.tsx` (`fullScreenModal`, gesture off so closing always goes through the button).

**Produces:** `RitualScreen()`, `ProgressDots({ count, current })`.

- [ ] Failing tests: the four steps show the exact copy; "Amen" records the pinned date, verse and trimmed thought; closing early records nothing; closing with a thought asks first; a date change and a new pack verse mid-ritual don't change what is recorded; "Read again" uses the recorded verse and thought; no verse shows the unavailable message; "1 day" and "12 days"
- [ ] Implement, then run the tests

### Task 3: Today card

**Files:** modify `src/features/today/TodayScreen.tsx` and its test.

- [ ] Failing tests: "Begin ›" opens `/ritual`; it is disabled with no verse; a finished day shows "Done today" and "Read again", with the recorded verse
- [ ] Implement, then run the tests

### Task 4: Your thoughts

**Files:** create `src/features/ritual/ThoughtsRow.tsx`, `ThoughtsScreen.tsx`, `ThoughtScreen.tsx`, `src/app/ritual/thoughts.tsx`, `src/app/ritual/thought/[date].tsx`; modify `src/app/(tabs)/saved.tsx`, `src/app/_layout.tsx`.

- [ ] Failing tests: the row is hidden with no thoughts and shows the count otherwise; the list shows date, reference, translation and thought; an entry opens its day; Save updates the thought; Delete asks, then clears only the thought; an unknown date shows the unavailable message
- [ ] Implement, then run the tests

### Task 5: Docs and verification

- [ ] Update `architecture.md`, `code-standards.md`, `project-overview.md`, `ui-context.md` and `progress-tracker.md`
- [ ] `pnpm turbo typecheck lint test`, `pnpm exec biome ci .`, and an iOS bundle export
- [ ] Invariant review, then list the simulator checks (Light and Dark) for the user
