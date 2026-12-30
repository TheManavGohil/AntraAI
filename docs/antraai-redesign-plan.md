# AntraAI: brand, product redesign, onboarding and tour

Research date: 30 December 2026, Asia/Kolkata. Status: implemented following the approved plan and UX acceptance contract.

Implementation update: the user authorized this plan and the UX acceptance contract. The redesign is now implemented; see [the implementation record](antraai-release.md) for shipped behavior and validation. The source-audit findings below describe the state before implementation. The damaged curriculum manifest has been recovered and verified.

## 1. Direction and scope

Build AntraAI as a welcoming, well-organized study space for Maharashtra State Board students in Standards 5–10, English medium, with multilingual explanations. The current release remains Standard 9: the design must not imply that other standards or unpublished recordings are already available.

The visual direction is a modern study desk: warm paper surfaces, dark ink-blue navigation, amber highlights, clear subject tabs and generous reading space. It should feel approachable to younger students and credible to older students. This is a design hypothesis to validate with students, not a claim that one style is proven best for everyone.

The main journey becomes **Subject → Chapter → Learn / Watch / Ask / Practise**. Students should not need to understand the distinction between tutors, books, tools and libraries before they can start learning.

Preserve working textbook grounding, source revisions, OTP authentication, provider adapters, voice identities, language switching, chapter teaching, private doubt branches, saved progress and recording publication boundaries. Reorganize their presentation and add genuine onboarding/tour persistence.

## 2. What the current application shows

The source audit covers `src/App.jsx`, `src/pages.jsx`, `src/Classroom.jsx`, `src/Recordings.jsx`, `src/components.jsx`, `src/styles.css`, authentication, curriculum configuration and existing implementation documents.

| Finding | Product consequence | Planned response |
| --- | --- | --- |
| YoLearn logo, navigation images, penguin and tutor portraits remain in the UI. | Changing the name alone would still look like YoLearn. | Replace the complete presentation asset system and brand copy. |
| Nine main navigation links include overlapping concepts: tutors, books, recordings, shorts, tools, library and activity. | A student must choose between product features before choosing what to study. | Five stable destinations, with related features grouped around subjects and chapters. |
| The home screen leads with tutor cards and several feature sections. | The next learning action competes with browsing. | Lead with Continue learning, or Choose a subject for a new student. |
| Login goes directly from OTP verification to the dashboard. | No deliberate setup or first-use orientation. | Short persisted setup followed by a contextual tour. |
| Live teaching has valuable scene, source, doubt and language controls. | A superficial restyle could obscure essential learning actions. | Redesign the classroom around those controls, maintaining fitted scenes. |
| Recording filters pass state setters to a Select that supplies change events. | Filtering needs a functional regression check during the rebuild. | Normalize the Select contract and verify actual filtered results. |
| Brand copy also exists in OTP email subjects, HTML metadata and the recording renderer. | Inconsistent naming could survive a cosmetic rename. | Use a shared brand configuration and audit every user-facing surface. |

**Current audit limitation:** `curriculum/maharashtra-9.json` is seven bytes and contains `suggets`, not JSON. Importing `server/curriculum.mjs` fails, and neither local port 3000 nor 3100 was reachable during the audit. The attempted isolated browser preview could not start. No current rendered-screen audit is claimed. Leave this file unchanged in the planning phase; recover a verified manifest and rerun the baseline before implementation. Do not invent chapter mappings to make startup pass.

## 3. Research decisions

The suggested repositories were examined as references, not installed or executed.

