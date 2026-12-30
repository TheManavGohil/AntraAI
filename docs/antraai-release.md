# AntraAI redesign implementation

Implemented 30 December 2026. This document records shipped behavior and the limits of validation.

## Student experience

- Original stepped-A vector symbol and path-drawn wordmark, monochrome/reversed/stacked variants, favicon/app icons, and a construction/usage sheet under `public/brand/`. The logo is code-authored with AI assistance; no bitmap generator or stock logo is used.
- A paper, ink-blue and amber visual system with self-hosted DM Sans and Noto Sans Devanagari, subject emblems, larger readable action labels, and responsive layouts.
- Five main destinations: Home, Subjects, Practice, Notebook and Progress. Desktop has a study dock and subject shortcuts; mobile has labelled bottom navigation. Old tutor links resolve to the relevant subject/chapter, and earlier book/resource/player links remain usable.
- Home leads with Resume for returning students or Choose a subject for first-time students. Subjects groups official textbooks and chapter lists; chapter hubs offer teaching, recorded lectures, the official PDF and practice. Unpublished recordings retain an explicit unavailable state and a usable alternative.
- The primary chapter learning action appears above introductory copy on phones. Classroom scenes retain the fitted board, source pages, voice controls, topic/scene navigation and contextual doubts. AntraAI branding replaces the old mascot, tutor portraits and navigation artwork.
- Notebook groups notes and resources, with subject/category/search filters in the URL, links back to source lessons, and explicit confirmation before deleting a note. Progress groups language variants and distinguishes completed classes, practice results and opened recordings.
- Question/note drafts are retained in account- and lesson-scoped local storage. Language switching creates a pinned-language variant; earlier explanations/doubts remain linked, and the prepared translated topic waits for the student's Play action.

## First use and account compatibility

New accounts receive three setup steps: preferred name and curriculum confirmation, language choices, and an optional first subject. Required setup remains Standard 9 / Maharashtra Board / English medium. The planned Standards 5–10 audience is identified without enabling unavailable curricula.

App locale currently localizes the core navigation and setup flow in English, Hindi and Marathi. Some secondary screen copy and existing study tools remain English; this is not a claim of a fully translated interface. Generated teaching uses the selected explanation language. Explicit lesson choices override saved per-subject choices, which override Hindi/Marathi/English subject defaults.

Home and classroom have separate contextual tours. Tours are skippable, resumable, versioned per account, and replayable from Help or the classroom compass. The tour dialog is loaded only when needed. It uses native modal semantics, explicit focus wrapping/restoration, measured placement, reduced-motion support and stable anchors. Opening it pauses narration; touring does not call the AI or enable microphone capture.

Accounts that predate the migration keep their setup/profile and receive a dismissible AntraAI navigation introduction. New SQLite tables hold preferences, setup state, tour state and language-variant links. Existing IDs, database location, sessions, chapter/source revisions and teacher voice assignments are retained. Preference writes reject stale revisions; completed/skipped tours cannot be overwritten by stale progress. Failed tour saves can be retried from account-scoped pending storage.

The OTP subject and configured email display name use AntraAI. The existing sender address and credentials were preserved. Recording rendering and app/browser metadata use the new brand. Published recordings are never silently overwritten.

## Curriculum recovery

The damaged manifest contained only `suggets`. Before editing, source files and the SQLite database were backed up under `data/backups/before-antraai-*`. The manifest was reconstructed from saved official download metadata and each index's exact embedded chapter manifest. Every local PDF's SHA-256 matches its saved metadata/index. All 11 books and 162 chapter mappings were recovered without inventing chapter ranges. See [verification report](curriculum-recovery.json).

## Verification

Verification covers real Express/SQLite operations and the production frontend in Chromium with controlled teaching/audio responses. It does not establish new real-provider quota availability, educational effectiveness or a completed student usability pilot.

- Server regression suite: 41 checks passed, including existing authentication, grounding, private notes, source revisions, audio, chapter and recording boundaries; new tests cover legacy-account migration, setup/tour ownership, stale writes, language preference precedence and related lesson variants.
- Final full production-frontend browser run: **25 / 25 passed**, including accessibility, tours, mobile navigation, notebook recovery, teaching and audio. Five follow-up onboarding/tour/notebook checks also passed, and the final accessibility audit passed with no violations in its selected WCAG rules across login, home, subjects, chapter lists/hubs, Notebook, Progress, Practice, recordings and the tour. Together, the suite now contains 25 browser checks. The accessibility test also verifies focus wrapping, Escape dismissal, 320px reflow and a visible mobile chapter start action.
- Production build passes. The new main application chunk is approximately 59KB gzip, compared with approximately 46KB before the redesign. The approximately 1.4KB gzip tour dialog loads separately. This stays below the plan's 30KB additional-initial-JavaScript review threshold.
- Browser checks include mobile fitted boards, original voice identities, interrupted doubts/resume, source previews, recording availability, preference persistence, first-login guides, direct-link compatibility and mobile navigation.
- Accessibility review uses axe-core WCAG-tagged rules plus explicit keyboard/focus checks and 320px reflow. Automated results do not constitute accessibility certification or replace assistive-technology/user testing.

The app remains available locally with `npm run dev` at `http://localhost:3000`. Existing users can choose Help & tour to replay the introduction. Original logo exports are in `public/brand/`, and font license notices are in `public/legal/`.
