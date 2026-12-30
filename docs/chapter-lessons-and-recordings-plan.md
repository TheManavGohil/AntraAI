# Complete chapter teaching, subject visuals, and recorded lectures

Prepared 30 December 2026. The implementation status is recorded below; the original design follows.

Implementation update: complete chapter planning/coverage checks, subject visual selection, per-topic progress, typed/voice doubt branches, a recordings library, durable preparation jobs/audio and MP4/caption rendering are now implemented. See [chapter authoring and current status](chapter-authoring.md). The original proposal below remains the design record. The full editorial/media rollout remains outstanding; the configured Gemini speech quota blocked the first real recording request.

This updates the direction in `interactive-teaching-plan.md`. The existing player, grounded answers, speech, and fitted scenes remain foundations. Reflection of Light becomes one catalog entry, rather than the model for every subject.

## 1. Product decisions

- Scope: all 11 currently imported Class 9 Maharashtra Board books, containing 162 chapter entries. Build for later Classes 5–10, but publish Class 9 first. A chapter is ready only after its content passes the release checks below.
- The default chapter experience teaches the entire chapter through an ordered set of subtopics. Every student can learn from the beginning without having to invent the next prompt.
- Provide three explicit actions: **Watch recorded chapter**, **Learn with AI teacher**, and **Ask a doubt**. Recorded teaching is the reusable default; guided teaching uses the same chapter plan with pauses and adaptive help.
- A doubt pauses the current teaching and receives an answer attached to that position. It never silently replaces the chapter outline or starts another deck.
- Choose visuals automatically when they help explain the current idea. A student should not have to request “show a diagram” first. Plain text and formulas are valid teaching visuals.
- Keep ordinary playback fitted to the whiteboard. Use explicit topic/scene navigation and optional detail viewers, preserving the existing accessible reading fallback.
- Keep the official pinned textbook as the factual authority. Portraits and illustrative images are presentation assets; they do not silently introduce external biography, history, or syllabus content.

## 2. Confirmed causes in the existing implementation

| Current behavior                                               | Code evidence                                                                                                                                                                                  | Required change                                                                                                              |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| A class can contain only a brief explanation and one MCQ.      | `server/teaching-sequence.mjs` asks for 2–4 short scenes, one or two narration sentences, and a final interaction. `server/ai.mjs` says “Teach ONE small step” and limits speech to 130 words. | Separate full chapter authoring from short doubt responses; remove global short-answer limits from chapter authoring.        |
| No reliable start-to-end chapter coverage.                     | `server/books.mjs` retrieves a small selection of pages for each query.                                                                                                                        | Build an outline from the entire chapter, with explicit coverage records, then retrieve full relevant evidence per subtopic. |
| A question replaces the current sequence.                      | `useTeachingPlayer.present()` stops playback, sets a new sequence and resets scene state.                                                                                                      | Maintain a permanent lesson plan and a separate doubt branch with a return cursor.                                           |
| Most specialized diagrams concern reflection.                  | Scene templates and scientific guards contain mirror-specific cases; custom visuals depend on intent.                                                                                          | Introduce a subject-independent visual catalog and select visuals for every planned scene.                                   |
| Audio is requested during playback and cache is process-local. | Existing saved-scene speech routes and narration player.                                                                                                                                       | Persist shared prepared media; buffer upcoming segments and render actual video files for recordings.                        |
| Dashboard currently starts/resumes live classes.               | `src/pages.jsx` Home and chapter cards.                                                                                                                                                        | Add a recorded chapter library, topic playlist, readiness state, and separate viewing progress.                              |

Increasing the slide count alone would leave coverage, relevance, interruptions, and repeated generation unresolved.

## 3. Visual catalog: what to show and when

Each scene declares its learning purpose, concept type, source evidence, candidate visual kind and why that representation helps. A catalog resolver chooses a supported template or reviewed asset. Avoid hardcoded chapter-name checks in the general planner.

