# AntraAI

AntraAI is a chapter-led study space for Maharashtra Board students. The redesigned app includes an original vector identity, responsive subject navigation, chapter hubs, Notebook, Progress, saved onboarding preferences and first-use tours. See [the redesign release notes](docs/antraai-release.md) and [logo assets](public/brand/usage.md).

A working React/Vite, Express and SQLite learning app centered on textbook-grounded live teaching. The active curriculum is **Maharashtra State Board, Class 9, English medium**. English, Hindi, Hinglish and Marathi are explanation languages, independent of textbook medium. Classes 5–10 are the planned range; only Class 9 is enabled.

## Portable Azure deployment

The production stack uses Docker Compose, PostgreSQL, durable filesystem storage, a separate teaching worker and invite-only password login without SMTP. Follow the [Azure deployment and migration runbook](docs/azure-deployment.md). The same images and encrypted data export can move to another Linux Docker host. Local development can continue using SQLite; production data is imported explicitly.

## Run locally

Use Node 22.13+ and Poppler (`pdftotext`, `pdfinfo`, `pdftoppm`).

```bash
npm ci
npm run setup
npm run books:download
npm run books:import
npm run dev
```

Open **http://localhost:3000**. Existing `.env`, SMTP settings and accounts are preserved. Development codes appear in the server terminal only when SMTP is unconfigured. See [email setup](docs/email-setup.md).

The Git repository contains application source, curriculum metadata and setup tools. Secrets, account databases, downloaded PDFs, extracted textbook indexes, generated recordings and local caches are excluded. On a fresh clone, run the download/import steps above to populate the official textbook collection, and configure your own server-side provider and SMTP credentials in `.env`. Reviewed external images stored in `data/visual-assets/` must also be restored or supplied separately using their registry provenance; see [chapter authoring](docs/chapter-authoring.md).

## Textbooks and curriculum

The official collection lives in `ebook/maharashtra/class-09/english/`. [The manifest](curriculum/maharashtra-9.json) records official eBalbharati IDs, source URLs, class, medium, catalog year, edition notes, stable chapter IDs, printed pages and PDF page ranges.

Included main books: Mathematics Parts 1 and 2, Science and Technology, History and Political Science, Geography, English Kumarbharati, Marathi Aksharbharti and Hindi Lokbharati. Marathi/Hindi are language-course choices. Defence Studies, Self Development and Art Appreciation, and Water Security appear separately as additional subjects. Other language-course alternatives in the official catalog are not assigned automatically.

The downloader validates PDFs, records provenance/checksums and skips existing files. The importer validates chapter ranges, extracts text and checks basic text coverage. A chapter with insufficient text remains PDF-only. Mathematical symbols, tables, diagrams and translations still require editorial quality review; passing text coverage is not a guarantee that every formula was extracted perfectly. Imported original PDFs and indexes are preserved under `ebook/revisions/` and `data/books/revisions/`, keyed by content hash. Lessons pin that edition. The original user-supplied `ebook/science_ninth.pdf` remains preserved.

Download and import the collection locally; the PDFs and indexes are not distributed in Git. Commands are repeatable. `BOOKS_DIR` and `BOOK_INDEX_DIR` override their roots. Add/update verified metadata in the manifest before importing a new book. For a replacement edition preserve the old revision; do not delete revision files referenced by saved lessons.

For an unreadable page:

```bash
npm run books:ocr -- <book-id> <PDF-page> eng
# Hindi: hin; Marathi: mar. First use fetches OCR language data.
```

Review the candidate in `data/ocr-cache/` against its PDF, correct any mistakes, set `reviewed` to `true`, then rerun `npm run books:import`. Candidates are bound to the PDF checksum; unreviewed/mismatched OCR is not used.

## Teaching and voice

Every new class and resource requires a valid book/chapter. SQLite full-text search retrieves chapter passages, including adjoining pages; multilingual queries are translated/resolved using recent conversation. Each answer selects IDs from retrieved textbook excerpts. The server resolves those IDs to exact source quotes and page numbers. An additional model check assesses claims and worked solutions before saving. Constrained structured output prevents invented excerpt IDs; invalid references are rejected. Missing/unsupported evidence yields a limitation or a rejected resource, rather than a general-knowledge fallback. Model validation reduces errors but still needs evaluation with teachers.

Choose **Teacher → Textbook → Chapter → Explanation language → Start Live class → Begin lesson**. Click a reference to open its PDF page beside the whiteboard. Notes are linked to lesson IDs. Older classes without textbook context remain readable but cannot generate new teaching.

