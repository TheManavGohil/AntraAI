import { createHash, randomUUID } from "node:crypto";
import {
  readFileSync,
  existsSync,
  mkdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { resolve } from "node:path";
import { validateOutline, validateTopic } from "./chapter-schema.mjs";
import { publicBoard } from "./teaching-sequence.mjs";
import { publicSource } from "./curriculum.mjs";
import { createBookPageRenderer } from "./book-page-images.mjs";
import { visualObjectIds } from "../shared/visual-catalog.mjs";

export const chapterVersion =
  process.env.CHAPTER_CONTENT_VERSION || "chapter-v4";
export function installChapterTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chapter_packages(id TEXT PRIMARY KEY,book_id TEXT NOT NULL,chapter_index INTEGER NOT NULL,source_revision TEXT NOT NULL,language TEXT NOT NULL,tutor TEXT NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL,outline TEXT,error TEXT,reviewer TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_topics(id TEXT PRIMARY KEY,package_id TEXT NOT NULL REFERENCES chapter_packages(id),position INTEGER NOT NULL,title TEXT NOT NULL,plan TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',board TEXT,error TEXT,media TEXT,UNIQUE(package_id,position));
    CREATE TABLE IF NOT EXISTS chapter_jobs(id TEXT PRIMARY KEY,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT REFERENCES chapter_topics(id),kind TEXT NOT NULL,status TEXT NOT NULL,error TEXT,attempts INTEGER NOT NULL DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_sessions(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT REFERENCES chapter_topics(id));
    CREATE TABLE IF NOT EXISTS chapter_turns(lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,topic_id TEXT NOT NULL REFERENCES chapter_topics(id),turn_id TEXT NOT NULL REFERENCES turns(id),PRIMARY KEY(lesson_id,topic_id));
    CREATE TABLE IF NOT EXISTS chapter_doubts(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,origin TEXT NOT NULL,turn_id TEXT REFERENCES turns(id),updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS chapter_topic_progress(lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,topic_id TEXT NOT NULL REFERENCES chapter_topics(id),scene_id TEXT NOT NULL,review_scene_id TEXT,elapsed REAL NOT NULL DEFAULT 0,parameters TEXT,PRIMARY KEY(lesson_id,topic_id));
    CREATE TABLE IF NOT EXISTS recording_progress(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,package_id TEXT NOT NULL REFERENCES chapter_packages(id),topic_id TEXT NOT NULL REFERENCES chapter_topics(id),seconds REAL NOT NULL DEFAULT 0,intervals TEXT NOT NULL DEFAULT '[]',revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,package_id));
  `);
  if (
    !db
      .prepare("PRAGMA table_info(chapter_jobs)")
      .all()
      .some((c) => c.name === "owner_pid")
  )
    db.exec("ALTER TABLE chapter_jobs ADD COLUMN owner_pid INTEGER");
  if (
    !db
      .prepare("PRAGMA table_info(chapter_sessions)")
      .all()
      .some((c) => c.name === "resume_pages")
  )
    db.exec("ALTER TABLE chapter_sessions ADD COLUMN resume_pages TEXT");
}
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, expose: true });
const hash = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function createChapterService({
  db,
  ai,
  bookLibrary,
  tutors,
  mediaDir = process.env.CHAPTER_MEDIA_DIR || "data/chapter-media",
  renderTopic,
  onJobError,
  renderBookPage = createBookPageRenderer(),
}) {
  installChapterTables(db);
  const root = resolve(mediaDir);
  mkdirSync(root, { recursive: true });
  const assets = JSON.parse(
    readFileSync(
      new URL("../curriculum/visual-assets.json", import.meta.url),
      "utf8",
    ),
  ).assets;
  async function assetHandler(req, res, next) {
    try {
      const asset = assets.find((a) => a.id === req.params.id && a.reviewed);
      if (!asset) throw fail("Teaching image not found.", 404);
      if (asset.file) {
        if (!/^[a-f0-9]{64}\.(jpg|png|webp)$/.test(asset.file))
          throw fail("Teaching image not found.", 404);
        const file = resolve(
          process.env.VISUAL_ASSET_DIR || "data/visual-assets",
          asset.file,
        );
        if (
          !existsSync(file) ||
          createHash("sha256").update(readFileSync(file)).digest("hex") !==
            asset.sha256
        )
          throw fail(
            "Teaching image needs to be restored from its reviewed source.",
            404,
          );
        return res
          .set("Cache-Control", "private, max-age=86400")
          .sendFile(file);
      }
      const image = await renderBookPage(
        bookLibrary.pageInfo(
          asset.bookId,
          asset.chapterIndex,
          asset.page,
          asset.revision,
        ),
      );
      res
        .set("Cache-Control", "private, max-age=86400")
        .type("image/png")
        .sendFile(image);
    } catch (e) {
      if (next) next(e);
      else res.status(e.status || 500).end();
    }
  }

  let working = null,
    closed = false;
  for (const job of db
    .prepare("SELECT id,owner_pid FROM chapter_jobs WHERE status='running'")
    .all()) {
    let running = false;
    try {
      if (job.owner_pid) {
        process.kill(job.owner_pid, 0);
        running = true;
      }
    } catch {}
    if (!running)
      db.prepare(
        "UPDATE chapter_jobs SET status='queued',owner_pid=NULL WHERE id=?",
      ).run(job.id);
  }
  const packageFor = (id) => {
    const p = db.prepare("SELECT * FROM chapter_packages WHERE id=?").get(id);
    if (!p) throw fail("Chapter package not found.", 404);
    return p;
  };
  const topicFor = (pid, tid) => {
    const t = db
      .prepare("SELECT * FROM chapter_topics WHERE id=? AND package_id=?")
      .get(tid, pid);
    if (!t) throw fail("Subtopic not found.", 404);
    return t;
  };
  function enqueue(pid, tid, kind) {
    const jid = hash([pid, tid, kind]);
    db.prepare(
      "INSERT INTO chapter_jobs(id,package_id,topic_id,kind,status) VALUES(?,?,?,?,'queued') ON CONFLICT(id) DO UPDATE SET status=CASE WHEN status='failed' THEN 'queued' ELSE status END,error=CASE WHEN status='failed' THEN NULL ELSE error END",
    ).run(jid, pid, tid, kind);
    pump();
    return jid;
  }
  async function execute(job) {
    const p = packageFor(job.package_id);
    if (job.kind === "outline") {
      const inventory = bookLibrary.inventory(
        p.book_id,
        p.chapter_index,
        p.source_revision,
      );
      const draft = validateOutline(
        await ai.chapterOutline({ inventory, language: p.language }),
        inventory,
      );
      db.exec("BEGIN");
      try {
        for (const [position, t] of draft.topics.entries())
          db.prepare(
            "INSERT OR IGNORE INTO chapter_topics(id,package_id,position,title,plan,status) VALUES(?,?,?,?,?,'pending')",
          ).run(
            hash([p.id, position]),
            p.id,
            position,
            t.title,
            JSON.stringify(t),
          );
        db.prepare(
          "UPDATE chapter_packages SET outline=?,status='planned',error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",
        ).run(JSON.stringify(draft), p.id);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    } else if (job.kind === "topic") {
      const t = topicFor(p.id, job.topic_id),
        plan = JSON.parse(t.plan);
      db.prepare(
        "UPDATE chapter_topics SET status='preparing',error=NULL WHERE id=?",
      ).run(t.id);
      const source = bookLibrary.context(p.book_id, p.chapter_index, t.title, {
        revision: p.source_revision,
        exactPages: plan.pages,
      });
      const approved = assets.filter(
        (a) =>
          a.reviewed &&
          a.bookId === p.book_id &&
          a.revision === p.source_revision &&
          a.pages?.some((n) => plan.pages.includes(n)),
      );
      const raw = await ai.chapterTopic({
        source,
        topic: plan,
        language: p.language,
        tutor: tutors.find((t) => t.id === p.tutor),
        assets: approved,
      });
      writeFileSync(
        resolve(root, `${t.id}-draft.json`),
        JSON.stringify(raw, null, 2),
      );
      const draft = validateTopic(raw, plan, approved);
      const scenes = draft.scenes.map((s, i) => ({
        ...s,
        id: `topic-${t.position + 1}-scene-${i + 1}`,
        objectIds: visualObjectIds(s.visualSpec),
        visualSpec: {
          ...s.visualSpec,
          asset: approved.find((a) => a.id === s.visualSpec.assetId) || null,
        },
      }));
      const board = {
        title: draft.title,
        summary: draft.summary,
        blocks: [],
        diagram: { kind: "none", labels: [], points: [] },
        check: { question: "", choices: [], answer: 0, explanation: "" },
        nextTopics: [],
        supported: true,
        source: publicSource(source),
        citations: source.passages.map((s) => ({
          page: s.page,
          printedPage: s.printedPage,
        })),
        sequence: { version: 1, concept: draft.title, scenes },
        chapterTopic: { packageId: p.id, topicId: t.id, position: t.position },
      };
      db.prepare(
        "UPDATE chapter_topics SET status='ready',board=?,error=NULL WHERE id=?",
      ).run(JSON.stringify(board), t.id);
      const remaining = db
        .prepare(
          "SELECT COUNT(*) n FROM chapter_topics WHERE package_id=? AND status!='ready'",
        )
        .get(p.id).n;
      db.prepare(
        "UPDATE chapter_packages SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      ).run(remaining ? "planned" : "prepared", p.id);
    } else if (job.kind === "media") {
      if (!renderTopic)
        throw fail(
          "Video renderer is not configured. Use the chapter preparation command.",
          503,
        );
      const t = topicFor(p.id, job.topic_id);
      if (!t.board)
        throw fail("Prepare the subtopic before recording it.", 409);
      const result = await renderTopic({
        package: p,
        topic: t,
        root,
        ai,
        tutor: tutors.find((t) => t.id === p.tutor),
        audioFor,
        assetHandler,
      });
      db.prepare("UPDATE chapter_topics SET media=?,error=NULL WHERE id=?").run(
        JSON.stringify(result),
        t.id,
      );
    }
  }
  function pump() {
    if (working || closed) return working;
    working = (async () => {
      while (!closed) {
        const job = db
          .prepare(
            "SELECT * FROM chapter_jobs WHERE status='queued' ORDER BY rowid LIMIT 1",
          )
          .get();
        if (!job) break;
        const claimed = db
          .prepare(
            "UPDATE chapter_jobs SET status='running',owner_pid=?,attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='queued'",
          )
          .run(process.pid, job.id);
        if (!claimed.changes) continue;
        try {
          await execute(job);
          db.prepare(
            "UPDATE chapter_jobs SET status='ready',error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?",
          ).run(job.id);
        } catch (e) {
          onJobError?.(e, job);
          // Store actionable public errors only. Provider credentials/response bodies are never persisted.
          const message = e.expose
            ? e.message
            : e.name === "ZodError"
              ? "The prepared lesson did not match the teaching format. Retry preparation."
              : /^(Chapter outline|A subtopic|Teach before|Scene evidence|Invalid practice|Geometry |Triangle |Subtopic pages|Some chapter)/.test(
                    e.message,
                  )
                ? e.message
                : "Preparation could not finish. Retry this subtopic or inspect the server configuration.";
          db.prepare(
            "UPDATE chapter_jobs SET status='failed',error=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
          ).run(message, job.id);
          if (job.kind === "outline")
            db.prepare(
              "UPDATE chapter_packages SET status='failed',error=? WHERE id=?",
            ).run(message, job.package_id);
          if (job.kind === "topic")
            db.prepare(
              "UPDATE chapter_topics SET status='failed',error=? WHERE id=?",
            ).run(message, job.topic_id);
        }
      }
    })().finally(() => {
      working = null;
    });
    return working;
  }
  function ensure(lesson, { resumePages = null } = {}) {
    if (!ai.chapterOutline || !ai.chapterTopic)
      throw fail(
        "Complete chapter preparation is unavailable for this provider.",
        503,
      );
    const inventory = bookLibrary.inventory(
      lesson.source_book,
      lesson.source_chapter,
      lesson.source_revision,
    );
    const pid = hash([
      inventory.bookId,
      inventory.chapterIndex,
      inventory.revision,
      lesson.language,
      lesson.tutor,
      chapterVersion,
    ]);
    db.prepare(
      "INSERT OR IGNORE INTO chapter_packages(id,book_id,chapter_index,source_revision,language,tutor,title,status) VALUES(?,?,?,?,?,?,?,'queued')",
    ).run(
      pid,
      inventory.bookId,
      inventory.chapterIndex,
      inventory.revision,
      lesson.language,
      lesson.tutor,
      inventory.title,
    );
    db.prepare(
      "INSERT INTO chapter_sessions(lesson_id,package_id,resume_pages) VALUES(?,?,?) ON CONFLICT(lesson_id) DO NOTHING",
    ).run(
      lesson.id,
      pid,
      resumePages === null ? null : JSON.stringify(resumePages),
    );
    const existing = db
      .prepare("SELECT package_id FROM chapter_sessions WHERE lesson_id=?")
      .get(lesson.id);
    const p = packageFor(existing.package_id);
    if (!p.outline) enqueue(p.id, null, "outline");
    return state(lesson);
  }
  function state(lesson) {
    const session = db
      .prepare("SELECT * FROM chapter_sessions WHERE lesson_id=?")
      .get(lesson.id);
    if (!session) return null;
    const p = packageFor(session.package_id);
    const pack = publicPackage(p);
    // Different languages can divide a chapter differently. Match the pinned
    // textbook pages, never translated titles or the old topic's array index.
    const resumePages = JSON.parse(session.resume_pages || "[]");
    const suggested = [...pack.topics].sort((a, b) => {
      const overlap = (topic) =>
        topic.plan.pages.filter((page) => resumePages.includes(page)).length;
      return overlap(b) - overlap(a) || a.position - b.position;
    })[0];
    const doubt = db
      .prepare("SELECT * FROM chapter_doubts WHERE lesson_id=?")
      .get(lesson.id);
    let doubtTurn = null;
    if (doubt?.turn_id) {
      const t = db
        .prepare("SELECT * FROM turns WHERE id=? AND lesson_id=?")
        .get(doubt.turn_id, lesson.id);
      if (t) doubtTurn = { ...t, board: publicBoard(JSON.parse(t.board)) };
    }
    return {
      ...pack,
      currentTopicId: session.topic_id,
      continuing: session.resume_pages !== null && !session.topic_id,
      suggestedTopicId: suggested?.id || null,
      currentProgress:
        db
          .prepare(
            "SELECT * FROM chapter_topic_progress WHERE lesson_id=? AND topic_id=?",
          )
          .get(lesson.id, session.topic_id) || null,
      doubt: doubt
        ? { origin: JSON.parse(doubt.origin), turn: doubtTurn }
        : null,
    };
  }
  function publicPackage(p) {
    return {
      id: p.id,
      title: p.title,
      bookId: p.book_id,
      chapterIndex: p.chapter_index,
      sourceRevision: p.source_revision,
      language: p.language,
      tutor: p.tutor,
      status: p.status,
      error: p.error,
      reviewer: p.reviewer,
      introduction: p.outline ? JSON.parse(p.outline).introduction : "",
      topics: db
        .prepare(
          "SELECT * FROM chapter_topics WHERE package_id=? ORDER BY position",
        )
        .all(p.id)
        .map((t) => ({
          id: t.id,
          title: t.title,
          position: t.position,
          plan: JSON.parse(t.plan),
          status: t.status,
          error: t.error,
          media: t.media ? publicMedia(p.id, t) : null,
        })),
    };
  }
  const publicMedia = (pid, t) => {
    const m = JSON.parse(t.media);
    return {
      duration: m.duration,
      scenes: m.scenes,
      videoUrl: `/api/recordings/${pid}/topics/${t.id}/video`,
      captionsUrl: `/api/recordings/${pid}/topics/${t.id}/captions`,
    };
  };
  function requestTopic(lesson, tid) {
    const st = state(lesson);
    if (!st) throw fail("Start the chapter first.", 409);
    const t = topicFor(st.id, tid);
    if (t.status !== "ready") {
      enqueue(st.id, t.id, "topic");
      return { preparing: true, chapter: state(lesson) };
    }
    const normalized = JSON.parse(t.board);
    for (const s of normalized.sequence.scenes)
      if (s.template === "catalog") s.objectIds = visualObjectIds(s.visualSpec);
    t.board = JSON.stringify(normalized);
    db.prepare("UPDATE chapter_topics SET board=? WHERE id=?").run(
      t.board,
      t.id,
    );
    let mapping = db
      .prepare(
        "SELECT turn_id FROM chapter_turns WHERE lesson_id=? AND topic_id=?",
      )
      .get(lesson.id, tid);
    if (!mapping) {
      const turnId = randomUUID(),
        b = JSON.parse(t.board);
      db.prepare(
        "INSERT INTO turns(id,lesson_id,role,content,board) VALUES(?,?,'assistant',?,?)",
      ).run(
        turnId,
        lesson.id,
        b.sequence.scenes.map((s) => s.narration).join(" "),
        t.board,
      );
      db.prepare(
        "INSERT INTO chapter_turns(lesson_id,topic_id,turn_id) VALUES(?,?,?)",
      ).run(lesson.id, tid, turnId);
      mapping = { turn_id: turnId };
    }
    db.prepare("UPDATE chapter_sessions SET topic_id=? WHERE lesson_id=?").run(
      tid,
      lesson.id,
    );
    const turn = db
      .prepare("SELECT * FROM turns WHERE id=?")
      .get(mapping.turn_id);
    return {
      preparing: false,
      turn: { ...turn, board: publicBoard(JSON.parse(turn.board)) },
      progress:
        db
          .prepare(
            "SELECT * FROM chapter_topic_progress WHERE lesson_id=? AND topic_id=?",
          )
          .get(lesson.id, tid) || null,
      chapter: state(lesson),
    };
  }
  const audioPending = new Map();
  async function audioFor(p, t, scene) {
    const key = hash([
      p.id,
      t.id,
      scene.id,
      scene.narration,
      ai.speechCacheKey,
      tutors.find((tutor) => tutor.id === p.tutor)?.voice,
    ]);
    const file = resolve(root, `${key}.json`);
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
    if (!audioPending.has(key))
      audioPending.set(
        key,
        (async () => {
          const result = await ai.speech({
            text: scene.narration,
            language: p.language,
            tutor: tutors.find((t) => t.id === p.tutor),
          });
          if (!result.data || !result.mimeType)
            throw fail("Teacher audio was empty.", 502);
          writeFileSync(file + ".tmp", JSON.stringify(result));
          renameSync(file + ".tmp", file);
          return result;
        })().finally(() => audioPending.delete(key)),
      );
    return audioPending.get(key);
  }
  function savedScene(lesson, turnId, sceneId) {
    const row = db
      .prepare(
        "SELECT ct.topic_id,cs.package_id FROM chapter_turns ct JOIN chapter_sessions cs ON cs.lesson_id=ct.lesson_id WHERE ct.lesson_id=? AND ct.turn_id=?",
      )
      .get(lesson.id, turnId);
    if (!row) return null;
    const p = packageFor(row.package_id),
      t = topicFor(p.id, row.topic_id),
      scene = JSON.parse(t.board).sequence.scenes.find((s) => s.id === sceneId);
    if (!scene) throw fail("Scene not found.", 404);
    return { p, t, scene };
  }
  // Recovery is bounded to durable jobs that were explicitly requested previously.
  if (
    db.prepare("SELECT 1 FROM chapter_jobs WHERE status='queued' LIMIT 1").get()
  )
    queueMicrotask(() => {
      if (!closed) pump();
    });
  return {
    ensure,
    state,
    requestTopic,
    packageFor,
    topicFor,
    publicPackage,
    enqueue,
    audioFor,
    savedScene,
    root,
    assetHandler,
    assetsFor(source) {
      return assets.filter(
        (a) =>
          a.reviewed &&
          a.bookId === source.bookId &&
          a.revision === source.revision &&
          a.pages?.some((p) => source.pageNumbers.includes(p)),
      );
    },
    prefetchNext(lesson) {
      const st = state(lesson);
      if (!st || st.doubt || !st.currentTopicId) return st;
      const current = st.topics.findIndex((t) => t.id === st.currentTopicId),
        next = st.topics[current + 1];
      if (next?.status === "pending") enqueue(st.id, next.id, "topic");
      return state(lesson);
    },
    async drain() {
      await pump();
    },
    async close() {
      closed = true;
      await working;
    },
    published() {
      return db
        .prepare(
          "SELECT * FROM chapter_packages WHERE status='published' ORDER BY updated_at DESC",
        )
        .all()
        .map(publicPackage);
    },
    publish(pid, reviewer) {
      const p = publicPackage(packageFor(pid));
      if (
        !p.topics.length ||
        p.topics.some((t) => t.status !== "ready" || !t.media)
      )
        throw fail("Prepare and record every subtopic before publishing.", 409);
      if (!reviewer?.trim()) throw fail("A reviewer's name is required.");
      for (const t of p.topics) {
        const row = topicFor(pid, t.id),
          m = JSON.parse(row.media),
          scenes = JSON.parse(row.board).sequence.scenes;
        if (
          !Number.isFinite(m.duration) ||
          m.duration <= 0 ||
          !existsSync(resolve(root, m.video)) ||
          !existsSync(resolve(root, m.captions)) ||
          m.scenes.length !== scenes.length ||
          m.scenes.some(
            (s, i) =>
              s.id !== scenes[i].id ||
              s.end <= s.start ||
              Math.abs(s.start - (i ? m.scenes[i - 1].end : 0)) > 0.05,
          ) ||
          Math.abs(m.scenes.at(-1).end - m.duration) > 0.05
        )
          throw fail(
            "Recording timing or files need review before publication.",
            409,
          );
      }
      db.prepare(
        "UPDATE chapter_packages SET status='published',reviewer=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      ).run(reviewer, pid);
      return publicPackage(packageFor(pid));
    },
  };
}