| Subject / lesson moment                              | Preferred representation                                                                  | Example teaching behavior                                                                                         | Constraints / fallback                                                                                                                                                                        |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hindi, Marathi, English: author or poet introduction | Verified portrait with a short textbook-supported introduction                            | Show the portrait briefly while introducing the writer, then move into the text.                                  | Use an identified, reviewed asset with provenance and usage permission. Never generate a pretend photograph of the real author. If unavailable, use a name card and available textbook facts. |
| Languages: poem meaning                              | Short stanza-location cue, vocabulary, imagery illustration where useful                  | Explain meaning in the student's chosen language; show a relevant scene for imagery, then key ideas and devices.  | A poem does not need a scientific diagram. Images are labeled interpretations, not proof of the author's intention. Do not force an illustration onto every stanza.                           |
| Languages: prose or drama                            | Setting illustration, character cards, story sequence, dialogue structure                 | Establish the scene, explain events and motivations, then connect them to the theme.                              | Distinguish explicit textual information from interpretation. Character maps only when relationships need explanation.                                                                        |
| Languages: grammar and writing                       | Annotated sentences, word grouping, transformation steps, writing outline                 | Highlight the changing word or clause while explaining a rule; work through an example.                           | Avoid decorative pictures when sentence structure is the learning target.                                                                                                                     |
| Mathematics: algebra and arithmetic                  | Progressive equations, substitution, aligned solution steps, number lines, tables         | Explain why each operation is valid before revealing the next line.                                               | Validate computations, restrictions, signs and units. No obligatory image beside every formula.                                                                                               |
| Mathematics: geometry                                | Constructed figures, angle/length markings, progressive proof and construction steps      | Retain the figure while highlighting the statement being proved; allow approved parameter changes.                | Application calculates geometry and maintains constraints. Mark sketches “not to scale” where applicable.                                                                                     |
| Mathematics: statistics and coordinates              | Graphs, axes, tables and plotted points                                                   | Build the graph from data and explain its meaning.                                                                | Validate values, labels, scales and domains; do not generate approximate data charts as pictures.                                                                                             |
| Science: physical relationships                      | Labeled apparatus, circuits, force/ray/wave diagrams, graphs                              | Reveal components and relationships with narration; add an interactive parameter only when implemented correctly. | Each concept has a tested renderer or a reviewed textbook figure. Generic shapes cannot stand in for unsupported physical behavior.                                                           |
| Science: biology and chemistry                       | Reviewed structures, classification trees, process stages, particle schematics, equations | Show the structure before discussing function; progressively explain a process or reaction.                       | Validate labels and equations; use reviewed figures when a precise structure cannot be rendered.                                                                                              |
| Science: everyday applications                       | Relevant photo or original illustration paired with the concept                           | Connect a familiar situation to a supported scientific principle.                                                 | Mark illustrations as illustrative; avoid invented experimental evidence or misleading scale.                                                                                                 |
| History                                              | Timelines, attributed portraits, historical maps, cause-and-effect sequences              | Locate events in time and place, then explain relationships using the textbook.                                   | Distinguish historical boundaries and dates; no generated image presented as an archival photograph.                                                                                          |
| Political Science / Civics                           | Institution charts, process flows, comparisons and scenario cards                         | Explain responsibilities and decision steps.                                                                      | Teach the pinned edition; do not silently substitute present-day outside claims.                                                                                                              |
| Geography                                            | Reviewed maps, cross-sections, landform diagrams, climate graphs                          | Move from location/shape to process and comparison.                                                               | Verify boundaries, legends, units and source data; prefer reviewed map assets over model-drawn maps.                                                                                          |
| Water Security                                       | Water-cycle and system flows, watershed sections, usage tables                            | Follow water through a process and explain conservation choices.                                                  | Tie labels and quantitative claims to the chapter.                                                                                                                                            |
| Defence Studies                                      | Textbook-supported organization charts, identified equipment images, role comparisons     | Explain roles and structure at the textbook's educational level.                                                  | Use reviewed assets and the source edition's scope.                                                                                                                                           |
| Self Development and Art Appreciation                | Scenario cards, reflection prompts, reviewed artwork, decision sequences                  | Explain a situation, invite reflection, and discuss the chapter's principles.                                     | No invented assessment of a child's personality or ability. Artwork needs attribution and suitable usage rights.                                                                              |

### Catalog mechanics

Define a `VisualSpec` with `kind`, `purpose`, `templateVersion`, `assetId`, `parameters`, `labels`, `sourceRefs`, `altText`, `illustrative`, and permitted interactions. Define registry entries with supported concept types, parameter schemas, layout limits, validation rules and fallbacks.

Selection order: identify the teaching objective → choose the useful representation → find an approved template or relevant asset → validate source relevance and layout → use it. A relevant reviewed textbook figure may be preferable to an original template; source order is not a blind ranking. If no reliable visual exists, teach with supported text/formulas and surface the missing asset for preparation.

