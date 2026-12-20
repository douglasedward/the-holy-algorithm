# UI Context

This file is the design source: tokens, type, components and layout. Screens
are built directly in the app; there are no design mockups.

## Theme

The look is calm and editorial, like good paper and ink, never like a social
network. The verse is the hero: the chrome stays quiet, there's generous white
space, and one amber accent is used sparingly.

There are three themes with identical token names:
- **light**: cream paper. This is the default.
- **dark**: warm near-black, following the system or the Appearance setting.
- **kids**: light only, brighter, used only inside the Kids space.

Rules:
- No gradients behind text.
- No glassmorphism or blur.
- No stock photos.
- No emoji in the adult UI.

## Colors

Tokens live in `src/theme/tokens.ts` as `colors.light`, `colors.dark` and
`colors.kids`, read through `useTheme()`. No hex values outside that file.

| Token            | Light     | Dark      | Kids      | Use |
| ---------------- | --------- | --------- | --------- | --- |
| `bg.canvas`      | `#F7F3EC` | `#14120F` | `#FFF8EC` | Screen background |
| `bg.surface`     | `#FFFDF8` | `#1E1B17` | `#FFFFFF` | Cards, sheets, inputs |
| `bg.sunken`      | `#EFE9DF` | `#0F0D0B` | `#FFEFD6` | Search fields, segmented track, skeletons |
| `text.primary`   | `#1C1A17` | `#F2EDE4` | `#2A2238` | Body text, verse text |
| `text.secondary` | `#6B645A` | `#A39C90` | `#6A5F7A` | Helper text, references, inactive tabs |
| `text.tertiary`  | `#766E63` | `#8B8275` | `#796E8B` | Least important text. **Only on `bg.canvas` or `bg.surface`**, never on sunken or soft |
| `border.subtle`  | `#E6DFD3` | `#2C2822` | `#F1E3CC` | Hairlines, card borders |
| `accent.default` | `#C98A1E` | `#E8A33D` | `#FFC845` | Fills only: primary button, selected chip |
| `accent.strong`  | `#B47B1B` | `#E8A33D` | `#B78100` | Amber icons and active states (active tab icon, saved bookmark, toggle on) |
| `accent.soft`    | `#F3E3C2` | `#3A2C14` | `#FFE9A8` | Highlighted verses in Context, notes card |
| `accent.on`      | `#1C1A17` | `#14120F` | `#2A2238` | Text and icons on `accent.default` |
| `support.bg`     | `#EEF3F7` | `#1A2229` | n/a       | Support (crisis) card |
| `support.text`   | `#1F3A52` | `#CFE0EE` | n/a       | Support card text and buttons |
| `danger.text`    | `#B42318` | `#FF8A80` | `#B42318` | "Erase all my data" only |
| `elevation.shadow` | 8% black | none    | 8% `#2A2238` | Sheets and floating cards |
| `elevation.stroke` | none   | `#2C2822` (1 px) | none | Dark replaces the shadow with a hairline |

Kids palette, Kids theme only:

| Token        | Hex       |
| ------------ | --------- |
| `kids.sun`   | `#FFC845` |
| `kids.coral` | `#FF7A59` |
| `kids.sky`   | `#5AB8F0` |
| `kids.leaf`  | `#6CC57C` |
| `kids.lilac` | `#B69CF2` |

Accent rules:
- Amber is "the light of the lamp". It appears only on the primary button, the
  selected chip, the active tab icon and the saved state.
- Body text never uses the accent.
- Small amber text fails AA, so the active tab label is `text.primary` and only
  its icon is amber.

Contrast (WCAG AA): every pair above passes in all three themes. Re-check if
you add a token. Two tokens changed from the original brief to pass:
- `text.tertiary` was `#9A9286`, `#6F685E` and `#9C93AA`;
- `accent.strong` was added, because light `#C98A1E` is only 2.66:1 on paper.

## Typography