| Reference | Finding | Decision for AntraAI |
| --- | --- | --- |
| [Codex frontend-design skill](https://github.com/dobromirdikov/codex-frontend-design-skill) | Describes a concrete visual direction, real application flows and desktop/mobile visual QA; repository declares Apache-2.0. | Use its design-brief and browser-review discipline. Keep our React/Vite architecture. |
| [Anti-Slop UI](https://github.com/Surajmaurya1/anti-slop-ui) | Emphasizes audience-specific decisions and preserving working behavior; identifies itself as pre-release, with agent behavior not independently tested. Repository declares MIT. | Use it as a critique checklist, not an automatic quality guarantee or a reason to copy a preset. |
| [Emerald UI](https://github.com/Shatlyk1011/emerald-ui) | Offers React components and animation examples. Its full application uses Next.js, Tailwind, CMS and authentication infrastructure. | Inspect individual useful components if needed; do not migrate the whole app. GitHub advertises MIT, but verify the exact copied component/dependency licenses before adoption; the raw license fetch was unavailable in this audit. |
| [Driver.js configuration](https://driverjs.com/docs/configuration) and [license](https://raw.githubusercontent.com/nilbuild/driver.js/master/license) | Provides configurable highlights, steps, progress and animation; MIT license inspected. | Candidate for a lazy-loaded tour wrapper. Verify its pinned release, React integration, keyboard behavior and mobile placement before adoption. Accessibility is tested in our app, not assumed from the library. |
| [CAST UDL 3.0: choice and autonomy](https://udlguidelines.cast.org/engagement/interests-identities/choice-autonomy/) | Encourages meaningful choices tied to learning goals, while recognizing that learners differ in how much choice they prefer. CAST cites the guidelines as 2024. | Make chapter, language and pace choices clear; move less frequent settings away from the first action. |
| [eBalbharati](https://books.ebalbharati.in/) | Official library separates syllabus year, standard, medium and subject filters. | Keep board, standard, textbook and edition visible where relevant; explanation language remains a separate preference. |

These are first-party repository/documentation sources checked on the research date. Repository maintenance, component APIs and licenses must be checked again when selecting exact dependencies. This research did not include interviews with Maharashtra students, trademark clearance or a live screen audit of the currently unbootable app.

## 4. Logo and brand system

### Recommended concept: an open, stepped A

Construct an original vector A from two deliberately balanced strokes. A small step-shaped opening in its inner crossbar suggests moving from one idea to the next. Give the mark a recognizable silhouette that still works without color. Pair it with a custom-spaced **AntraAI** wordmark; “AI” stays part of the name rather than a floating badge.

The opening, stroke proportions and wordmark spacing must be developed together. Avoid relying on a stock book, graduation cap, brain or sparkle symbol to explain the product. Do not claim a linguistic origin for “Antra” without verifying it.

During the first implementation milestone, produce three monochrome vector studies before refining the recommended one:

1. **Stepped A:** strongest brand-symbol candidate; evaluate whether the inner step survives at small sizes.
2. **Custom wordmark:** distinctive lettering with a restrained shared cut in the A and r; strongest alternative if the symbol looks too familiar.
3. **Folded margin:** a compact page-fold monogram; evaluate whether it reads as Antra rather than a generic document icon.

Deliver the selected editable SVG source, horizontal and stacked lockups, symbol-only variant, monochrome/reversed variants, favicon, app-icon sizes and a one-page usage sheet. Document clear space, minimum size, approved colors and actual construction. Check the mark at 16, 24 and 32 pixels and in a one-color printout. Keep the wordmark legible at a small navigation size.

No image generator or stock logo package is planned. A vector designed with this assistant is still AI-assisted; it cannot honestly be presented as human-made. If strictly human authorship is required, the same brief and acceptance criteria can be handed to a human designer. Name/domain/trademark availability has not been cleared.

Replace YoLearn tutor photos with coherent subject emblems and named AI-teacher identity cards for this release. Preserve teacher IDs and voice assignments so existing lessons stay valid. Any later real-person photography needs appropriate source permissions; do not imply that a pictured person is the AI teacher.

### Proposed visual tokens

| Role | Initial value | Use |
| --- | --- | --- |
| Paper | `#FAF7F0` | App background and quiet reading surfaces |
| White | `#FFFFFF` | Inputs, dialogs, raised work areas |
| Ink blue | `#1E3875` | Main actions, wordmark, navigation emphasis |
| Amber | `#F4B544` | Active tabs and restrained highlights with dark text |
| Body ink | `#202A36` | Reading text and labels |
| Secondary ink | `#596272` | Supporting copy |
| Divider | `#D9D4C7` | Decorative separation; interactive boundaries need separate contrast checks |

Calculated solid-color contrast: white on ink blue 11.18:1; body ink on paper 13.57:1; secondary ink on paper 5.75:1; body ink on amber 7.98:1. These calculations do not establish whole-interface accessibility, particularly opacity, hover and disabled states.

Typography: a legible sans-serif body with a restrained, more expressive heading face. Retain Bricolage only where its shape genuinely helps; use a dedicated Devanagari face for Hindi/Marathi rather than browser fallback. [Noto Devanagari](https://github.com/notofonts/devanagari) supplies an OFL-licensed family to evaluate and self-host. Proof conjuncts, matras, mathematical notation and mixed-script lines. Use approximately 16–18px reading text and 1.55–1.7 line height; keep handwritten styling for short board annotations only.

Use a small number of corner radii, restrained shadows and thin dividers. Subject illustrations should explain a subject or concept. Motion should communicate a state change, typically 120–200ms, and honor reduced-motion preferences. No ambient motion behind lessons.

## 5. Navigation and screen structure

### Desktop study dock and mobile navigation

Use a roughly 208–224px left study dock with labelled navigation, not a wall of equally weighted rounded buttons. Its active item is a clear bookmark-shaped tab with icon, label and focus outline. Below the five destinations, show the current subject and a few recent subject shortcuts. A small pinned continuation item shows the current chapter; Help/tour and account controls sit at the bottom.

The five destinations are **Home, Subjects, Practice, Notebook, Progress**. The distinction comes from typography, tab construction and contextual content, while the navigation remains familiar. Icons always have labels. Color never carries meaning alone.

At intermediate widths use a compact labelled rail or explicit drawer, depending on available space. On phones use five labelled bottom destinations and a small account/help menu. Reserve layout space for the bottom bar and safe areas. Do not cover the last list item or input when the keyboard opens.

In a live classroom, replace global navigation with chapter context, a back link and the topic index. On desktop the index opens alongside the board. Notes, textbook and conversation share one contextual panel rather than three competing overlays. Mobile uses explicit tabs or a sheet, with the board as the default view.

### Destination mapping

| Current surface | AntraAI destination | Treatment |
| --- | --- | --- |
| Home | Home | Continue learning, subject shelf, useful recent work |
| My Tutors + My Books | Subjects | Subject → textbook/chapter; teacher identity inside the subject |
| Recorded lectures | Subjects → Lectures, plus chapter Watch tab | Preserve `/recordings` links and direct player URLs |
| Practice + Study Tools | Practice; contextual tools inside chapters | Keep working generators, quizzes and saved resources reachable |
| My Library | Notebook | Notes, saved explanations, revision material, bookmarks |
| My Activity | Progress | Learning history, watched topics and practice results |
| YoShorts | Quick revision within Practice | Rebrand and preserve the route/function; no distracting feed |
| Profile | Account menu | Profile, display language, explanation preferences, replay tour |

Keep existing deep links through route adapters or redirects. Do not discard existing resources because their original navigation location changes.

### Screen-by-screen behavior

- **Login:** AntraAI identity, clear board/standard availability, accessible OTP form and resend state. Concise example learning content can support the page without becoming a decorative fake dashboard.
- **Home, first visit:** “What would you like to study?” and the available subjects. No invented completion statistics.
- **Home, returning:** One dominant continuation area with subject, chapter, topic, explanation language and Resume. Then subjects, saved notes and a modest progress summary.
- **Subject page:** Textbook identity, teacher identity, chapter rows with truthful progress, relevant language choice and search within that subject. Additional subjects remain discoverable without competing with the main subjects.
- **Chapter hub:** Chapter introduction and topic outline. Learn with teacher, Watch lectures, Ask a doubt, and Practise are distinct choices. When no recording is published, explain that and offer live chapter teaching. Never generate fake durations or playable placeholders.
- **Live classroom:** Fixed learning area at normal viewport/text settings, visible topic/scene position, Back/Next/Replay, Explain in selector, caption area and one obvious Ask a doubt action. Preserve the existing doubt branch and resume behavior. Surface source pages without pushing the lesson off screen.
- **Recorded player:** Chapter topic list, elapsed time, captions, playback controls, watched progress and Ask about this moment. Changing a filter or language must never silently relabel an existing recording.
- **Practice:** Subject/chapter-led tasks, readable questions and helpful feedback. Avoid penalizing streaks or public comparisons.
- **Notebook:** Organize existing resources by subject and chapter; make “saved from this lesson” meaningful and preserve original links.
- **Progress:** Separate “viewed”, “lesson completed” and “practice result”. Watching is not proof of mastery. Derive every displayed number from recorded events or attempts.
- **All screens:** Deliberate loading, empty, error, unavailable-content, offline/save-failure and completed states. User copy should give a useful next action rather than expose provider configuration internals.

Standards 5–7 can later receive stronger step guidance and shorter visible instructions; Standards 8–10 can default to more compact chapter navigation. Use the same underlying system and allow display preferences. Do not build unsupported grade-specific curricula as part of a visual redesign.

## 6. Relevant onboarding

Onboarding collects only what affects the immediate learning experience. Target three short screens, with optional choices skippable and Back always available.

1. **Your study space:** preferred name; confirm Maharashtra Board and English medium; show Standard 9 as the available curriculum. Standards 5–8 and 10 are clearly marked unavailable/upcoming and cannot create unsupported lessons. Existing users see their saved profile, not a reset.
2. **Your languages:** separate interface language from explanation language. Offer English, Hindi and Marathi UI copy once translated and reviewed; explanations additionally support Hinglish. Default explanation behavior remains Hindi for Hindi, Marathi for Marathi, English for other subjects. Students can choose explicit subject overrides; changing UI language alone must not change a saved lesson's narration.
3. **Start somewhere:** pick a subject and optionally a chapter, then enter the subject/home screen. Allow “Choose later”. Do not request microphone permission until the student presses the microphone control.

Use a small optional sound check with a visible Play action when preparing for the first lesson; it is not a prerequisite for onboarding. Explain that typed doubts and captions are available. Optional interests/pace can remain in teaching settings rather than lengthening signup.

The interface should say “AI teacher” clearly and retain access to textbook sources. The current single student profile should not be presented as a parent-management system; parent dashboards are separate future scope.

## 7. First-login application tour

After setup, automatically present a short welcome step with **Show me around** and **Skip**. This counts as the first-login introduction without forcing a long overlay sequence. A four-step home tour introduces:

1. Subjects: choose what to study.
2. Continue learning: return to the last chapter; if there is no lesson yet, highlight the first-lesson action instead.
3. Practice and Notebook: revise and find saved work.
4. Progress and Help: see real learning activity and replay the tour.

When the student first opens a classroom, present a separate short contextual guide to the topic index, playback/scene controls, Explain in and Ask a doubt/Resume. It runs before narration starts, or pauses current playback first. It must not start microphone capture or call the AI just to demonstrate a feature.

Tour requirements:

- Visible Next, Back, Skip/Close and step count; Escape dismisses and returns focus appropriately.
- Keyboard and screen-reader access, deliberate focus management, readable labelled popovers and no inaccessible highlighted targets.
- Stable `data-tour` anchors; wait for route/data readiness; handle missing or unavailable targets without getting stuck.
- Mobile placement must leave the highlighted control visible; no automatic opening of a drawer under another modal.
- Reduced motion, explicit placement recalculation on resize, cleanup on route changes/unmount, and no competing tour instances.
- Save progress per authenticated account and tour version. Refresh can offer Resume; logout/account switching cannot leak tour or setup state to another student.
- Skipping is a deliberate saved state. The tour does not return on every login. Replay is always available from Help.
- Existing accounts receive a dismissible “Welcome to AntraAI” introduction to changed navigation. They do not repeat full onboarding or lose learning history.
- A failed preference save must not trap the student. Keep an account-scoped pending local change and retry visibly; never report a server save as successful before acknowledgement.

Implement a small `TourProvider` wrapper around the chosen library, with tour definitions separate from page components. Lazy-load the library when a tour is actually shown. Verify accessibility in the rendered app; do not assume a spotlight overlay is accessible by default.

## 8. Implementation architecture and migrations

Keep React/Vite, Express, SQLite and existing AI adapters. Avoid framework migration for a design change.

| Area | Planned work |
| --- | --- |
| Branding | `shared/brand.mjs`, `src/brand/Brand.jsx`, original assets under `public/brand/`, `index.html`, OTP subject/display name, recording renderer and exported-document headings |
| Foundations | Split tokens, base controls, navigation and page styles into scoped files; gradually replace legacy styles rather than append more global overrides |
| App shell | Extract shell and navigation from `src/App.jsx`; introduce responsive `StudyDock`, `BottomNav`, page header and contextual panels |
| Screens | Split large `src/pages.jsx` into subject, chapter, practice, notebook, progress and profile modules with stable data contracts |
| Classroom | Restyle `src/Classroom.jsx` and scene components around existing player hooks; protect source, speech, question and resume behavior |
| Onboarding | Dedicated routes, UI translations and saved setup state; preserve the intended deep link through login/setup |
| Tours | `src/tour/` definitions, accessible wrapper, anchor registry and versioned progress APIs |
| Tests | Extend auth, curriculum, tour ownership/persistence, responsive navigation, teaching/recording flows and visual checks |

Proposed additive data model:

- `onboarding_state(user_id, version, status, step_id, preferred_subject_id, completed_at, updated_at)`.
- `tour_progress(user_id, tour_id, version, status, step_id, updated_at)` with a unique user/tour/version key; status is not-started, in-progress, completed or skipped.
- Explicit interface-locale setting, distinct from existing explanation settings. Optional per-subject explanation preferences with server validation. Precedence: explicit lesson choice → saved subject preference → subject default. Existing lessons keep their stored language.

Use authenticated, validated GET/PUT endpoints; derive the user ID from the session. Reject unavailable standards, invalid subject IDs and unknown tour steps. Make progress writes idempotent and define concurrent-tab behavior so an old step cannot undo a completed/skipped tour.

Public rebranding must not rename the database file, alter IDs or invalidate sessions. Preserve existing cookie/storage identifiers initially or migrate them deliberately. Update the SMTP display name while keeping the configured sender address and credentials. Keep `.env` values private. Inventory render caches containing old branding and version regenerated recording assets; do not silently replace a published video.

## 9. Accessibility, performance and validation

Target WCAG 2.2 AA behavior. Normal text needs at least 4.5:1 contrast and large text 3:1. Adopt a product target of 44–48px for frequent touch controls, while WCAG's AA minimum criterion is 24px with specified exceptions. Sources: [contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

Ensure sticky navigation, captions and tour panels do not hide focused controls. The board should fit at normal settings, but large-text/zoom accessibility takes priority over forcing everything into one viewport. Paginate explanations or offer Reading view; never silently clip text or shrink it to illegibility. Sources: [focus not obscured](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html), [reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).

Validate at 390×844, 768×1024, 1366×768 and 1440×1000, plus 320px reflow, 200% zoom, mobile keyboard, landscape, long chapter titles and Hindi/Marathi mixed-script content. Check tablet touch use as well as desktop mouse/keyboard.

Measure the current bundle after baseline recovery. Lazy-load tours and page-specific code; self-host only required font weights/scripts; avoid adding GSAP/Motion unless an approved interaction needs it. Set a review gate for more than 30KB gzip additional initial-route JavaScript, not a claim about an unmeasured current bundle. Test constrained-network loading and unavailable cloud speech with real visible fallbacks.

Before declaring the redesign complete, run:

1. Existing server and browser regression suites after restoring a trusted baseline; prior 39/19 results are historical, not a current pass.
2. New-user OTP → onboarding → skippable tour → first chapter, including refreshing and navigating Back.
3. Returning-user upgrade introduction, dismissal, account switching, explicit replay and cross-device state.
4. All subject defaults and overrides; no regression to English for Hindi chapters.
5. Chapter playback, doubt interruption/resume, source access, audio replay, notes, recorded timestamp doubts and language variants.
6. Keyboard/screen-reader tour checks and automated accessibility checks; manually review results rather than claim automatic certification.
7. Source/asset scan and rendered checks for residual YoLearn branding, broken links, unreadable focus and unexpected board scrolling.
8. A small consented usability pilot across younger and older students, with a teacher reviewing terminology and language copy. Ask students to resume a chapter, change explanation language, ask a doubt, find notes and replay help. Record task success and confusion; do not infer educational improvement from visual preference alone.

## 10. UX acceptance contract

The redesign succeeds when students can learn comfortably and find their way without assistance. Visual polish alone is not acceptance. The following are proposed design and validation targets, not measured results.

| Student task | Required experience | Acceptance check |
| --- | --- | --- |
| Start studying | Home → subject → chapter → Begin, with no mandatory teacher selection or repeated language form | At most three primary selections from the loaded home screen to requesting the chosen chapter lesson; setup and optional tours are separate |
| Continue studying | A labelled Resume action includes chapter, topic and explanation language | One action from Home; restore the saved learning position without restarting the chapter |
| Understand location | Subject, chapter, topic and scene are visible at the relevant level | Student can identify where they are and how to return without opening Help |
| Ask a doubt | One clear question action pauses the explanation and keeps chapter context | Answer in the contextual area; one Resume action returns to the saved lesson position |
| Change language | Explain in remains visible and the effect of changing it is understandable | Brief inline copy explains that the matching topic restarts in the chosen language; preserve previous progress and label language variants clearly in history |
| Use a phone | Main actions remain reachable with readable text and the keyboard open | No obscured Send, Resume or playback controls; no horizontal page scrolling at supported widths |
| Read the board | Normal teaching uses fitted scenes with explicit navigation | No routine board scrolling, clipped content or shrinking text to force a fit; accessible Reading view handles larger text |
| Save and return | Notes, questions and selections survive the transitions where students reasonably expect them to | Preserve drafts when closing a panel or moving between its tabs; display save failure and allow retry without losing the draft |
| Recover from a failure | The student knows what happened and what to do next | Useful retry/return action, preserved context and input, no endless spinner or duplicate lesson/submission on repeated clicks |
| Skip guidance | Onboarding and tours help without becoming obstacles | Optional steps can be skipped; dismissed tours stay dismissed; core tasks remain discoverable with the tour skipped |
| Recognize availability | Ready, preparing, unavailable and failed content look and read differently | No fake percent-complete indicator, playable empty recording or misleading Start action for an unsupported standard |

### Interaction rules to resolve before detailed styling

- Give each screen one visually dominant next action; put secondary actions near the content they affect. The chapter hub can offer multiple modes without presenting four equally prominent competing buttons.
- Use consistent student-facing language: “Subjects”, “Chapters”, “Ask a doubt”, “Saved notes” and “Continue learning”. Avoid exposing terms such as packages, providers, branches or content revisions in ordinary flows.
- Navigation Back should retain subject filters, chapter selection and list position. Distinguish leaving a lesson from completing it. Closing a panel should not end teaching or lose a draft unexpectedly.
- Loading should acknowledge the student's action immediately. Show the actual known state, such as preparing the topic, and keep navigation available where safe. Slow preparation must offer a way to return later; never invent an ETA or percentage.
- A language change creates a separate prepared variant today. The redesigned interface must explain the topic restart and group related variants so the student's recent history does not look like unrelated duplicate chapters. Switching languages during a doubt must preserve the original doubt and offer a clear route back.
- Avoid surprise audio. Starting/replaying teaching is intentional; browsing, opening a tour and changing a general preference do not automatically start narration. After a lesson-language change, prepare the topic and expose an explicit Play/Continue action.
- Use confirmations for consequential actions or unsaved work, not every navigation step. Provide undo for reversible deletion where supported. Keep feedback near the affected control and avoid stacking transient messages over the board.
- Use consistent layouts across age groups. More guidance for younger students should not mean smaller usable space, forced animation or unfamiliar navigation. Test the sidebar idea against a simpler labelled alternative if students struggle with it.

### Review sequence and usability gate

Before implementing the visual system across every screen, review the complete first-use and returning-student journeys as low-detail flows. Then review desktop/mobile compositions for Home, a chapter hub and the classroom together, including a doubt, an error and a long Hindi/Marathi title. Resolve confusing labels and unnecessary steps before polishing decoration.

During implementation, turn that agreed flow into a small working slice before rolling it across the application. Evaluate it with the tour skipped as well as completed. In the proposed pilot, aim for at least four of five participants to complete each core task without moderator instruction; treat this as a directional check, not statistically representative research. Any lost work, blocked exit, inaccessible core control or unexpected audio is a release blocker regardless of the aggregate result. If student testing is not available, document that limitation and do not describe internal testing as student validation.

Plan finalization means agreement on the main journeys, navigation labels, language behavior, onboarding/tour scope and these acceptance criteria. Application implementation starts only after the user's explicit go-ahead. Planning refinements do not authorize code changes.

## 11. Delivery order and acceptance gates

| Stage | Deliverable | Exit condition |
| --- | --- | --- |
| 0. Recover baseline | Verified curriculum manifest, backup and working local app | Existing curriculum and core flows can be tested without inventing content |
| 1. Brand and design proof | Three vector logo studies; selected identity; tokens; first-use/returning flows; desktop/mobile home, chapter hub and classroom compositions | Clear core journeys before visual rollout; recognizably AntraAI, readable in three scripts, logo works small and monochrome |
| 2. Foundations and navigation | Brand components, study dock, bottom navigation and route adapters | Main destinations/deep links work with keyboard, touch and existing accounts |
| 3. Main learning screens | Home, subjects, chapter hub, classroom, recordings, practice, notebook, progress and account | Every existing useful feature is reachable; teaching controls and saved state remain functional |
| 4. Onboarding and tours | Persistent setup, language settings, home/classroom tours, upgrade introduction | First-use behavior, skip, resume, replay and account isolation all pass |
| 5. Polish and release checks | Empty/error states, copy, accessibility, performance, asset cleanup and pilot findings | No unexplained regressions; honest content availability; no copied YoLearn identity in student-facing UI |

Implementation should produce actual usable screens at each stage, with before/after captures once the app boots. Do not call a CSS-only skin a complete redesign, or treat an installed tour package as a completed onboarding flow.

The next authorized implementation should begin with baseline recovery and the logo/design proof. This plan does not implement the new brand, create final logo assets, expand the curriculum or publish lectures.