Asset records include identity, source URL or pinned PDF/crop, license or permission status, attribution, language, concept tags, revision, checksum and review status. Textbook availability alone does not establish rights to every type of redistributed asset; review the intended publication use before including it. Asset ingestion occurs during preparation, not through unrestricted image search during every student response.

Language-specific typography matters: Hindi and Marathi source text, grammar and literary terms remain in their original script. English-medium maths/science retain English academic terms with optional bilingual support. Explanation language is an independent choice.

## 4. A complete chapter has a curriculum plan

Use the hierarchy **chapter → ordered subtopics → teaching scenes → narration segments / board actions**. A scene is a board composition, not a two-line limit on explanation. One scene can have several audio segments while a diagram or proof develops.

Preparation first inventories all chapter pages, headings, definitions, examples, figures, activities and exercise skills. Build a coverage matrix:

`source section / concept → objective → subtopic → teaching scenes → example or application → assessment opportunity → evidence → review status`

Text extraction gaps, formulas, Devanagari text, tables and figures need explicit review. The current chapter index establishes boundaries; it does not prove complete teaching coverage. A short retrieval response cannot substitute for this inventory.

Use a natural sequence appropriate to the subject:

1. Explain the chapter goal and prerequisites briefly.
2. Introduce the first subtopic with enough context to understand it.
3. Develop the idea through explanations, relevant visuals, examples and worked steps.
4. Check understanding after meaningful teaching, using a suitable task.
5. Transition explicitly to the next subtopic and explain the connection.
6. Finish with synthesis, key terms/formulas/themes, exam-answer guidance and practice.

Science may need observation → explanation → application; maths may need definition → worked example → reasoning → independent problem; literature may need context → section-wise meaning → vocabulary → interpretation → themes and answer writing. Do not force every subject into the same MCQ pattern.

All required sections and skills must be covered. Optional activities and individual exercise items receive an explicit disposition: taught, practiced, assigned with access to help, or outside this lesson's stated scope. Complete chapter instruction does not require narrating every exercise answer, but required content cannot be silently omitted.

Start with roughly 3–8 minute recorded subtopics as an editorial target, not a hard duration or slide quota. Split at meaningful conceptual boundaries. A long proof or poem section may need different pacing. Determine duration from prepared narration and media, not invented estimates shown as facts in the UI.

Publication requires each required coverage item to link to approved teaching. Scene count, watched duration and an AI-generated “complete” label are not sufficient evidence.

## 5. Doubts stay attached to the lesson

The player has two distinct layers: an immutable chapter lesson and a personal doubt conversation. Both typed and spoken questions use this same flow.

1. Pause narration/video and save the full cursor: edition, lesson version, subtopic, scene, segment/time, board state and interactive parameters.
2. Attach the question to that cursor, selected object and recent doubt context. Retrieve the source for that subtopic first; expand within the chapter when needed.
3. For a short answer, retain the board and show a compact response with spoken explanation and temporary highlighting or annotation.
4. For a calculation or deeper explanation, open a temporary scratchboard or a small side explanation. On mobile it may occupy the board with an explicit “Doubt explanation · Return to lesson” label. The main chapter playlist remains unchanged.
5. Keep follow-up questions in the same doubt thread. Do not treat “why?” as a fresh chapter request.
6. Offer **Resume lesson**, **Replay this explanation**, or **Explain another way**. Resume restores the original state, optionally replaying the current sentence for context.

Do not auto-resume while the student is reading or discussing. A jump to another subtopic is an explicit student action. Opening a doubt from a recording carries the video time and scene mapping into live help; returning restores that recording. A standalone dashboard doubt asks for or resolves the chapter context without pretending a complete lesson has started.

Persist the return cursor and branch status so reload, a failed provider request, tab switching and delayed responses cannot overwrite the lesson. Doubt attempts belong to the student; the reusable chapter package never contains their name, questions or personal answers.

## 6. Recorded lectures: generate once, serve repeatedly

Produce one approved chapter package for each published edition, explanation language and narrator configuration. English, Hindi and Marathi variants can share visuals where suitable, but each narration and translation is reviewed. Reuse the existing tutor voice identities. Do not pre-generate every possible voice/language combination without demand.

The package contains:

- Ordered topic manifest, learning objectives, prerequisite links and coverage records.
- Stable scene IDs, validated board actions and source citations.
- Narration scripts, persisted audio, captions and transcript.
- Reviewed assets and thumbnails.
- **Actual rendered video files per subtopic**, with narration and the timed whiteboard, plus scene/time mappings. The full chapter is a playlist of these clips.
- Separate private assessment data and public question content.

