# Lamp

## Overview

Lamp is a small Bible data platform with an iPhone app as its flagship client.

**The app.** It finds Bible verses for the moment you're in. On Today the user
answers "How are you today?", either by tapping a moment chip (Anxious,
Grateful, Lonely…) or by typing in their own words ("I lost my job today"). Lamp
answers with a vertical, swipeable feed of verses for that moment, one verse per
screen. Each verse can be saved, annotated, shared as an image, or opened in
context. The app also has:
- a daily ritual;
- a full Bible reader in BSB, KJV and WEB;
- a separate Kids space.

There are no accounts, and everything the user creates stays on the device.

**The platform behind it.** It's a TypeScript and Python backend:
- A Python pipeline turns public-domain Bible text and Holy Algorithm's open topic
  dataset (CC BY 4.0, credited) into one OSIS-keyed verse index.
- That index is published as versioned, CDN-cached data packs.
- A Hono API on Vercel serves the data, plus free-text matching grounded in real
  verses.
- An MCP server lets AI assistants find and quote verses accurately.
- An accuracy eval runs in CI.
- There is a small admin tool for content review, and observability with cost
  tracking.

**Why it exists.** Scripture text should be one validated, versioned artifact
that every surface reads from. Lamp shows that design end to end: a
self-hosted, versioned, CDN-cached data API keyed by stable OSIS IDs, with no
runtime fetches from GitHub or third-party Bible APIs.

## Goals

1. Every verse anywhere in Lamp (app, API, MCP) is exact text from the
   pipeline's validated public-domain sources, addressed by an OSIS ID. Nothing
   is paraphrased or invented, and the CI accuracy eval proves it.
2. Data is served from our own versioned, immutable, CDN-cached packs with
   ETags. Neither the app nor the API depends on third-party services at
   runtime; those are only pipeline inputs.
3. From a cold start, a user reaches their first verse for a moment in under 10
   seconds. Moment chips, the Bible reader, Saved, the ritual and Kids work
   offline.
4. When free text signals a crisis, Lamp shows a local crisis line before any
   verse.
5. The system stays cheap and observable:
   - structured logs, error tracking and alerts;
   - per-request AI cost logging with a budget alarm;
   - no personal data collected.
6. The app is calm: no streaks, no guilt, no accounts, no tracking, and nothing
   competes with the verse.

## Core User Flow

**App:**

1. First run: a short onboarding that can be skipped. It covers familiarity,
   kids, translation and a reminder, and ends on Today.
2. On Today, the user taps a moment chip or types how they feel.
3. Lamp opens the moment feed. Each screen shows one verse with its reference
   and, for new readers, a short plain-language note.
4. The user swipes for more verses. On any verse they can Save, Note, Share as
   an image, or open Context.
5. Saved verses gather in the Saved tab, grouped by moment.
6. Optionally, the user opens the verse of the day for the Read → Reflect → Pray
   ritual, which ends with "You showed up today."

**Content (admin):**

1. The pipeline drafts content: moment verse lists, new-reader notes, context
   copy and Kids explanations.
2. The admin reviews the drafts in the admin tool and approves or edits them.
3. Approving publishes a new immutable data-pack version. The app picks it up
   the next time it's online and keeps working offline with the last pack.

## Features

### Platform (backend)

- **Python pipeline:**
  - ingests BSB, KJV and WEB from `bible.helloao.org`;
  - ingests Holy Algorithm's open dataset (Zenodo v1.0: topics, topic_verses,
    verse_meanings, devotionals);
  - normalizes every reference to an OSIS ID and validates it against the text.
    The dataset keys verses by display strings such as `Proverbs 3:5-6`, so a
    single verse never joins to a range that contains it. OSIS IDs with
    start/end ranges fix that;
  - keeps Psalm superscriptions in their own field (never inside verse 1) and
    marks verses a translation omits (such as Acts 8:37 in BSB) explicitly,
    never as empty text;
  - loads Postgres, builds the app's bundled `bible.db`, and emits versioned
    data packs.