New classes default to **Hindi for Hindi, Marathi for Marathi, and English for other subjects**, independently of the profile language or textbook medium. An explicit explanation choice overrides that default. Every live classroom has an **Explain in** selector beside the whiteboard for English, Hindi, Hinglish and Marathi. Switching prepares a separate language variant of the class and restarts the topic nearest the current textbook pages; it does not translate an already playing audio file. The previous class, questions and progress stay saved in history. Existing classes retain their saved language until changed with the selector.

**Begin lesson now prepares a complete chapter outline and teaches ordered subtopics**, with developed explanations, worked examples/interpretation, application and recap. The topic menu supports direct access and separate resume positions. Typed and microphone doubts pause the chapter and open a contextual answer/scratchboard; Resume lesson returns to the original position. Older active classes can select Teach the complete chapter.

A subject visual catalog automatically selects equations, geometry, processes, timelines, comparisons, story/vocabulary cards, illustrations and approved images. Hindi/Marathi language-course boards retain their native script. Initial assets include a textbook illustration and an attributed public-domain Charlotte Brontë portrait. Other images can be added through the reviewed registry.

**Recorded lectures** includes chapter playlists, saved viewing progress, authenticated seeking, captions and timestamp-aware live doubts. The operator pipeline renders actual MP4s from prepared scenes and saved narration. See [preparation commands and limitations](docs/chapter-authoring.md). No chapter videos are published yet: Gemini's speech quota blocked the first real recording. Complete scripts and selected cross-subject topics have been prepared; the remaining content/media rollout still requires preparation and review.

The live classroom now presents a versioned sequence of fitted scenes, with Previous/Next, a scene overview, Replay step and Show complete scene. Drawing progresses with saved scene narration. Reviewing a prior scene pauses teaching and offers Resume teaching. On narrow screens, Diagram and Explanation/Question views share the available space. Reading view is an explicit overflow fallback; textbook pages and long transcripts stay in their own panels.

Reflection of Light includes mirror sign conventions, mirror comparison, an original everyday-mirror illustration and a plane-reflection diagram with an angle control. Coordinates and process flows also have templates. Scientific templates require matching retrieved source terms as well as the model accuracy review; geometry is calculated by the app. The general scene player works across textbooks, while more reviewed subject-specific templates can be added.

Checks in new sequences are graded on the server. Hints and feedback can be spoken with the tutor's voice. Scene progress and attempts persist in SQLite; reloading restores a paused scene. Class controls provide teaching pace, optional example interests and reduced motion, with a reset option. Recent practice in the same chapter informs later explanations. Lesson plan provides notebook export. Experiment angle changes are session-local. Old saved boards remain readable through a compatibility adapter.

Requests for images, diagrams, examples or simpler explanations retain the last successfully taught concept and its source pages, including after a refused reply. Visual answers can include original simplified schematics and images of cited pages from the lesson's pinned PDF edition. Page previews are rendered with Poppler and cached in `data/book-pages/`; the PDF reader is the fallback if rendering fails. Schematics and illustrative examples still pass the evidence and accuracy checks. The tutor does not interpret unprovided textbook imagery; it reasons from the extracted text.

**Class controls → Connect microphone** enables question/answer conversation. Microphone questions use the same server retrieval, validation and persistence as typed questions. Speech is generated only from a saved server answer. Browser speech recognition supplies questions when available; MediaRecorder with silence detection and provider transcription is the fallback. Recognition pauses while the teacher speaks; Raise hand interrupts playback. Microphone access needs HTTPS or localhost. Teacher speech uses cloud TTS with distinct voices; typed lessons retain device read-aloud if cloud audio fails. See [teacher voices](docs/teacher-voices.md).

Study tools, quizzes and short recaps use a selected textbook chapter. Student notes/explanations can be assessed but are not additional authorities. External video-transcript notes are disabled in this curriculum. AI practice is labeled separately from official exercises. Quiz answers remain hidden until server grading.

## Provider configuration

```dotenv
AI_PROVIDER=gemini
GEMINI_API_KEY=your_project_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
GEMINI_TTS_MODEL=gemini-3.8-flash-lite-tts
GEMINI_TRANSCRIBE_MODEL=gemini-3.1-flash-lite
```

Gemini receives one retry for transient failures. A temporarily busy text model can fall back to the configured fallback model using the same account. Quota/access errors never trigger fallback or key rotation. TTS uses the Gemini Interactions API and returns WAV audio. `GEMINI_LIVE_MODEL` is retained for legacy diagnostics but is not the classroom answer path.

