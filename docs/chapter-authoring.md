# Chapter teaching and recording operations

Implemented 30 December 2026 for the existing Class 9 catalog. The pipeline reads a complete pinned chapter, prepares an ordered topic plan, checks page/objective coverage, and authors developed explanations with subject-specific visuals. Shared scripts contain no student names or personal doubts.

## Learner flow

Choose a textbook/chapter and **Begin lesson**. The teacher prepares the outline and selected subtopic. Topics normally have eight scenes: introduction, explanations, a worked example or literary interpretation, application, reflection and recap. Graded quizzes remain available through study tools; old scene checks still work. An active older class can select **Teach the complete chapter**.

The topic menu supports direct access. Unprepared topics are prepared when opened; failures stop after bounded revisions and can be retried. Each topic saves its own position. Ordinary playback stays fitted; Reading view exposes the full explanation. Live caption excerpts advance approximately with audio progress, without claiming word alignment.

Typed and spoken doubts pause the chapter. An answer appears over the current board; **Open scratchboard** provides more space. **Resume lesson** restores the original cursor/state. Follow-ups and reload preserve the doubt branch. Microphone recognition pauses during teacher speech.

**Recorded lectures** lists published chapter playlists with actual durations, captions and saved progress. **Ask a doubt** carries the video scene/timestamp into a private live class. Returning restores that recording. Watched intervals are separate from playback position and mastery; seeking does not mark skipped content as watched.

## Visual catalog

`shared/visual-catalog.mjs` holds subject/context policies; `server/visual-schema.mjs` defines validated data. Renderers support equations, flows, comparisons, timelines, vocabulary, story cards, geometry, plots, original scenery illustrations, and approved images. Existing reflection/coordinate renderers remain available for relevant doubts and saved lessons. Selectable board items/points retain exact scene/object context.

Geometry is fitted proportionally by application code. Numeric equalities in worked steps pass a bounded arithmetic parser; it is not a complete symbolic proof checker. Independent model checks assess factual correctness and coverage. These checks do not establish teacher review or measured learning effectiveness.

Reviewed images are registered in `curriculum/visual-assets.json`, bound to a book revision and PDF pages. Records retain identity, attribution, provenance/usage and review status. A textbook asset uses its original rendered page with an optional reviewed viewport crop. An external image is stored in `data/visual-assets/` by SHA-256; its authenticated endpoint checks the checksum.

Initial assets include the Hindi moon/water illustration and a Charlotte Brontë portrait for **1.1 Life**. The [University of Texas collection via Commons](https://commons.wikimedia.org/wiki/File:Charlotte_Bront%C3%AB.jpg) identifies the portrait as public domain; library attribution is retained. Images establish identity/context; textbook content remains the authority for biography. Unavailable portraits use a name card. Expand this reviewed registry as preparation identifies useful figures; there is no unrestricted image search during student questions.

## Preparation and publication

Run these operator commands from the project root. Chapter/topic indexes are zero-based.

```bash
# Prepare one topic and the whole chapter outline.
npm run chapters:prepare -- --book=mathematics-1-maharashtra-9 --chapter=0 --language=English --topic=0

# Prepare all topics of a chapter.
npm run chapters:prepare -- --book=hindi-maharashtra-9 --chapter=0 --language=Hindi --all-topics

# Prepare real narration and render a topic video playlist.
npm run build
CHROMIUM_PATH=/absolute/path/to/chrome npm run chapters:prepare -- --book=marathi-maharashtra-9 --chapter=0 --language=Marathi --all-topics --record

# After reviewing scripts, sources, visuals, speech and videos, publish.
# Substitute the actual reviewer's identity.
npm run chapters:prepare -- --book=marathi-maharashtra-9 --chapter=0 --language=Marathi --publish --reviewer="Reviewer name"
```

Reports containing scripts/objectives are saved in `data/chapter-reviews/<package-id>.json` for operator review. Verify language, formulas, figure interpretation, source references and complete topic coverage. Student HTTP endpoints cannot publish or bulk-render the library. Publication requires prepared topics, real media/caption files, complete continuous scene timing, and an identified reviewer. Unpublished recordings return 404.

When `--language` is omitted, authoring uses the subject default: Hindi for Hindi, Marathi for Marathi, English otherwise. Live lessons use the same defaults. The classroom's Explain in selector creates a separate language variant pinned to the same textbook revision, matching the current topic by source pages. It retains the previous lesson's progress and doubts; it does not alter a published recording or reuse old-language narration for the new class.

The default content version is `chapter-v4`. For corrected content, prepare a new version rather than editing published media/database rows:

```bash
CHAPTER_CONTENT_VERSION=chapter-v5 npm run chapters:prepare -- --book=BOOK_ID --chapter=0 --language=English --all-topics
```

Use that content version in the app environment for new sessions. Existing sessions remain pinned to their earlier package. For a changed published voice/renderer configuration, also prepare a new content version. Source revisions, language and narrator identify variants; there is no automatic preparation of every possible variant.

## Media and jobs

The operator renderer needs Chromium, built `dist/recording.html`, and the development dependencies including [FFmpeg static binaries](https://github.com/eugeneware/ffmpeg-static). The normal web server does not import the renderer dependency.

Durable SQLite jobs are claimed atomically. Work belonging to an exited process can be recovered; only previously requested work runs. Failures stop after bounded revisions. Quota failures remain visible and require retry after usable quota becomes available. Accounts/keys are not rotated.

`data/chapter-media/` contains persisted scene audio, MP4s and VTT captions. Retrying interrupted rendering reuses completed audio. A video joins continuous narration with progressive board frames; measured audio determines timestamps/captions. This is step-level animation, not recorded freehand handwriting. Missing images or layout overflow fail rendering. Partial work cannot be published.

The live player prepares at most one upcoming topic while teaching the current topic, buffers the next likely scene audio, and reuses prepared audio. First-time audio still depends on the provider/device fallback. Published videos require no text/TTS calls to watch.

Preserve the database, `data/chapter-media`, `data/visual-assets`, asset registry and pinned PDF/index revisions together. `CHAPTER_MEDIA_DIR` and `VISUAL_ASSET_DIR` override storage roots. Keep raw audio/review drafts outside public static directories. Measure storage, rendering and provider usage before preparing all 162 chapters.

## Verification and current content

```bash
npm test
npm run test:e2e
CHROMIUM_PATH=/absolute/path/to/chrome npm run check:recording
```

Normal tests use isolated fake providers/accounts. `check:recording` creates a genuine MP4 using synthetic test tones to verify rendering, image loading, audio and captions; it never publishes a lesson. AI/voice checks and preparation commands use the configured provider and consume quota.

Real preparation has produced complete scripts for Hindi **चाँदनी रात**, Marathi **सर्वात्मका शिवसुंदरा**, and English **Let’s Begin**, plus selected topics from **Life**, Sets, Basic Concepts in Geometry, Laws of Motion, Sources of History and Distributional Maps. This is a representative batch, not a fully reviewed 162-chapter library. The first real recording request was rejected by Gemini's speech quota before audio was produced. No placeholder lecture was published. Resume `--record` after speech quota is available, review the output, then publish.
