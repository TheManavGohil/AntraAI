# Interactive whiteboard teaching: implementation plan

Prepared 30 December 2026. Status: the first implementation is now available. The design below records the intended behavior and the original starting point.

The next proposed iteration is documented in [Complete chapter teaching, subject visuals, and recorded lectures](chapter-lessons-and-recordings-plan.md). It replaces the short-turn chapter experience with complete topic coverage, a visual catalog across subjects, contextual doubt branches and reusable recorded lectures. That follow-up is a plan, not an implemented release.

Implemented: fitted scene navigation and review mode; progressive SVG drawing coordinated with saved narration; a common typed/microphone player; plane-mirror angle manipulation; Cartesian/mirror/sign/flow templates and an original mirror illustration; server-graded checks with spoken feedback; saved scene progress and practice; pace/interests/reduced-motion preferences; scene-aware follow-up questions; and notebook export. Older saved boards use a paginated compatibility view. Gemini remains the configured provider.

The specialized visual library starts with Reflection of Light and coordinates. Other chapters can use concise generated scenes and generic schematics. A large reviewed figure-crop/photo library, teacher-reviewed coverage across subjects, and a comparative learning pilot remain editorial/evaluation work. The current runtime uses scene-level timing and measured audio progress rather than word-level alignment. Audio replay is cached within the server process; it is not prefetched or persisted across restarts. Experiment angle changes are held during the current session, while scene position and answers are persisted.

The intended experience is a tutor who develops an explanation on the board, points to what they mean, invites the student to try something, and changes approach when the student struggles. Success means better understanding and recall, alongside a responsive, enjoyable classroom. The active explanation should fit the available screen wherever practical, with clear scene navigation instead of routine scrolling to find what the teacher means.

## 1. Starting point before this implementation

Inspection of `src/Classroom.jsx`, `src/TeachingVisual.jsx`, `src/voice/speech.js`, `src/voice/grounded.js`, `server/ai.mjs`, and `server/teaching-visuals.mjs` establishes the starting point:

- A complete board replaces the previous board when an answer arrives. It is displayed before the accompanying audio starts.
- Teacher audio is one clip per turn. The playback API exposes start and completion, but no scene timeline or word alignment.
- Visuals include static coordinates, cycles, simple schematic objects/arrows, and full textbook page previews.
- The tutor retains recent conversation and the last successful concept. There is no structured record of which concept the student understands or which misconception needs attention.
- Whiteboard multiple-choice checks show feedback locally; they do not yet drive a persistent teaching strategy.
- Typed and microphone questions share server-side textbook retrieval, evidence validation, saved answers, and speech generation. This is a useful foundation to preserve.

The highest-value change is a shared sequence controlling speech, drawing, and student participation.

## 2. Teaching experience to aim for

Use a flexible loop: familiar situation → prediction → small explanation with drawing → student attempt → specific feedback → brief recall. A direct factual question can still receive a short answer; every turn should not be forced through the entire loop.