OpenAI can be selected later with `AI_PROVIDER=openai` and `OPENAI_API_KEY`. Its text, speech and transcription adapters use `OPENAI_MODEL`, `OPENAI_TTS_MODEL` and `OPENAI_TRANSCRIBE_MODEL`. `VOICE_PROVIDER` can independently select either provider. Curriculum, accounts, saved lessons and grading are independent of provider choice. Keys remain on the server; classrooms receive neither permanent keys nor direct answer-generation credentials. See [.env.example](.env.example).

## Verification

AntraAI redesign verified on 30 December 2026: **41 server tests and 25 browser checks pass**, including WCAG-tagged accessibility rules, modal keyboard behavior, first-login setup/tours, mobile chapter actions, saved notebook filters, existing teaching, audio and language switching. Production build and runtime branding asset checks pass. See [the release record and validation limits](docs/antraai-release.md).

```bash
npm test
npm run test:e2e
npm run check:ai
npm run check:scenes
npm run check:voice -- --tutor=dev --language=Marathi
npm run check:recording
```

Verified after the subject-language update on 30 December 2026: 39 server/provider/audio tests and all 19 browser checks passed (18 in the suite, plus the corrected default-language check rerun). The offline MP4 check also passed with seven visual types, including an attributed portrait, audible decoded audio, captions and scene timestamps. Real cross-subject chapter preparation and a non-reflection visual doubt passed; actual lecture narration is currently quota-blocked. The earlier scene release passed 35 server tests and 13 browser tests. The production build passes. Real Gemini scene generation, textbook citations, saved-scene audio, cached replay, progress restore and private grading passed `npm run check:scenes`. The scene implementation covers deterministic reflection geometry, private grading, duplicate submissions, progress revisions, shared audio, review/resume and mobile layouts. See `npm run check:scenes` for an explicit real-provider sequence/audio check. The previous baseline was verified on 29 December 2026 with 31 server/provider/audio tests and 11 browser tests. A real Gemini reproduction of the visual follow-up in Reflection of Light retained Cartesian sign conventions, supplied a schematic and example, and cited printed page 125 (PDF page 135). The earlier real lesson/follow-up/quiz/refusal and Marathi speech/transcription checks also passed.

Normal API/browser tests use controlled provider responses, isolated accounts and an in-memory database. They do not consume your API quota. Browser audio tests decode a deterministic signal through the real Web Audio output graph. Set `CHROMIUM_PATH=/absolute/path/to/chrome` to use an existing Chromium installation. Explicit AI/voice checks use the configured provider and consume quota (`check:recording` is offline): AI checks exercise real textbook lessons, history, references, quiz grading and unrelated-question handling; voice checks generate real speech and transcribe it.

## Data and production

`data/yolearn.sqlite` stores accounts, sessions, lessons, turns/boards, notes, resources, attempts and activity. The migration preserves earlier profile values in `legacy_profile`, applies the active Maharashtra/Class 9 scope and retains learning history. Keep database backups and `.env` private. Preserve PDF/index revision folders alongside the database.

```bash
npm run build
npm start
```

Production deployment now uses `DATABASE_URL` (PostgreSQL), `AUTH_SECRET`, HTTPS and `APP_ORIGIN`. `AUTH_MODE=invite-password` supports the pilot without SMTP. The Compose stack has web, worker, PostgreSQL and Caddy services; video rendering has a separate optional image/profile. Durable files live on the mounted data disk, and textbooks are provisioned separately from image builds. See the [tested deployment and recovery workflow](docs/azure-deployment.md) and [architecture plan](docs/portable-deployment-plan.md).

The repository includes versioned database migrations, a verified SQLite importer, private local data export, encrypted backup/restore scripts, CI checks and a manual container-publishing workflow. Existing local `.env`, SQLite records and mail login remain available; they are not silently switched to the pilot database.

The application does not yet include payments, subscriptions, school administration or other grades. Retrieval does not visually interpret arbitrary PDF figures; teachers direct students to the source page when needed. Generic PDF upload and automatic textbook edition updates are not included.

Reference artwork and textbooks remain third-party works. See [reference analysis and REA findings](docs/reference-analysis.md) for the original product inspection. Sources: [official eBalbharati library](https://books.ebalbharati.in/), [Gemini structured outputs](https://aistudio.google.com/docs/structured-output), [Gemini speech generation](https://aistudio.google.com/docs/speech-generation).