- **Verse index:** Postgres with pgvector embeddings of every verse (all
  translations share OSIS IDs). It powers grounded free-text matching across
  the whole Bible.
- **Data API (Hono on Vercel):**
  - read endpoints for passages, verses, moments and context;
  - a data-pack manifest that is short-cached with an ETag;
  - immutable versioned pack URLs (`Cache-Control: immutable`).
- **Free-text matching (`POST /v1/match`):**
  - hybrid: an OpenAI model labels the text as one of the 10 moments, which
    gives the curated, reviewed list; vector search across the whole Bible adds
    2–3 verses specific to the person's words, scored for fit by the model;
  - crisis comes first from a shared keyword list (on the device and on the
    server), then from OpenAI's free Moderation API (self-harm categories) as a
    second check, never from the matching model;
  - every returned reference is validated against the candidates and the index;
  - the response holds references only, never verse text.
  - People still mostly see reviewed verses.
- **MCP server:** public, read-only and rate-limited, so anyone can connect it
  to ChatGPT or Claude. Tools such as `find_verses_for_moment`,
  `find_verses_for_situation` (the `/v1/match` flow), `get_passage`,
  `lookup_reference` and `check_saying`. They return exact text plus an OSIS ID
  and the translation.
- **Evals in CI:**
  - accuracy gate: Holy Algorithm's Bible Accuracy Set against the MCP/API. CI
    fails if any verse is misquoted, any reference is invented, or any
    saying is misattributed;
  - crisis recall gate: a set of crisis phrasings that must always set
    `crisis: true`. A miss fails CI;
  - matching quality report: a labeled set of sample texts with their
    expected moments, reported on every run; it never fails CI.

  The checks are advisory (decided 2026-12-19): a failure is visible on the
  pull request but doesn't stop a merge or a deploy.
- **Admin tool:** a few server-rendered pages behind a single admin login.
  - Review drafts and edit, approve or reject them, one at a time or in bulk
    by group (for example, all Anxious notes) after a spot-check.
  - Publish a new pack version, with a diff against the current version.
  - Roll back by pointing the manifest at an earlier version; published files
    never change.
  - An audit log of every approve, reject, edit, publish and rollback.
- **Observability:**
  - structured JSON logs and error tracking;
  - uptime and error-rate alerts;
  - per-request token and cost logging with a daily budget alarm, and a hard
    cutoff: over budget, `/v1/match` stops paid model calls and falls back to
    keyword moment matching;
  - server-side aggregate counters only (no identifiers, no text).

### App: Today and moments

- A Today header holding the Kids pill, the Lamp wordmark and Settings, then a
  greeting.
- A verse-of-the-day card with two states: not yet opened, and completed today.
  The verse comes from a 365-entry list by calendar date, so everyone sees the
  same verse on the same day.
- Ten moment chips, in this order: Anxious, Grateful, Lonely, Tired, Grieving,
  Afraid, Angry, Hopeful, Big decision, Joyful.
- A free-text input, with a small note saying what's sent: "What you type is
  sent to find verses and isn't stored."
- A moment feed: vertical paging, a position indicator ("1 of 12") and a
  "Swipe up for more" hint.
- A support card with the user's local crisis line (988 in the US; others from
  a bundled helpline table; findahelpline.com as the fallback). It sits above
  the first verse when free text signals a crisis.
- States: finding verses, offline (typing disabled, chips still work), and no
  match (suggested chips).

### App: verse actions, ritual, Bible, Saved, Settings, Kids, Onboarding

- **Verse actions:**
  - Save, with an amber glow;
  - Note, in a sheet;
  - Share as image, in three styles (Paper, Night, Amber);
  - Context: the whole chapter, opened at the highlighted selection, then
    "About this passage", "Did you know?", related verses, and an "AI-assisted · Reviewed · Sources"
    tag that opens a sources sheet.
- **Daily ritual:** Read, Reflect (an optional private thought), Pray, then Done
  ("You showed up today." and "12 days this month"). The Reflect and Pray lines
  are the same every day. No confetti, no streak.
- **Your thoughts:** past ritual thoughts, newest first, opened from a row in
  Saved. Each opens its day's verse and can be edited or deleted.
