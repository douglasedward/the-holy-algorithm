# Unit 21: Daily ritual (R-01 to R-04) and Your thoughts

Approved 2026-12-19.

## Why

The verse of the day is a card to glance at. The ritual gives it a few quiet
minutes: Read, Reflect, Pray, then "You showed up today." It works offline and
never counts streaks.

## Goals

- **Today card:** "Begin ›" opens the ritual. Once today is done, the card shows
  a check, "Done today" and "Read again".
- **Ritual** (`/ritual`), full screen, no tab bar, with a close button and three
  progress dots:
  - R-01 Read: the verse, its reference and translation. Button: "Continue".
  - R-02 Reflect: the fixed question and an optional private thought. Button:
    "Continue".
  - R-03 Pray: the fixed lines. Button: "Amen".
  - R-04 Done: "You showed up today.", "12 days this month" and "Back to Today".
- **Your thoughts:** a row in the Saved tab, above the collections, opens a list
  of past thoughts, newest first. An entry opens that day's verse and thought,
  to edit or delete.

## Rules

- "Amen" records the day. Closing before it records nothing, and asks first when
  there is an unsaved thought.
- "Read again" uses the verse recorded for the day and shows its thought. It can
  change the thought but never adds a second day.
- A ritual keeps the local date and the verse it opened with, even past midnight
  or after a pack sync.
- The count is the finished days in that date's calendar month.
- No verse available: "Begin ›" is disabled, with the existing message.
- Deleting a thought keeps its day in the count. An empty thought is no thought.
- The list shows only days with a thought, so missed days never show as gaps.
  The Saved row is hidden with no thoughts, while searching, and under "With
  notes".
- Storage: `ritual_days` in `lamp.db` (date, OSIS ID, translation, thought,
  completion time). No verse text. Nothing leaves the device, and thoughts are
  never logged.
- `lamp.db` gets ordered migrations. Existing saves and notes survive.

## Copy (approved)

- Reflect: "What stays with you from this verse?", the placeholder "Write a
  thought, if you like…" and "Only on this iPhone."
- Pray: "Take a quiet moment to pray." and "Bring God whatever this verse stirred
  in you. Your own words are enough."
- Done: "You showed up today.", "1 day this month" / "12 days this month", "Back
  to Today".

The close and delete confirmations are provisional; see Open Questions in
`progress-tracker.md`.

## Non-goals

- Drafted or daily prompts, a `ritual` pack, and any API, pipeline or admin
  change.
- The widget (unit 22), the reminder (unit 23), and streaks of any kind.
- Searching thoughts.

## Approaches

1. **One full-screen route that holds the step** (chosen). Close, state and the
   pinned date live in one place.
2. A route per step. Back gestures come free, but the thought and date must be
   passed along, and closing must unwind several screens.
3. A sheet over Today. Lighter, but it breaks the "full screen, no tab bar" rule.
