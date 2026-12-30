import { configureRuntime } from "../server/runtime.mjs";
configureRuntime();
// Operator-only authoring workflow; no student endpoint can bulk-publish media.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createAI } from "../server/ai.mjs";
import { createBookLibrary } from "../server/books.mjs";
import { openDatabase } from "../server/db.mjs";
import {
  createChapterService,
  chapterVersion,
} from "../server/chapter-service.mjs";
import { tutors } from "../server/catalog.mjs";
import { defaultTeachingLanguage } from "../shared/teaching-language.mjs";
const args = Object.fromEntries(
  process.argv.slice(2).map((s) => {
    const [k, ...rest] = s.replace(/^--/, "").split("=");
    return [k, rest.length ? rest.join("=") : true];
  }),
);
if (!args.book || args.chapter === undefined) {
  console.error(
    "Usage: npm run chapters:prepare -- --book=BOOK_ID --chapter=0 --language=English [--all-topics] [--record] [--publish --reviewer=NAME]\nChapter is zero-based. Use --topic=0 to prepare only one subtopic. Drafts remain unpublished until review and --publish.",
  );
  process.exit(1);
}
const ai = createAI({
    onInvalidOutput: (issues) =>
      console.error("Validation:", JSON.stringify(issues)),
  }),
  bookLibrary = createBookLibrary(),
  db = await openDatabase();
const book = bookLibrary.catalog.find((b) => b.id === args.book),
  chapterIndex = Number(args.chapter),
  language = args.language || defaultTeachingLanguage(book?.subject);
if (
  !book ||
  !Number.isInteger(chapterIndex) ||
  !book.chapterDetails[chapterIndex] ||
  !["English", "Hindi", "Marathi", "Hinglish"].includes(language)
)
  throw new Error(
    "Choose a valid book, zero-based chapter and explanation language.",
  );
const tutor = tutors.find((t) =>
  book.tutorId ? t.id === book.tutorId : t.subject === book.subject,
);
const renderTopic = args.record
  ? (await import("../server/chapter-video.mjs")).renderChapterVideo
  : undefined;
const service = await createChapterService({
  db,
  ai,
  bookLibrary,
  tutors,
  renderTopic,
  runJobs: true,
  onJobError: (e) => {
    let message = e.message;
    for (const k of [
      process.env.GEMINI_API_KEY,
      process.env.OPENAI_API_KEY,
    ].filter(Boolean))
      message = message.replaceAll(k, "[redacted]");
    console.error("Preparation diagnostic:", message);
  },
});
const userId = "chapter-authoring-operator";
await db
  .prepare(
    "INSERT INTO users(id,email,name) VALUES(?,?,'Chapter preparation') ON CONFLICT DO NOTHING",
  )
  .run(userId, "chapter-preparation@local.invalid");
const lessonId = `authoring-${chapterVersion}-${args.book}-${chapterIndex}-${language}`;
const source = bookLibrary.inventory(book.id, chapterIndex);
await db
  .prepare(
    "INSERT INTO lessons(id,user_id,topic,subject,tutor,language,source_book,source_chapter,source_revision,source_chapter_id) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
  )
  .run(
    lessonId,
    userId,
    source.title,
    book.subject,
    tutor.id,
    language,
    book.id,
    chapterIndex,
    source.revision,
    source.chapterId,
  );
const lesson = await db
  .prepare("SELECT * FROM lessons WHERE id=?")
  .get(lessonId);
try {
  console.log(`Preparing ${book.title}: ${source.title} (${language})`);
  let state = await service.ensure(lesson);
  await service.drain();
  state = await service.state(lesson);
  if (state.status === "failed") throw new Error(state.error);
  const selected =
    args["all-topics"] || args.publish
      ? state.topics
      : [state.topics[Number(args.topic || 0)]];
  if (selected.some((t) => !t)) throw new Error("Choose a valid topic index.");
  for (const t of selected) {
    console.log(`Topic ${t.position + 1}/${state.topics.length}: ${t.title}`);
    if (t.status !== "ready") await service.enqueue(state.id, t.id, "topic");
    await service.drain();
    const saved = await service.topicFor(state.id, t.id);
    if (saved.status !== "ready")
      throw new Error(saved.error || "Topic preparation failed.");
    if (args.record && !saved.media) {
      console.log("Preparing narration and rendering video…");
      await service.enqueue(state.id, t.id, "media");
      await service.drain();
      if (!(await service.topicFor(state.id, t.id)).media) {
        const job = await db
          .prepare(
            "SELECT error FROM chapter_jobs WHERE topic_id=? AND kind='media'",
          )
          .get(t.id);
        throw new Error(job?.error || "Video preparation failed.");
      }
    }
  }
  state = await service.state(lesson);
  const review = resolve(
    process.env.CHAPTER_REVIEW_DIR || "data/chapter-reviews",
  );
  mkdirSync(review, {
    recursive: true,
  });
  const report = {
    ...state,
    topics: await Promise.all(
      state.topics.map(async (t) => ({
        ...t,
        board: JSON.parse(
          (await service.topicFor(state.id, t.id)).board || "null",
        ),
      })),
    ),
  };
  writeFileSync(
    resolve(review, state.id + ".json"),
    JSON.stringify(report, null, 2),
  );
  if (args.publish) state = await service.publish(state.id, args.reviewer);
  console.log(
    JSON.stringify(
      {
        packageId: state.id,
        title: state.title,
        status: state.status,
        prepared: state.topics.filter((t) => t.status === "ready").length,
        topics: state.topics.length,
        recorded: state.topics.filter((t) => t.media).length,
        reviewFile: resolve(review, state.id + ".json"),
      },
      null,
      2,
    ),
  );
} finally {
  await service.close();
  bookLibrary.close();
  await db.close();
}
