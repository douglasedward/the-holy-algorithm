# Unit 20: Context (T-08) and Sources sheet (T-09)

Approved 2026-12-19.

## Why

A verse in the feed or the reader stands alone. Context shows where it sits and
what it's about, offline, from reviewed content.

## Goals

- **Context action** in `VerseActions`, after Share, in the feed and the reader.
  It is hidden when no reviewed context covers the verse.
- **T-08 Context**, a full screen, from top to bottom:
  - an inline back bar titled "Context";
  - the whole chapter in the current translation, opened at the selection, with
    the selected verses on `accent.soft`. Its label is the chapter reference and
    the translation;
  - "About this passage";
  - "Did you know?", only when the entry has one;
  - "Related verses": reference, translation and text. A tap opens the reader at
    the verse, as in Saved;
  - the "AI-assisted · Reviewed · Sources" tag, which opens T-09.
- **T-09 Sources**, a sheet route, with the copy below.

## Rules

- **Matching:** the entry whose reference equals the selection; otherwise the
  smallest entry that contains it (`contains` in `@lamp/shared/refs`);
  otherwise none.
- **Passage:** every chapter the selection touches. A selection that crosses a
  chapter boundary shows both chapters. Omitted verses stay marked, and a
  superscription stays in its own field.
- **Data:** `PacksProvider` also reads the cached `context` and `sources` packs.
  A legacy four-file pack has no context, so the action is hidden.

## Sources copy (approved)

- Title: "Sources"
- "About these notes": "Drafted with AI and reviewed by a person before
  publishing. They don't cite outside sources."
- "Bible text": each translation's name and code from the sources pack, then
  "All public domain."
- "Topic data": each dataset's `credit` line from the sources pack.

The second sentence is there because `lamp draft context` sends the model the
verse text and candidate references only, so nothing in the copy is cited.

## Non-goals

- API, pack, pipeline, admin or content changes.
- Settings › Sources and credits (unit 24).

## Approaches

1. **Whole chapter, opened at the selection** (chosen by the user). Full setting,
   no new data; the notes sit below a long read.
2. A window of 5 verses either side. Shorter, but cuts passages arbitrarily.
3. Reviewed passage bounds in the pack. The best passages, but it needs schema,
   drafting and admin work, and another content review.