The same scene package powers interactive guided teaching. A video can pause and open a mapped interactive diagram; the MP4 itself cannot respond to sliders. Resume returns to the correct media position. Static video checkpoints show a question and invite the student to pause; in-app practice can grade it separately.

Production pipeline:

`pinned chapter → reviewed outline → subtopic scripts + visual specifications → factual/computational validation → editorial review → speech + timing → video rendering + captions → media/layout QA → publish manifest atomically`

Generate in background jobs, one bounded subtopic at a time. Track queued, planning, awaiting review, generating media, rendering, ready, failed and superseded states. Retry only failed work with bounded backoff; honor provider quotas. A single book/chapter request must not launch unbounded duplicate jobs.

Use content hashes and unique job keys across source revision, script, visual/renderer version, language and voice configuration. Store artifacts persistently, initially in a managed local directory behind the app's media endpoints; keep the storage interface replaceable for object storage later. Check storage/rendering capacity before preparing the full library.

Existing students stay pinned to the lesson version they started. A new edition or corrected script creates a new reviewed package and regenerates affected outputs. Old versions remain resumable unless explicitly withdrawn for a serious content error; then explain the correction and map progress where possible.

Watching a published recording requires no new text generation or TTS call. Live doubts still use the configured providers. Preparation, verification, rendering, storage and delivery still have costs; shared recordings reduce repeated generation rather than making the whole service free.

### Smooth playback

Prepared lessons use persisted audio and timing, not fresh speech requests between scenes. Buffer the next segment, display real preparation/buffering status, and keep narration paused if the visual or audio is not ready. Measurements should distinguish provider waiting, network buffering and deliberate teaching pauses. Add captions and a text fallback for unavailable audio. Test synchronization and transitions under slow connections, interruption and language changes.

## 7. Dashboard and navigation

- Add **Recorded lectures**, **Continue learning**, and **Ask AI teacher** entry points.
- Chapter cards show subject, chapter title, available explanation languages, actual total duration, topic count, readiness and learner progress.
- Chapter detail lists ordered, named subtopics. Students can start from the beginning or jump directly to a relevant topic, with prerequisite suggestions where useful.
- Player header shows “Chapter · Topic 3 of 8 · Scene 4 of 9.” Keep Previous/Next, play/pause, topic list and Ask a doubt available without scrolling the whiteboard.
- On desktop the topic list can sit alongside the player; on mobile it opens as a separate sheet. Transcripts, full textbook pages and detailed notes have intentional scrollable viewers.
- Track viewing separately from understanding: watched/resumed, practiced, and demonstrated understanding are different signals. Seeking to the end does not mark unseen content as watched or mastered.
- If a chapter is not published, show its real readiness. Do not label a two-scene answer as a recorded or complete chapter.

## 8. Technical boundaries and data changes

Reuse the existing authentication, textbook revisions, voice identities, provider adapters, server grading, fitted scene renderer and saved personal lessons. Preserve legacy scene sequences through an adapter.

Proposed modules:

| Module                               | Responsibility                                                                                              |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Chapter planner / coverage validator | Full chapter inventory, ordered subtopics, objectives, prerequisites and publication completeness.          |
| Visual registry / asset service      | Subject policies, validated renderers, approved asset lookup, provenance and fallback.                      |
| Lesson authoring / review service    | Generate and revise bounded subtopic scripts; verify all factual narration, labels, examples and questions. |
| Media worker / storage adapter       | Durable audio, timing, deterministic scene rendering, video/caption output, retries and atomic publication. |
| Chapter player                       | Stable playlist, prepared media, topic navigation, separate review and teaching cursors.                    |
| Doubt controller                     | Temporary response layer, personal scratchboard, interruption and exact return state.                       |
| Progress service                     | Edition-aware viewing intervals, lesson cursor, attempts and explicit completion state.                     |

Add versioned records for chapter plans, topics, coverage items, content reviews, visual assets, media jobs/artifacts, published packages, learner progress, and doubt branches. Keep correct answers server-side. Add separate authoring authorization; ordinary students cannot trigger arbitrary mass generation or publish content.

Suggested API families: chapter catalog and published manifests; authenticated media/captions with seeking support; learner progress; contextual doubt creation/replies; and restricted preparation/review/publish operations. Resolve source/scene/object IDs server-side and reject references outside the selected package. Do not execute model-generated code or accept arbitrary media file paths.

