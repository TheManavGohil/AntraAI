import { createFileStorage } from "./storage.mjs";
import { withLease } from "./leases.mjs";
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
export { installChapterTables } from "./database/legacy-schema.mjs";
const fail = (message, status = 400) =>
  Object.assign(new Error(message), {
    status,
    expose: true,
  });
const hash = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
export async function createChapterService({
  db,
  ai,
  bookLibrary,
  tutors,
  mediaDir = process.env.CHAPTER_MEDIA_DIR || "data/chapter-media",
  renderTopic,
  onJobError,
  runJobs = process.env.PROCESS_ROLE !== "web",
  jobKinds = ["outline", "topic", "media"],
  leaseMs = 120000,
  renderBookPage = createBookPageRenderer(),
}) {
  const storage = createFileStorage(mediaDir);
  const root = storage.root;
  const workerId = randomUUID();
  mkdirSync(root, {
    recursive: true,
  });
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
        const file = createFileStorage(
          process.env.VISUAL_ASSET_DIR || "data/visual-assets",
        ).path(asset.file);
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
  const packageFor = async (id) => {
    const p = await db
      .prepare("SELECT * FROM chapter_packages WHERE id=?")
      .get(id);
    if (!p) throw fail("Chapter package not found.", 404);
    return p;
  };
  const topicFor = async (pid, tid) => {
    const t = await db
      .prepare("SELECT * FROM chapter_topics WHERE id=? AND package_id=?")
      .get(tid, pid);
    if (!t) throw fail("Subtopic not found.", 404);
    return t;
  };
  async function enqueue(pid, tid, kind) {
    const jid = hash([pid, tid, kind]);
    await db
      .prepare(
        "INSERT INTO chapter_jobs(id,package_id,topic_id,kind,status) VALUES(?,?,?,?,'queued') ON CONFLICT(id) DO UPDATE SET status=CASE WHEN chapter_jobs.status='failed' THEN 'queued' ELSE chapter_jobs.status END,error=CASE WHEN chapter_jobs.status='failed' THEN NULL ELSE chapter_jobs.error END,attempts=CASE WHEN chapter_jobs.status='failed' THEN 0 ELSE chapter_jobs.attempts END,available_at=CASE WHEN chapter_jobs.status='failed' THEN 0 ELSE chapter_jobs.available_at END",
      )
      .run(jid, pid, tid, kind);
    if (runJobs) db.afterCommit(() => pump().catch(() => {}));
    return jid;
  }
  async function execute(job) {
    const p = await packageFor(job.package_id);
    if (job.kind === "outline") {
      const inventory = bookLibrary.inventory(
        p.book_id,
        p.chapter_index,
        p.source_revision,
      );
      const draft = validateOutline(
        await ai.chapterOutline({
          inventory,
          language: p.language,
        }),
        inventory,
      );
      await db.transaction(async () => {
        await assertOwned(job);
        for (const [position, t] of draft.topics.entries())
          await db
            .prepare(
              "INSERT INTO chapter_topics(id,package_id,position,title,plan,status) VALUES(?,?,?,?,?,'pending') ON CONFLICT DO NOTHING",
            )
            .run(
              hash([p.id, position]),
              p.id,
              position,
              t.title,
              JSON.stringify(t),
            );
        await db
          .prepare(
            "UPDATE chapter_packages SET outline=?,status='planned',error=NULL,updated_at=app_now() WHERE id=?",
          )
          .run(JSON.stringify(draft), p.id);
      });
    } else if (job.kind === "topic") {
      const t = await topicFor(p.id, job.topic_id),
        plan = JSON.parse(t.plan);
      await db
        .prepare(
          "UPDATE chapter_topics SET status='preparing',error=NULL WHERE id=?",
        )
        .run(t.id);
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
      storage.put(
        `${t.id}-draft-${job.owner_id}.json`,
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
        diagram: {
          kind: "none",
          labels: [],
          points: [],
        },
        check: {
          question: "",
          choices: [],
          answer: 0,
          explanation: "",
        },
        nextTopics: [],
        supported: true,
        source: publicSource(source),
        citations: source.passages.map((s) => ({
          page: s.page,
          printedPage: s.printedPage,
        })),
        sequence: {
          version: 1,
          concept: draft.title,
          scenes,
        },
        chapterTopic: {
          packageId: p.id,
          topicId: t.id,
          position: t.position,
        },
      };
      await db.transaction(async () => {
        await assertOwned(job);
        await db
          .prepare(
            "UPDATE chapter_topics SET status='ready',board=?,error=NULL WHERE id=?",
          )
          .run(JSON.stringify(board), t.id);
        const remaining = (
          await db
            .prepare(
              "SELECT COUNT(*) n FROM chapter_topics WHERE package_id=? AND status!='ready'",
            )
            .get(p.id)
        ).n;
        await db
          .prepare(
            "UPDATE chapter_packages SET status=?,updated_at=app_now() WHERE id=?",
          )
          .run(remaining ? "planned" : "prepared", p.id);
      });
    } else if (job.kind === "media") {
      if (!renderTopic)
        throw fail(
          "Video renderer is not configured. Use the chapter preparation command.",
          503,
        );
      const t = await topicFor(p.id, job.topic_id);
      if (!t.board)
        throw fail("Prepare the subtopic before recording it.", 409);
      const attemptKey = `attempts/${job.owner_id}`;
      const attemptRoot = storage.path(attemptKey);
      mkdirSync(attemptRoot, { recursive: true });
      const result = await renderTopic({
        package: p,
        topic: t,
        root: attemptRoot,
        ai,
        tutor: tutors.find((t) => t.id === p.tutor),
        audioFor,
        assetHandler,
      });
      const media = {
        ...result,
        video: attemptKey + "/" + result.video,
        captions: attemptKey + "/" + result.captions,
      };
      storage.path(media.video);
      storage.path(media.captions);
      await db.transaction(async () => {
        await assertOwned(job);
        await db
          .prepare("UPDATE chapter_topics SET media=?,error=NULL WHERE id=?")
          .run(JSON.stringify(media), t.id);
      });
    }
  }
  async function assertOwned(job) {
    const current = await db
      .prepare(
        "SELECT owner_id,lease_until FROM chapter_jobs WHERE id=?" +
          (db.dialect === "postgres" ? " FOR UPDATE" : ""),
      )
      .get(job.id);
    if (
      !current ||
      current.owner_id !== job.owner_id ||
      current.lease_until <= Date.now()
    )
      throw fail("Preparation lease expired; work will resume.", 409);
  }
  async function claim() {
    return db.transaction(async () => {
      const recovered = await db
        .prepare(
          "UPDATE chapter_jobs SET status=CASE WHEN attempts>=3 THEN 'failed' ELSE 'queued' END,error=CASE WHEN attempts>=3 THEN 'Preparation interrupted repeatedly. Retry this topic.' ELSE error END,owner_id=NULL WHERE status='running' AND (lease_until IS NULL OR lease_until<?) RETURNING kind,package_id,topic_id,status",
        )
        .all(Date.now());
      for (const job of recovered.filter((j) => j.status === "failed")) {
        if (job.kind === "outline")
          await db
            .prepare(
              "UPDATE chapter_packages SET status='failed',error='Preparation interrupted repeatedly. Retry preparation.' WHERE id=?",
            )
            .run(job.package_id);
        if (job.kind === "topic")
          await db
            .prepare(
              "UPDATE chapter_topics SET status='failed',error='Preparation interrupted repeatedly. Retry this topic.' WHERE id=?",
            )
            .run(job.topic_id);
      }
      const placeholders = jobKinds.map(() => "?").join(",");
      const job = await db
        .prepare(
          `SELECT * FROM chapter_jobs WHERE status='queued' AND available_at<=? AND kind IN (${placeholders}) ORDER BY CASE WHEN kind='outline' THEN 0 WHEN kind='topic' THEN 1 ELSE 2 END,seq LIMIT 1` +
            (db.dialect === "postgres" ? " FOR UPDATE SKIP LOCKED" : ""),
        )
        .get(Date.now(), ...jobKinds);
      if (!job) return null;
      const owner = randomUUID();
      const changed = await db
        .prepare(
          "UPDATE chapter_jobs SET status='running',owner_id=?,lease_until=?,attempts=attempts+1,updated_at=app_now() WHERE id=? AND status='queued'",
        )
        .run(owner, Date.now() + leaseMs, job.id);
      return changed.changes
        ? { ...job, owner_id: owner, attempts: job.attempts + 1 }
        : null;
    });
  }
  function pump() {
    if (!runJobs || closed) return Promise.resolve();
    if (working) return working;
    working = (async () => {
      while (!closed) {
        const job = await claim();
        if (!job) break;
        const heartbeat = setInterval(
          () =>
            db
              .prepare(
                "UPDATE chapter_jobs SET lease_until=? WHERE id=? AND owner_id=? AND status='running'",
              )
              .run(Date.now() + leaseMs, job.id, job.owner_id)
              .catch(() => {}),
          Math.max(100, Math.floor(leaseMs / 3)),
        );
        heartbeat.unref();
        try {
          await execute(job);
          await db
            .prepare(
              "UPDATE chapter_jobs SET status='ready',error=NULL,owner_id=NULL,lease_until=NULL,updated_at=app_now() WHERE id=? AND owner_id=?",
            )
            .run(job.id, job.owner_id);
        } catch (e) {
          onJobError?.(e, job);
          const retry =
            [429, 502, 503, 504].includes(e.status) && job.attempts < 3;
          const message = e.expose
            ? e.message
            : "Preparation could not finish. Retry this subtopic or inspect the server configuration.";
          const result = await db
            .prepare(
              "UPDATE chapter_jobs SET status=?,error=?,owner_id=NULL,lease_until=NULL,available_at=?,updated_at=app_now() WHERE id=? AND owner_id=?",
            )
            .run(
              retry ? "queued" : "failed",
              message,
              Date.now() + Math.min(60000, 1000 * 2 ** job.attempts),
              job.id,
              job.owner_id,
            );
          if (result.changes && !retry) {
            if (job.kind === "outline")
              await db
                .prepare(
                  "UPDATE chapter_packages SET status='failed',error=? WHERE id=?",
                )
                .run(message, job.package_id);
            if (job.kind === "topic")
              await db
                .prepare(
                  "UPDATE chapter_topics SET status='failed',error=? WHERE id=?",
                )
                .run(message, job.topic_id);
          }
        } finally {
          clearInterval(heartbeat);
        }
      }
    })().finally(() => {
      working = null;
    });
    return working;
  }
  async function ensure(lesson, { resumePages = null } = {}) {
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
    await db
      .prepare(
        "INSERT INTO chapter_packages(id,book_id,chapter_index,source_revision,language,tutor,title,status) VALUES(?,?,?,?,?,?,?,'queued') ON CONFLICT DO NOTHING",
      )
      .run(
        pid,
        inventory.bookId,
        inventory.chapterIndex,
        inventory.revision,
        lesson.language,
        lesson.tutor,
        inventory.title,
      );
    await db
      .prepare(
        "INSERT INTO chapter_sessions(lesson_id,package_id,resume_pages) VALUES(?,?,?) ON CONFLICT(lesson_id) DO NOTHING",
      )
      .run(
        lesson.id,
        pid,
        resumePages === null ? null : JSON.stringify(resumePages),
      );
    const existing = await db
      .prepare("SELECT package_id FROM chapter_sessions WHERE lesson_id=?")
      .get(lesson.id);
    const p = await packageFor(existing.package_id);
    if (!p.outline) await enqueue(p.id, null, "outline");
    return await state(lesson);
  }
  async function state(lesson) {
    const session = await db
      .prepare("SELECT * FROM chapter_sessions WHERE lesson_id=?")
      .get(lesson.id);
    if (!session) return null;
    const p = await packageFor(session.package_id);
    const pack = await publicPackage(p);
    // Different languages can divide a chapter differently. Match the pinned
    // textbook pages, never translated titles or the old topic's array index.
    const resumePages = JSON.parse(session.resume_pages || "[]");
    const suggested = [...pack.topics].sort((a, b) => {
      const overlap = (topic) =>
        topic.plan.pages.filter((page) => resumePages.includes(page)).length;
      return overlap(b) - overlap(a) || a.position - b.position;
    })[0];
    const doubt = await db
      .prepare("SELECT * FROM chapter_doubts WHERE lesson_id=?")
      .get(lesson.id);
    let doubtTurn = null;
    if (doubt?.turn_id) {
      const t = await db
        .prepare("SELECT * FROM turns WHERE id=? AND lesson_id=?")
        .get(doubt.turn_id, lesson.id);
      if (t)
        doubtTurn = {
          ...t,
          board: publicBoard(JSON.parse(t.board)),
        };
    }
    return {
      ...pack,
      currentTopicId: session.topic_id,
      continuing: session.resume_pages !== null && !session.topic_id,
      suggestedTopicId: suggested?.id || null,
      currentProgress:
        (await db
          .prepare(
            "SELECT * FROM chapter_topic_progress WHERE lesson_id=? AND topic_id=?",
          )
          .get(lesson.id, session.topic_id)) || null,
      doubt: doubt
        ? {
            origin: JSON.parse(doubt.origin),
            turn: doubtTurn,
          }
        : null,
    };
  }
  async function publicPackage(p) {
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
      topics: (
        await db
          .prepare(
            "SELECT * FROM chapter_topics WHERE package_id=? ORDER BY position",
          )
          .all(p.id)
      ).map((t) => ({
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
  async function requestTopic(lesson, tid) {
    const st = await state(lesson);
    if (!st) throw fail("Start the chapter first.", 409);
    const t = await topicFor(st.id, tid);
    if (t.status !== "ready") {
      await enqueue(st.id, t.id, "topic");
      return {
        preparing: true,
        chapter: await state(lesson),
      };
    }
    const normalized = JSON.parse(t.board);
    for (const s of normalized.sequence.scenes)
      if (s.template === "catalog") s.objectIds = visualObjectIds(s.visualSpec);
    t.board = JSON.stringify(normalized);
    await db
      .prepare("UPDATE chapter_topics SET board=? WHERE id=?")
      .run(t.board, t.id);
    let mapping = await db
      .prepare(
        "SELECT turn_id FROM chapter_turns WHERE lesson_id=? AND topic_id=?",
      )
      .get(lesson.id, tid);
    if (!mapping) {
      const turnId = randomUUID(),
        b = JSON.parse(t.board);
      await db
        .prepare(
          "INSERT INTO turns(id,lesson_id,role,content,board) VALUES(?,?,'assistant',?,?)",
        )
        .run(
          turnId,
          lesson.id,
          b.sequence.scenes.map((s) => s.narration).join(" "),
          t.board,
        );
      await db
        .prepare(
          "INSERT INTO chapter_turns(lesson_id,topic_id,turn_id) VALUES(?,?,?)",
        )
        .run(lesson.id, tid, turnId);
      mapping = {
        turn_id: turnId,
      };
    }
    await db
      .prepare("UPDATE chapter_sessions SET topic_id=? WHERE lesson_id=?")
      .run(tid, lesson.id);
    const turn = await db
      .prepare("SELECT * FROM turns WHERE id=?")
      .get(mapping.turn_id);
    return {
      preparing: false,
      turn: {
        ...turn,
        board: publicBoard(JSON.parse(turn.board)),
      },
      progress:
        (await db
          .prepare(
            "SELECT * FROM chapter_topic_progress WHERE lesson_id=? AND topic_id=?",
          )
          .get(lesson.id, tid)) || null,
      chapter: await state(lesson),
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
    const objectKey = `${key}.json`;
    if (storage.exists(objectKey)) return JSON.parse(storage.read(objectKey));
    if (!audioPending.has(key))
      audioPending.set(
        key,
        withLease(db, "audio:" + key, async (assert) => {
          if (storage.exists(objectKey))
            return JSON.parse(storage.read(objectKey));
          const result = await ai.speech({
            text: scene.narration,
            language: p.language,
            tutor: tutors.find((tutor) => tutor.id === p.tutor),
          });
          await assert();
          storage.put(objectKey, JSON.stringify(result));
          return result;
        }).finally(() => audioPending.delete(key)),
      );
    return audioPending.get(key);
  }
  async function savedScene(lesson, turnId, sceneId) {
    const row = await db
      .prepare(
        "SELECT ct.topic_id,cs.package_id FROM chapter_turns ct JOIN chapter_sessions cs ON cs.lesson_id=ct.lesson_id WHERE ct.lesson_id=? AND ct.turn_id=?",
      )
      .get(lesson.id, turnId);
    if (!row) return null;
    const p = await packageFor(row.package_id),
      t = await topicFor(p.id, row.topic_id),
      scene = JSON.parse(t.board).sequence.scenes.find((s) => s.id === sceneId);
    if (!scene) throw fail("Scene not found.", 404);
    return {
      p,
      t,
      scene,
    };
  }
  const poll = runJobs ? setInterval(() => pump().catch(() => {}), 1000) : null;
  poll?.unref();
  if (runJobs) db.afterCommit(() => pump().catch(() => {}));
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
    storage,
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
    async prefetchNext(lesson) {
      const st = await state(lesson);
      if (!st || st.doubt || !st.currentTopicId) return st;
      const current = st.topics.findIndex((t) => t.id === st.currentTopicId),
        next = st.topics[current + 1];
      if (next?.status === "pending") await enqueue(st.id, next.id, "topic");
      return await state(lesson);
    },
    async drain() {
      await pump();
    },
    async close() {
      closed = true;
      if (poll) clearInterval(poll);
      await working;
    },
    async published() {
      return await Promise.all(
        (
          await db
            .prepare(
              "SELECT * FROM chapter_packages WHERE status='published' ORDER BY updated_at DESC",
            )
            .all()
        ).map(publicPackage),
      );
    },
    async publish(pid, reviewer) {
      const p = await publicPackage(await packageFor(pid));
      if (
        !p.topics.length ||
        p.topics.some((t) => t.status !== "ready" || !t.media)
      )
        throw fail("Prepare and record every subtopic before publishing.", 409);
      if (!reviewer?.trim()) throw fail("A reviewer's name is required.");
      for (const t of p.topics) {
        const row = await topicFor(pid, t.id),
          m = JSON.parse(row.media),
          scenes = JSON.parse(row.board).sequence.scenes;
        if (
          !Number.isFinite(m.duration) ||
          m.duration <= 0 ||
          !storage.exists(m.video) ||
          !storage.exists(m.captions) ||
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
      await db
        .prepare(
          "UPDATE chapter_packages SET status='published',reviewer=?,updated_at=app_now() WHERE id=?",
        )
        .run(reviewer, pid);
      return await publicPackage(await packageFor(pid));
    },
  };
}
