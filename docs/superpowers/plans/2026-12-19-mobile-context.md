# Unit 20: Context Implementation Plan

**Goal:** A reader can open any reviewed verse in its chapter, with its context notes and their sources, offline.

**Architecture:** Two more cached packs go through `PacksProvider`. A pure matcher in `src/data/context.ts` decides whether a verse has context; `VerseActions` and the Context screen both use it. Routes stay thin; the screens live in `src/features/context/`.

**Tech Stack:** Expo Router, expo-sqlite, `@lamp/shared/refs`, jest-expo. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-19-mobile-context-design.md`

## Global Constraints

- Mobile only. Protected files stay untouched (`bible.db`, `assets/packs/`, `tokens.ts` colors).
- Theme tokens only. References only through `@lamp/shared/refs`. SQLite only in `src/data/`.
- Verse text in tests comes from `fixtures/api/bible-sample.json`.
- The Sources copy is verbatim from the spec.
- No commits until the user asks.

## Review Focus

1. A single verse selected in the reader, inside a range entry: it gets that entry's context (Task 1).
2. Two overlapping entries that don't nest: the shorter one wins (Task 1).
3. A legacy pack, or no pack: no Context action and no crash (Tasks 1, 3).
4. A malformed reference in a deep link: an unavailable message, not a crash (Task 2).
5. Text size changes while reading: the screen doesn't jump back to the selection (Task 2).

## Tasks

### Task 1: Data

**Files:** create `src/data/context.ts`; modify `src/data/PacksProvider.tsx`, `src/data/bible.ts`. Tests beside them in `src/data/__tests__/`.

**Produces:**
- `type ContextEntry = ContextPack['contexts'][number]`
- `parseVerseRef(osis: string): Ref | null`: null for malformed IDs and chapters
- `findContextEntry(pack: Pick<ContextPack, 'contexts'> | null, osis: string): ContextEntry | null`
- `getChapters(db, translation, osis): BibleChapter[]` and `useBibleChapters(translation, osis: string | null)`
- `packs.context: ContextPack | null` and `packs.sources: SourcesPack | null`

- [ ] Failing tests: exact match wins over a wider entry; containment; overlap picks the shorter; no match, null pack and malformed ID give null; `getChapters` returns one chapter, or both for a cross-chapter range; the provider reads five packs before syncing
- [ ] Implement, then `pnpm --filter @lamp/mobile test`

### Task 2: Screens

**Files:** create `src/features/context/ContextScreen.tsx`, `src/features/context/SourcesSheet.tsx`, `src/app/context/[osis].tsx`, `src/app/context/sources.tsx`; modify `src/app/_layout.tsx` (Sources is a `formSheet`). Tests in `src/features/context/__tests__/`.

**Produces:** `ContextScreen({ osis, translation })`, `SourcesSheet()`, and the routes `/context/[osis]?translation=` and `/context/sources`.

- [ ] Failing tests: the whole chapter with only the selection marked `selected` on `accentSoft`; about, did-you-know and related rows; did-you-know absent when missing; a related tap opens the reader; the tag opens Sources; it scrolls to the selection once; a malformed ID shows the unavailable message; the exact Sources copy and pack credits
- [ ] Implement, then run the tests

### Task 3: Context action

**Files:** modify `src/components/VerseActions.tsx`; test `src/components/__tests__/VerseActions.test.tsx`.

- [ ] Failing tests: the action opens `/context/[osis]` with the translation; it is absent with no matching entry and with no pack
- [ ] Implement, then run the tests

### Task 4: Docs and verification

- [ ] Update `architecture.md`, `project-overview.md`, `ui-context.md` and `progress-tracker.md`
- [ ] `pnpm turbo typecheck lint test`, `pnpm exec biome ci .`, and an iOS bundle export
- [ ] List the simulator checks (Light and Dark) for the user