- **Home screen widget:** a medium widget showing today's verse of the day with
  its reference and translation, and a quiet "Done today" check once the ritual
  is complete. Tapping it opens today's ritual. It works offline and follows
  Light/Dark.
- **Bible:** Old/New Testament books with search, a chapter grid, and a reader
  with superscript verse numbers. A BSB/KJV/WEB switch, and an inline action bar
  on a selected verse.
- **Saved:** collections by moment, All / With notes, search, collection detail,
  and an empty state.
- **Settings:**
  - Reading: translation, text size, new-reader notes;
  - Reminder;
  - Appearance: System, Light or Dark;
  - Kids space;
  - Privacy: "Everything stays on this iPhone. No account, no tracking.";
  - Sources and credits: BSB, KJV and WEB, and "Topic data: Holy Algorithm
    (holyalgorithm.app), CC BY 4.0";
  - Erase all my data.
- **Kids:**
  - Kids theme and rounded type;
  - six illustrated feeling cards: Happy, Scared, Sad, Angry, Thankful, Lonely
    (simple hand-written SVG scenes in the Kids palette, lightly animated);
  - a kids verse screen with "Read it again";
  - a Grown-ups press-and-hold gate.
- **Onboarding:**
  - O-01 Welcome;
  - O-02 familiarity, which controls the new-reader notes;
  - O-03 kids;
  - O-04 translation;
  - O-05 reminder, with the O-05b iOS permission prompt.

## Scope

### In Scope

- Monorepo (pnpm + Turborepo):
  - `apps/mobile`: the Expo app;
  - `apps/api`: Hono, which also hosts the MCP server and the admin pages;
  - `packages/shared`: types, OSIS references, zod schemas;
  - `pipeline/`: Python, managed with uv.
- BSB, KJV and WEB (all public domain).
- Holy Algorithm open topic data (CC BY 4.0) with visible credit.
- Postgres (Neon) with pgvector, versioned data packs on the Vercel CDN, and the
  Hono API on Vercel Functions.
- The MCP server, and the accuracy eval in CI.
- The admin review tool, and publishing.
- Observability, cost tracking and server-side aggregate counters.
- The full iPhone app as specced: Light, Dark and Kids themes, accessibility
  (Dynamic Type, VoiceOver, Reduce Motion, WCAG AA).

### Out of Scope

- Accounts, sign-in, sync, cloud backup, and personal data of any kind.
- App analytics SDKs, and any client-side event tracking.
- An Android release. The code stays cross-platform; only iPhone is designed and
  tested.
- Paid features. The backend structure should not block them later.
- Backlog for later:
  - Kids illustrated Bible stories (Noah, David, Jonah);
  - reading plans;
  - other widget sizes (small, large, lock screen);
  - audio reading;
  - Reina-Valera 1909 (Spanish).

## Success Criteria

1. The pipeline runs from a clean checkout with one command and produces:
   - Postgres tables;
   - `bible.db`;
   - a versioned pack set.
   Every reference in every dataset resolves to an OSIS verse in all three
   translations. Unresolvable references are reported, not silently dropped.
2. The data API serves a passage with correct `ETag` and `Cache-Control`.
   Versioned pack URLs are immutable, and a second request is a CDN hit or a
   `304`.
3. The accuracy eval runs in CI against the Bible Accuracy Set with zero
   misquotes and zero invented references. A deliberately broken quote fails
   the build.
4. Tapping "Anxious" in the app opens 12 verses. The user can swipe them all,
   save one, and find it in Saved after a restart, with airplane mode on.
5. Typing "I lost my job today and I'm scared about money" returns relevant
   verses within a few seconds. Typing a crisis phrase shows the local crisis
   line above Psalm 34:18.
6. Approving a draft in the admin tool publishes a new pack version, and the app
   shows the change after its next sync.
7. Logs, error tracking and alerts work end to end. Every `/v1/match` call logs
   its tokens and cost with no user text, and a test budget alarm fires.
8. Dark re-themes every screen with no contrast failures, and the Kids space
   always uses the Kids theme.