First change targets: `server/ai.mjs` splits authoring and doubt prompts; `server/teaching-sequence.mjs` evolves scene validation; `server/books.mjs` gains complete chapter inventory access; `src/teaching/useTeachingPlayer.js` gains immutable plan plus branch state; `src/Classroom.jsx` integrates doubt overlays; `src/pages.jsx` adds recordings. Add dedicated new services instead of expanding the existing answer endpoint into a long-running video job.

Gemini remains usable. Text, speech, scene authoring, rendering and storage remain separate interfaces; this does not require switching to OpenAI. Provider/tool choices for production rendering and hosting will be verified during implementation, without changing the published lesson format.

## 9. Delivery order and acceptance gates

| Phase                              | Work                                                                                                                                         | Exit condition                                                                                                                                              |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Coverage and lesson foundation  | Inventory existing chapters; define chapter/topic/scene schemas; build complete plans for a representative chapter from each subject family. | Required textbook sections map to actual explanations; reviewed sample plans include algebra, geometry, science, languages and humanities.                  |
| 2. Visual catalog                  | Add representation policies and reusable renderers; index reviewed textbook figures and selected portraits/illustrations.                    | Catalog-driven choice works outside reflection, including a literary lesson without an irrelevant scientific diagram. Missing assets have usable fallbacks. |
| 3. Continuous teaching and doubts  | Play the complete prepared topic sequence; add persistent doubt branches and return cursors.                                                 | A student reaches all required subtopics, interrupts repeatedly, and resumes the original lesson without losing position or board state.                    |
| 4. Recording pipeline              | Durable generation jobs, stored audio, timing, actual topic videos, captions and publication.                                                | Rendered clips are playable/seekable, match scenes/citations, survive restart, and replay without text/TTS calls.                                           |
| 5. Dashboard and personal progress | Library, topic playlist, language selection, recording-to-live-help transition, viewing and practice progress.                               | Reload restores the selected version/time; students can access any subtopic; two users share media but not personal data.                                   |
| 6. Review and Class 9 expansion    | Prepare remaining chapters in batches across all imported books; review content and media before publication.                                | Every available complete chapter passes coverage and media checks. Unready chapters remain honestly labeled.                                                |

The first end-to-end batch must span subjects, not only optics: one non-reflection Science chapter, an algebra chapter, a geometry chapter, a Hindi poem, a Marathi literary chapter, English prose/grammar, and History/Geography examples. Additional-subject flows also need representative validation before their rollout. Exact chapter selection follows the source inventory and asset review.

Infrastructure delivery and authoring 162 reviewed chapters are separate workstreams. Measure generation time, review effort, storage and provider usage on the representative batch before estimating the full-library rollout. Do not promise a complete catalog merely because the pipeline exists.

## 10. Verification and definition of done

- **Coverage:** every required topic has reviewed explanation and evidence; relevant worked examples and interpretation are present; a chapter cannot publish as only an introduction plus a quiz.
- **Teaching quality:** reviewers can follow the lesson without inventing prompts. Checks follow adequate teaching and vary by subject. Interpretations and illustrative examples are identified appropriately.
- **Visual selection:** test automatic selection across subject families, plus deliberate no-image cases. Verify portrait identity, map/data provenance, equation correctness and geometric constraints.
- **Contextual doubts:** test typed and voice questions on text, formula, image and diagram scenes; repeated follow-ups, failed requests, reload and simultaneous tab updates preserve the return point.
- **Media:** real rendered videos have audible narration, synchronized actions, captions, correct durations and working seeking. Stalled/failed jobs cannot appear as ready.
- **Sharing and privacy:** two learners reuse the same published artifact; progress, doubts and personalization remain separate. Viewing a published topic makes zero provider calls for generation/TTS.
- **Layout and accessibility:** default playback at representative desktop/mobile sizes needs no whiteboard scrolling; captions, native scripts, keyboard controls, zoom and reading fallback remain usable. A doubt overlay cannot cover essential controls.
- **Latency:** capture first-play delay and unintended gaps on prepared playback, then set measurable release thresholds using the representative devices/connections. Do not claim free-tier live answers are instant.
- **Regression:** retain OTP/email, existing tutors, pronunciation, source citations, server grading and old saved lessons. Run relevant unit, API, browser and real-provider/media smoke checks during implementation.

## 11. Explicit limits of this plan

The original planning task made no runtime changes. The subsequent implementation is documented in the authoring guide above. Subject catalog examples are representation choices, not claims that every named concept appears in every current textbook. Final content and subtopic boundaries come from the pinned sources.