The Institute of Education Sciences practice guide recommends combining graphics with verbal descriptions, linking concrete and abstract representations, alternating worked examples with independent problems, retrieval practice, and explanatory questions. These support the proposed direction; they do not establish that our particular software design will improve outcomes without evaluation. [IES practice guide](https://ies.ed.gov/ncee/wwc/practiceguide/1)

### A. Draw while explaining

The teacher draws a line, adds a mirror, places an object, reveals a label, and highlights a relationship as it becomes relevant. Keep useful earlier marks visible. Add a subtle pen or pointer while drawing; avoid continuous decorative motion. Write keywords, symbols and short steps on the board, with full captions available separately.

Controls: pause/resume, replay this step, previous step, show complete board, and a reduced-motion mode. The student can read at their own pace without waiting for handwriting effects.

### A1. Fit the active scene; navigate explicitly when more space is needed

Treat the whiteboard as a sequence of fitted scenes, not a vertically growing feed. This is a preference for ordinary lesson playback, not a requirement to force an entire lesson onto one screen.

- Reserve visible space for the scene title, current caption, teacher controls and navigation. Fit the active diagram, short explanation and any current question within the remaining area.
- Prefer one main visual and a few short labels. Reveal details in place, replace a completed explanation group, or continue onto another scene instead of stacking paragraphs and full textbook pages underneath.
- Keep a persistent indicator such as “Scene 2 of 5 · Sign conventions,” with Previous, Next and Replay step. Distinguish a scene from its smaller drawing steps and from a textbook page number. If a new answer adds scenes, update the count at a scene boundary.
- While following the teacher, advance the displayed scene with the narration at a clear boundary. Keep the scene's relevant objects visible; do not require the student to guess where to scroll. Pause at questions and offer manual advancement for reading at their own pace.
- Selecting Previous or opening the scene overview enters review mode and pauses teaching. Show “Reviewing scene 1 · Teaching paused” and a Resume teaching control. Do not continue narrating a different scene in the background or automatically pull the student back while reviewing.
- Preserve a useful diagram across related scenes and change its labels or emphasis, so transitions do not repeatedly erase context. Save prior scenes for review. “Show complete board” means reveal the completed current scene; the whole lesson is a navigable scene collection.
- Open textbook pages, detailed images, notes and the full transcript in a dedicated viewer or panel. These can scroll or zoom when useful. Opening a source pauses teaching unless the student explicitly resumes; closing it returns to the same scene and playback position.
- On small screens, present a focused diagram scene followed by an explanation or question scene when both cannot fit. Keep question choices alongside the essential visual context or provide a clearly labeled diagram toggle. Avoid stacking every desktop panel vertically.
- Preserve readable text and user zoom. If content cannot fit, split it at a meaningful boundary or allow intentional scrolling in an expanded reading view. Never hide overflow, crop essential content or shrink labels indefinitely to claim a single-screen layout.

Example: draw the mirror and axis in scene 1; retain them while adding sign labels in scene 2; use the same diagram for the student's question in scene 3. The student follows the teacher through visible scene changes without searching down a long board.

### B. Let the student influence the demonstration

Examples include moving a point, selecting a reflected ray, placing a label, choosing the next calculation step, or changing one parameter. Ask for a prediction before showing the result. Provide a keyboard or tap alternative to dragging. Calculate mathematical and physical behavior with tested code within the supported concept; let the model explain the result.

### C. Use purposeful, attractive images

Use a consistent visual style, clear contrast, readable labels and a small color vocabulary. An image must explain a relationship, establish a familiar situation, or help identify an object.

Three asset types:

1. **Official textbook figures:** reviewed crops from the pinned textbook PDF, with page attribution and a full-page fallback. Store crop coordinates against the exact PDF revision so a later edition cannot silently change the image.
2. **Precise teaching diagrams:** reusable SVG templates for axes, mirrors, rays, graphs, geometry and process flows. The application owns geometry, layout and label placement; the model selects a template and valid parameters.
3. **Illustrative scenes:** a small reviewed library of original illustrations or appropriately licensed photos showing familiar situations. These are illustrative aids, not additional factual authorities. Source, license/provenance, topic relevance and review status belong in the asset record. Generate or acquire these before a lesson rather than blocking every reply on image creation.

Do not automatically interpret an unreviewed textbook diagram or treat a generated picture as a scientific diagram. Accurate ray constructions, circuit connectivity and biological labels require verified templates or reviewed reference figures.

### D. Add a useful personal touch

- Ask for preferred explanation language, pace and optional interests; allow changes during a class.
- Use interests to choose equivalent examples—sports, cooking, travel, everyday objects—while preserving the textbook concept and level.
- Remember specific demonstrated progress: “You placed the object correctly; let’s check the direction of the distance.”
- After an error, explain the particular misconception and offer a different representation. Avoid simply repeating the same paragraph more loudly or praising incorrect answers.
- Use the student's name sparingly, preserve each tutor's existing voice, and let students correct or clear remembered preferences.
- Keep board terminology and final exam phrasing in English, while explanations can be Hindi, Marathi or Hinglish. Offer concise bilingual term labels when helpful.
- Treat preferences as adjustable, not as fixed “learning style” labels. Do not infer emotions or ability from voice or appearance.

### E. Make remembering part of the class

End a concept with a one-sentence explain-back, a new example or a small reconstruction task. At a later lesson, retrieve a previously taught concept briefly. Produce a notebook containing the completed board, important terms, textbook pages, and mistakes the student corrected. Avoid making time spent or number of clicks the main achievement metric.

## 3. First prototype: Reflection of Light

Stay within Maharashtra Class 9, English-medium textbook content. Start with plane-mirror reflection and Cartesian sign conventions, then add concave/convex comparisons after the drawing and playback foundation works.

Example sequence for sign conventions:

| Step | Teacher behavior | Board and student behavior |
| --- | --- | --- |
| Connect | Introduce the selected textbook's diagram convention in simple language. | Display a reviewed mirror scene with its source available. |
| Establish | Explain the pole as the origin. | Draw the mirror and principal axis; mark the pole. |
| Predict | Ask which side has negative distance under this convention. | Offer left/right selections; wait for an answer. |
| Explain | Explain the sign using the selected textbook rule. | Reveal direction labels and highlight the relevant side. |
| Apply | Give a clearly labeled practice distance. | Student places an object or selects the signed distance. |
| Repair | If necessary, address confusion between distance magnitude and signed coordinate. | Retain the diagram, emphasize the origin and direction, then offer another attempt. |
| Recall | Ask the student to explain the sign in their own words. | Show a compact final board and source page. |

All factual details and the chosen practice examples must be checked against the pinned chapter during implementation. Drawing coordinates are screen layout, not physical measurements. A teacher should review the lesson and its misconception branches before broad rollout.

## 4. Technical design

### A versioned lesson scene format

Add a `TeachingSequence` alongside the existing board format. A sequence contains a concept ID, learning objective, source revision, source pages, and a small ordered set of scenes. Each scene has:

- A stable scene ID and version.
- Short narration, separate from concise board labels and accessible descriptions.
- A bounded set of actions such as draw path, reveal label, highlight object, show asset, move object, or clear a named group.
- Stable object IDs so subsequent steps can modify the same diagram.
- Evidence references for factual content.
- An optional student interaction and allowed next branches.
- A completed board snapshot, or deterministic actions from which it can be reconstructed.
- A layout template, named content groups and permitted split boundaries, so the renderer can fit or paginate the explanation without changing its meaning.

Use predefined templates and validated action objects. Do not execute arbitrary model-generated JavaScript, HTML or SVG. Validate object references, allowed actions, counts, bounds, asset IDs and source scope. For a known template, prefer application-calculated positions over model-invented coordinates.

### Layout that respects the available screen

Measure the actual board area after the header, captions, controls, device safe areas and any visible panels are accounted for. Use responsive templates for diagram-focused, example, comparison and question scenes. The renderer decides layout from measured space; the model supplies bounded content and semantic groups rather than an assumed screen resolution.

Check text and diagram bounds after fonts load, including Devanagari labels. When a template exceeds its space budget, move optional detail to its viewer or split at a predefined boundary. Keep scene/object identities and the playback cursor stable across resizing, rotation and the mobile keyboard opening. Pause if a layout change would otherwise obscure the active teaching step. Do not paginate during a spoken sentence.

Keep controls reachable without overlaying important board content. Fit diagrams proportionally, reflow labels where possible and offer intentional zoom for detail. Maintain a minimum readable text size and accessible browser zoom; permit a reading-view overflow fallback when fitting would sacrifice access. The static fallback and older saved boards should also use sensible pagination or an explicit reading view rather than silently losing content.

### One player for typed and spoken lessons

Build a common classroom player with states for preparing, playing, paused, awaiting an answer, interrupted and completed. Both `Classroom.jsx` and `voice/grounded.js` should delegate playback to it. This avoids implementing slightly different timing, pause and cancellation behavior twice.

For the first version, use short sentence-sized narration segments. Start each segment's board action with its audio and finish it within the segment's measured playback duration. Stop at interaction points. This provides reliable step-level coordination without promising word-level synchronization that the current TTS adapters do not supply.

Use the audio clock when audio is playing; freeze the visual timeline with audio pause. In text-only or muted mode, provide explicit step progression. Browser speech fallback uses utterance boundaries and clearly completes one scene before advancing. Handle autoplay failures without advancing through unseen or unheard content.

Interrupting freezes the board, cancels queued audio, and records the current scene and visible objects. Send that context with questions such as “Why this arrow?” After answering, offer to resume that scene. Associate responses with a playback generation ID so an older delayed response cannot overwrite the current lesson.

### Grounding and preparation

Retain retrieval and factual verification before presenting a scene. Treat scene actions, labels, captions, examples, checks and branch explanations as content that also needs verification. Validate exact scientific geometry with code where applicable; model review alone is insufficient.

Prepare a complete small sequence and its known branches before playing it. A new student question can generate a separately verified response. Stream preparation status, but never animate unchecked model tokens as if they were approved teaching.

The source book remains the authority. Added examples explain its principles. Reference assets carry source or illustration metadata. Unsupported concepts still produce a clear limitation; changing presentation style should not lose the active concept.

### Persistence and API evolution

Keep old saved boards readable. New turns can include `sequenceVersion` and a sequence payload, while retaining a final static board for history, export and fallback.

Add records for scene progress, student attempts, concept evidence and preferences. Store a resume cursor at meaningful boundaries rather than writing every animation frame. Track the teaching cursor separately from a temporarily reviewed scene, and restore a paused state with an explicit Resume control after reload. Store errors/hints as evidence of a learning need, not a permanent ability judgment.

Extend the turn request with scene ID and a validated visible-object reference. Extend the speech endpoint to accept a scene ID belonging to an owned, saved turn; the server speaks only its saved narration. Add an idempotent answer endpoint that verifies ownership, interaction ID, expected scene version and answer validity, then selects the next branch. Keep correct answers and grading rules server-side until feedback is due.

### Latency and cost

Use a few short scenes per response, reuse reviewed assets, cache rendered textbook figures and generated audio, and prefetch at most the next likely audio segment. Cache audio by saved narration, voice/model configuration, language and version; personalized audio must remain access-controlled. Keep shared reviewed assets separate from personal lesson content.

Separate scene planning from providers. Gemini can remain the configured provider; neither the sequence format nor the renderer requires OpenAI. More TTS segments and verification can increase requests and latency, so measure first-frame time, first-audio time, between-scene gaps and provider calls per completed concept. Free-tier performance cannot be assumed. Fall back to a complete static board and text when scene preparation or audio fails.

## 5. Implementation order and completion gates

| Phase | Deliverable | Completion gate |
| --- | --- | --- |
| 1. Lesson design | Storyboards, learning objectives, misconception branches, reference pages and asset inventory for the first two concepts; define scene space budgets and meaningful split points. | Every scene has a teaching purpose and traceable textbook support; review scientific content and desktop/mobile layouts. |
| 2. Board player | Versioned scene schema, responsive SVG templates, progressive drawing, pointer/highlights, fitted scenes, explicit navigation, review mode and static fallback using a fixed reviewed lesson. | Playback is deterministic; previous-step/replay reproduce the same board; routine playback needs no scrolling at tested default layouts, with readable labels and an accessible overflow fallback. |
| 3. Speech coordination | Shared player for typed and microphone lessons; saved narration segments, audio caching, scene transitions and interruption/resume. | Pause freezes both channels; scene and narration stay aligned; reviewing a prior scene pauses teaching; recovery works after reload and audio errors. |
| 4. Guided interaction | Prediction tasks, template-based manipulation, server grading, hints and misconception branches. | Wrong answers trigger relevant help; duplicate submissions do not advance twice; no drag-only interaction. |
| 5. Adaptive generation | Model-generated sequences constrained to approved templates, verified references, bounded branches and stable scene context. | Evaluations cover English/Hindi/Marathi/Hinglish, follow-up requests, invalid output and unsupported questions. |
| 6. Personalization and retention | Explicit preferences, concept-level evidence, explain-back feedback, notebook and later recall prompts. | Students can inspect/reset preferences; adaptation follows recorded evidence; progress survives sessions. |
| 7. Evaluate and expand | Compare the prototype with the current classroom, then introduce additional Class 9 concepts/templates. | Teacher review passes; usability and learning results justify rollout; latency and request cost are acceptable. |

The first usable milestone is phases 1–3 for two concepts in Reflection of Light. The first learning pilot adds phase 4. Implementing a strong bounded lesson before general generation makes the teaching quality and playback behavior reviewable.

## 6. Evaluation and release checks

Engineering checks: pause/resume mid-stroke, interruption during audio preparation, repeat/previous-step, stale responses, refresh recovery, mute/text-only mode, provider failure, multi-language label layout, and authenticated access to saved narration and assets. Test deterministic scene replay and template geometry with unit tests; exercise the integrated player in browser tests. Preserve existing authentication, voice and citation regressions.

Layout acceptance checks: at representative laptop, tablet and phone sizes in the normal view, every active scene's essential content, current question and navigation are visible without routine board scrolling. Include long English labels, Hindi/Marathi labels, portrait/landscape changes, an open mobile keyboard, captions and source panels. At increased text size or browser zoom, allow intentional reflow/reading-view scrolling while keeping every control and content item accessible. Verify that no text is clipped, no important label is covered by controls, scene numbering remains clear, and going back or opening a source never leaves different narration playing unseen. In the learning pilot, also record how often students lose their place or need help finding the current explanation.

Content checks: a small curated evaluation set covering straightforward explanations, misconceptions, requests for simpler examples, requests about visible objects, language switching and outside-chapter requests. Record source support, numerical correctness, diagram correctness and whether the explanation answers the question. Include human review; passing a second model check is not proof of correctness.

Learning pilot: use comparable questions before learning, immediately after learning and at a later session. Compare the animated/interacting lesson with the current lesson using counterbalanced concepts or separate groups so repeating the same test does not dominate the result. Record learning gains, ability to explain a new example, repeated confusion, completion and student preference. Treat small-pilot results as directional, not statistical proof. Define numeric rollout targets after measuring the current baseline.

Accessibility is part of the player: captions and transcript, readable labels, keyboard/tap alternatives, reduced motion, no reliance on color alone, and control over playback. W3C guidance supports pause controls for relevant moving/updating content and the ability to disable nonessential interaction-triggered animation. [Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide), [Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html)

## 7. Later ideas after the core lesson works

- “Explain this” by selecting a board object; resolve the object ID and scene rather than guessing from a vague phrase.
- Student sketching or labeling with a visible correction overlay; start with structured shapes, then evaluate handwriting recognition separately.
- Side-by-side representations: familiar scene, scientific diagram and equation, with the corresponding part highlighted in each.
- “Find the mistake” challenges using explicitly marked practice errors and verified explanations.
- Exam-answer mode that turns an understood concept into concise English-medium terminology and a labeled diagram.
- Concept journeys that show which prerequisites are ready and which need a short revisit.

Postpone a photorealistic talking avatar, unrestricted generated video, open-ended 3D worlds and an image-generation call for every answer. They add cost and complexity before we have demonstrated that the central teaching sequence works.