| Style            | Font                               | Size / line height | Use |
| ---------------- | ---------------------------------- | ------------------ | --- |
| `verse.xl`       | Newsreader Regular                 | 32 / 42 | Feed verses of 120 characters or fewer |
| `verse.lg`       | Newsreader Regular                 | 26 / 36 | Longer feed verses |
| `verse.md`       | Newsreader Regular                 | 19 / 30 | Chapter reading, ritual, verse-of-the-day excerpt |
| `verse.ref`      | SF Pro Semibold, +0.4 tracking, uppercase | 13 / 16 | "PHILIPPIANS 4:6 · BSB", eyebrows |
| `display`        | Newsreader Medium                  | 34 / 40 | Screen titles ("How are you today?", large titles) |
| `title`          | SF Pro Semibold                    | 22 / 28 | Section titles |
| `body`           | SF Pro Regular                     | 17 / 24 | UI text |
| `bodyStrong`     | SF Pro Semibold                    | 17 / 24 | Buttons (L), row titles |
| `callout`        | SF Pro Regular                     | 15 / 21 | Helper text, notes |
| `calloutStrong`  | SF Pro Semibold                    | 15 / 21 | Chip labels, buttons (M) |
| `caption`        | SF Pro Medium                      | 12 / 16 | Tab labels, action labels, the "AI-assisted" tag |
| `kids.verse`     | SF Pro Rounded Semibold            | 28 / 36 | Kids verse |
| `kids.label`     | SF Pro Rounded Bold                | 20 / 24 | Kids feeling cards |
| `kids.body`      | SF Pro Rounded Medium              | 17 / 24 | Kids explanation line |

Font sources:
- **Newsreader**: load it with `@expo-google-fonts/newsreader`.
- **SF Pro**: the iOS system font, so leave `fontFamily` unset.
- **SF Pro Rounded**: use `fontFamily: 'ui-rounded'`. Verify it on a device,
  and fall back to the system font if it's unsupported.

All text scales with Dynamic Type: use `allowFontScaling`, and never fixed-height
text containers.

## Spacing, Radius, Elevation

- **Spacing** (`space`): 4, 8, 12, 16, 20, 24, 32, 40, 56. The screen side margin
  is 20.
- **Radius**:

  | Token  | Value | Use |
  | ------ | ----- | --- |
  | `sm`   | 8     | Segments, small chips inside controls |
  | `md`   | 12    | Search field, segmented track, grouped lists |
  | `lg`   | 20    | Cards, moment input, support card |
  | `xl`   | 28    | Sheet top corners |
  | `pill` | 999   | Buttons, chips, Kids pill |

  Kids uses `lg` and `xl` everywhere.
- **Elevation**: one soft shadow for sheets and floating cards (y 8, blur 24, 8%
  black). In Dark, use the 1 px `elevation.stroke` instead.

## Components

Build these in `src/components/`. They take props only and use theme tokens.

- **Status and safe areas**: use `react-native-safe-area-context`. The design
  assumes 59 pt top and 34 pt bottom (iPhone 16 Pro, 393 × 852).
- **TabBar**: Today (`sun.horizon`), Bible (`book`), Saved (`bookmark`).
  - Active: `accent.strong` icon, `text.primary` caption.
  - Inactive: `text.secondary`.
  - Opaque `bg.canvas` with a hairline top border.
- **TopBar**: variants Today header, Inline back, Large title and Close.
  - The Today header is Kids pill (left), lamp glyph and "Lamp" wordmark in
    Newsreader Medium 22 (center), gear (right).
  - Inline back takes an optional trailing label, such as "1 of 12".
- **MomentChip**: Default, Selected (amber fill, `accent.on` text), Pressed. 45 pt
  tall, pill, `calloutStrong`. Optional leading glyph.
- **MomentInput**: Empty, Typing, Submitting, Offline-disabled.
  - Placeholder: "Or tell me in your own words…".
  - The 44 pt send button is amber when there is text.
  - Offline helper: "Typing needs a connection. Moments still work offline."
  - Privacy note, always shown under the field as `caption` in `text.secondary`
    with a small `info.circle` glyph: "What you type is sent to find verses and
    isn't stored." Tapping it opens Settings › Privacy.
- **VerseCard**: a full-screen verse with its reference and translation.
  - `verse.xl` for verses of 120 characters or fewer, `verse.lg` above that.
  - An optional "For new readers" note: a caption label plus callout text, with a
    2 px `accent.default` rule on the left.
- **ActionRail**: Save, Note, Share, Context.
  - Each action is a 44 pt target with a caption label.
  - Save active: a filled amber bookmark and the label "Saved".
  - Note active: an amber dot.
  - Context shows only when reviewed context covers the verse.
  - **The rail sits at the bottom, below the verse, not on the right edge.** A
    right rail would narrow the verse to about 290 pt and make long verses wrap
    far more. A bottom row keeps the verse full width, stays in thumb reach, and
    carries labels for new readers.
- **VerseOfTheDayCard**: Not yet opened ("Read · Reflect · Pray", "Begin ›") and
  Completed today (check + "Done today", "Read again").
- **RitualStep**:
  - close button, progress dots (3) and centered content;
  - one full-width primary button: "Continue", then "Amen" on step 3;
  - no tab bar;
  - Reflect: "What stays with you from this verse?", with a ThoughtInput;
  - Pray: "Take a quiet moment to pray." and "Bring God whatever this verse
    stirred in you. Your own words are enough.";
  - Done: "You showed up today.", "12 days this month" ("1 day this month") and
    "Back to Today";
  - steps change with a 200 ms crossfade.
- **ThoughtInput**: a multiline field, "Write a thought, if you like…", with
  "Only on this iPhone." under it.
- **ThoughtsRow** and **Your thoughts**: the Saved row shows a count and is hidden
  with no thoughts, while searching and under With notes. The list shows the
  date, the reference with its translation, and the thought. An entry opens as a
  sheet with the verse, Save / Cancel and "Delete thought".
- **SupportCard**: on `support.bg`, a heading, one line of text, a filled
  `support.text` call button and an outlined text button, plus a dismiss
  control.
  - The line comes from the `helplines` pack by device region
    (`expo-localization`). In the US: "Call 988" and "Text 988". Where a region
    has no text line, only the call button shows. With no regional entry, show
    one button: "Find a helpline" (findahelpline.com).
  - Heading: "You don't have to carry this alone".
  - Text: "If you're thinking about ending your life or are in danger, you can
    reach someone now, any time."
  - No red, no warning icons.
- **NoteSheet**: a bottom sheet with a verse excerpt, a multiline field, and
  Save / Cancel.
- **ShareSheet**: a preview of the share image, three styles (Paper, Night,
  Amber), and the iOS share button.
- **ContextSection**:
  - an "About this passage" block, a "Did you know?" card (only when there is
    one) and related-verse rows (a tap opens the reader);
  - the tag "AI-assisted · Reviewed · Sources", which opens the sources sheet.
- **SourcesSheet** (T-09), title "Sources":
  - "About these notes": "Drafted with AI and reviewed by a person before
    publishing. They don't cite outside sources.";
  - "Bible text": each translation's name and code, then "All public domain.";
  - "Topic data": the credit line from the sources pack.
- **CollectionCard**: the moment name, a count and the first verse excerpt.
- **ListRow**: Toggle, Value + chevron, Destructive (`danger.text`). It sits in an
  inset grouped list (`bg.surface`, radius `md`).
- **SegmentedControl**: 2 or 3 options, 44 pt. The selected segment uses
  `bg.surface` plus elevation. The translation switch is BSB / KJV / WEB.
- **Button**:
  - Styles:
    - Primary: `accent.default` fill, `accent.on` text.
    - Secondary: `bg.surface` fill, `border.subtle` border.
    - Tertiary: text only.
  - Sizes: L (56 pt, `bodyStrong`) and M (45 pt, `calloutStrong`).
  - Disabled is 40% opacity. Loading shows a spinner in place of the label.
- **EmptyState**: an illustration slot, a title, body text and an optional
  button.
- **Skeleton**: shimmer blocks on `bg.sunken`, for the verse and for lists.
- **Toggle**: the track is `accent.strong` when on and `border.subtle` when off.
- **ProgressDots**: 8 pt dots. The active dot is 20 pt wide in `accent.strong`;
  inactive dots are `text.tertiary` at 35%.
- **KidsFeelingCard**: a large rounded card with an illustration and a label, in
  one color per feeling:
  - Happy: sun;
  - Scared: sky;
  - Sad: lilac;
  - Angry: coral;
  - Thankful: leaf;
  - Lonely: sun.
- **KidsVerseCard**: an illustration (top half), the verse, a one-line
  explanation and "Read it again".
- **GrownupsHoldButton**: press and hold with a progress ring, labeled "Hold to go
  back".
- **Home screen widget** (SwiftUI, medium size only):
  - `bg.canvas` background in Light or Dark, following the system;
  - the verse in Newsreader (truncated with an ellipsis if it's too long), then
    the `verse.ref` line, for example "PSALM 119:105 · BSB";
  - after the ritual, a small `checkmark` in `accent.strong` with "Done today"
    in `text.secondary`;
  - no streaks, counts or amber text;
  - a tap opens today's ritual.

Illustrations (Kids): simple, flat, warm vector shapes in the Kids palette:
- friendly round characters and objects, such as a sun, a small lamb, a lantern
  and clouds;
- abstract enough to stay respectful;
- never stock photos.

## Layout Patterns

- **Screen**: `bg.canvas`, 20 pt side margins, safe areas respected. Content
  scrolls; nothing uses fixed heights for text.
- **Tabs**: Today, Bible and Saved show the tab bar. The feed, ritual,
  onboarding and Kids are full screen without it.
- **Moment feed**: a vertical pager, one verse per page (a paging `FlatList` or
  a pager).
  - Top bar: back chevron, moment title, "n of 12".
  - The verse is centered with 32 pt side margins.
  - The action rail and the "Swipe up for more" hint sit at the bottom. Hide the
    hint after the first swipe.
- **Context** (T-08): full screen with an inline back bar. The whole chapter in
  the current translation, opened at the selection, which sits on `accent.soft`.
  The ContextSection follows the chapter.
- **Sheets**: native-style bottom sheets with a grabber, `xl` top corners,
  `bg.surface`, and a scrim (28% ink in light, 55% black in dark).
- **Today**, from top to bottom: header, greeting, verse-of-the-day card,
  "How are you today?" (`display`), a wrapping chip grid, the moment input.
- **Settings**: inset grouped lists with section labels (Reading, Reminder,
  Appearance, Kids, Privacy) and the destructive row last.

## Icons

Use SF Symbols through `expo-symbols` (`SymbolView`), with the weight matched to
a thin line look. Size is 24 pt in a 44 pt touch target. Color is
`text.primary` or `text.secondary`; amber (`accent.strong`) only for active and
saved states.

| Use      | Symbol |
| -------- | ------ |
| Today    | `sun.horizon` |
| Bible    | `book` |
| Saved    | `bookmark` / `bookmark.fill` |
| Settings | `gearshape` |
| Back, forward | `chevron.left` / `chevron.right` |
| Swipe hint | `chevron.up` |
| Close    | `xmark` |
| Send     | `arrow.up` |
| Note     | `square.and.pencil` |
| Share    | `square.and.arrow.up` |
| Context  | `text.book.closed` |
| Search   | `magnifyingglass` |
| Done     | `checkmark` |
| Call     | `phone` |
| Text     | `message` |
| Offline  | `wifi.slash` |
| Info     | `info.circle` |
| Reminder | `bell` |

The lamp glyph is a custom SVG (`react-native-svg`), on a 24 × 24 viewBox with a
1.5 stroke:
- `M15.6 2.75c1.15 1.35 1.75 2.5 1.75 3.45a1.75 1.75 0 0 1-3.5 0c0-.95.6-2.1 1.75-3.45Z`
- `M2.75 13.75c0-.7.55-1.25 1.25-1.25h8.75l3.4-2.25h2.6c.55 0 .8.7.35 1.05L16 13.9c-.7 2.75-3.15 4.6-6.5 4.6s-6.75-1.6-6.75-4.75Z`
- `M7.5 21.25h5`

## Motion

- Feed: vertical paging with a gentle spring and no overshoot past one card.
- Save: a brief amber glow on the bookmark (`accent.strong`, about 240 ms
  ease-out), then it settles to filled.
- Kids: illustrations idle with small loops (sway, blink, float, 3–5 s). Feeling
  cards scale 0.96 → 1 on press.
- Reduce Motion: replace movement with a 200 ms crossfade, and stop the idle
  loops.

## Copy and Content Rules

- The voice is warm, plain and short. Never preachy, never clinical.
- Sentence case everywhere except `verse.ref`.
- Speak gently and use "you". Avoid exclamation marks, except sparingly in Kids.
- The verse reference and translation label are always visible.
- Verse text is never typed by hand; it always comes from `bible.db`.
- Translations: BSB (default), KJV and WEB. The label always shows the short
  code next to the reference, for example "Philippians 4:6–7 · BSB".
- The Settings privacy line stays "Everything stays on this iPhone. No account,
  no tracking." Free text is the one exception, disclosed by the note under the
  input and in Settings › Privacy.
- Sources and credits list BSB, KJV, WEB and "Topic data: Holy Algorithm
  (holyalgorithm.app), CC BY 4.0".
- Context content (T-08) must be factual and modest.
