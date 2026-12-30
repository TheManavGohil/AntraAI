import { z } from "zod";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, expose: true });
export function installChapterRoutes({
  app,
  db,
  chapters,
  lessonFor,
  teaching,
  aiLimit,
}) {
  app.get("/api/visual-assets/:id", chapters.assetHandler);
  app.get("/api/lessons/:id/chapter", (req, res) =>
    res.json({ chapter: chapters.state(lessonFor(req)) }),
  );
  app.post("/api/lessons/:id/chapter", aiLimit, (req, res) => {
    const lesson = lessonFor(req);
    if (lesson.status !== "active" || lesson.legacy)
      throw fail("Choose an active textbook lesson.", 409);
    res.status(202).json({ chapter: chapters.ensure(lesson) });
  });
  app.post("/api/lessons/:id/chapter/prefetch", aiLimit, (req, res) => {
    const lesson = lessonFor(req);
    if (lesson.status !== "active") throw fail("This class is complete.", 409);
    res.json({ chapter: chapters.prefetchNext(lesson) });
  });
  app.post("/api/lessons/:id/chapter/topics/:topicId", aiLimit, (req, res) => {
    const lesson = lessonFor(req);
    if (lesson.status !== "active") throw fail("This class is complete.", 409);
    if (
      db
        .prepare("SELECT 1 FROM chapter_doubts WHERE lesson_id=?")
        .get(lesson.id)
    )
      throw fail("Return from your doubt before switching subtopics.", 409);
    const result = chapters.requestTopic(lesson, req.params.topicId);
    res.status(result.preparing ? 202 : 200).json(result);
  });
  app.post("/api/lessons/:id/chapter/doubt", (req, res) => {
    const lesson = lessonFor(req);
    if (lesson.status !== "active") throw fail("This class is complete.", 409);
    const p = z
      .object({
        turnId: z.string(),
        sceneId: z.string(),
        elapsed: z.number().min(0).max(600),
        reviewSceneId: z.string().nullable().default(null),
        parameters: z.object({ angle: z.number().min(10).max(70) }).optional(),
      })
      .parse(req.body);
    const turn = teaching.turnFor(lesson, p.turnId);
    teaching.sceneFor(turn, p.sceneId);
    if (p.reviewSceneId) teaching.sceneFor(turn, p.reviewSceneId);
    const st = chapters.state(lesson);
    if (
      !st ||
      !turn.board.chapterTopic ||
      turn.board.chapterTopic.packageId !== st.id
    )
      throw fail("Choose a scene from this chapter lesson.");
    db.prepare(
      "INSERT OR IGNORE INTO chapter_doubts(lesson_id,origin) VALUES(?,?)",
    ).run(
      lesson.id,
      JSON.stringify({ ...p, topicId: turn.board.chapterTopic.topicId }),
    );
    res.json({ doubt: chapters.state(lesson).doubt });
  });
  app.delete("/api/lessons/:id/chapter/doubt", (req, res) => {
    const lesson = lessonFor(req),
      state = chapters.state(lesson);
    if (!state?.doubt) throw fail("There is no active doubt.", 404);
    db.prepare("DELETE FROM chapter_doubts WHERE lesson_id=?").run(lesson.id);
    res.json({ origin: state.doubt.origin });
  });
  app.get("/api/recordings", (req, res) =>
    res.json({ recordings: chapters.published() }),
  );
  const published = (pid) => {
    const p = chapters.packageFor(pid);
    if (p.status !== "published")
      throw fail("This recorded chapter is not published yet.", 404);
    return p;
  };
  app.get("/api/recordings/:packageId", (req, res) => {
    const p = published(req.params.packageId);
    const progress = db
      .prepare(
        "SELECT * FROM recording_progress WHERE user_id=? AND package_id=?",
      )
      .get(req.user.id, p.id);
    res.json({
      recording: chapters.publicPackage(p),
      progress: progress
        ? { ...progress, intervals: JSON.parse(progress.intervals) }
        : null,
    });
  });
  for (const [kind, mime] of [
    ["video", "video/mp4"],
    ["captions", "text/vtt"],
  ])
    app.get(
      `/api/recordings/:packageId/topics/:topicId/${kind}`,
      (req, res) => {
        const p = published(req.params.packageId),
          t = chapters.topicFor(p.id, req.params.topicId);
        const m = JSON.parse(t.media || "null");
        if (!m) throw fail("This recording is not available.", 404);
        const file = m[kind];
        if (!file || !/^[a-f0-9-]+\.(mp4|vtt)$/.test(file))
          throw fail("Media not found.", 404);
        res
          .set("Cache-Control", "private, max-age=86400")
          .type(mime)
          .sendFile(resolve(chapters.root, file));
      },
    );
  app.put("/api/recordings/:packageId/progress", (req, res) => {
    const pack = published(req.params.packageId);
    const p = z
      .object({
        topicId: z.string(),
        seconds: z.number().min(0),
        range: z
          .tuple([z.number().min(0), z.number().min(0)])
          .nullable()
          .default(null),
        revision: z.number().int().min(0),
      })
      .parse(req.body);
    const t = chapters.topicFor(pack.id, p.topicId),
      m = JSON.parse(t.media);
    if (p.seconds > m.duration + 1)
      throw fail("Playback position is outside this video.");
    const old = db
      .prepare(
        "SELECT * FROM recording_progress WHERE user_id=? AND package_id=?",
      )
      .get(req.user.id, pack.id);
    if ((old?.revision || 0) !== p.revision)
      throw fail(
        "Viewing progress changed in another tab. Reload to continue.",
        409,
      );
    let intervals = old ? JSON.parse(old.intervals) : [];
    if (p.range) {
      const [a, b] = p.range;
      if (b < a || b > m.duration + 1 || b - a > 15)
        throw fail("Save a short continuous viewing interval.");
      intervals.push({ topicId: t.id, start: a, end: b });
    }
    // Union intervals per topic; seeking never fills the skipped region.
    intervals.sort(
      (a, b) => a.topicId.localeCompare(b.topicId) || a.start - b.start,
    );
    const merged = [];
    for (const x of intervals) {
      const last = merged.at(-1);
      if (last?.topicId === x.topicId && x.start <= last.end + 0.25)
        last.end = Math.max(last.end, x.end);
      else merged.push({ ...x });
    }
    if (merged.length > 2000)
      throw fail(
        "Too many viewing intervals. Continue from the saved position.",
        409,
      );
    db.prepare(
      "INSERT INTO recording_progress(user_id,package_id,topic_id,seconds,intervals,revision) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,package_id) DO UPDATE SET topic_id=excluded.topic_id,seconds=excluded.seconds,intervals=excluded.intervals,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP",
    ).run(
      req.user.id,
      pack.id,
      t.id,
      p.seconds,
      JSON.stringify(merged),
      p.revision + 1,
    );
    res.json({ revision: p.revision + 1, intervals: merged });
  });
  app.post("/api/recordings/:packageId/doubt", aiLimit, (req, res) => {
    const pack = published(req.params.packageId);
    const p = z
        .object({ topicId: z.string(), seconds: z.number().min(0) })
        .parse(req.body),
      t = chapters.topicFor(pack.id, p.topicId),
      m = JSON.parse(t.media);
    if (p.seconds > m.duration)
      throw fail("Choose a valid recording position.");
    const scene =
      m.scenes.find((s) => p.seconds >= s.start && p.seconds < s.end) ||
      m.scenes.at(-1);
    const lid = randomUUID();
    db.prepare(
      "INSERT INTO lessons(id,user_id,topic,subject,tutor,language,source_book,source_chapter,source_revision,source_chapter_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
    ).run(
      lid,
      req.user.id,
      pack.title,
      JSON.parse(t.board).source.subject,
      pack.tutor,
      pack.language,
      pack.book_id,
      pack.chapter_index,
      pack.source_revision,
      `${pack.book_id}:ch-${pack.chapter_index + 1}`,
    );
    db.prepare(
      "INSERT INTO chapter_sessions(lesson_id,package_id) VALUES(?,?)",
    ).run(lid, pack.id);
    const lesson = { id: lid },
      result = chapters.requestTopic(lesson, t.id);
    const origin = {
      turnId: result.turn.id,
      sceneId: scene.id,
      elapsed: p.seconds - scene.start,
      reviewSceneId: null,
      topicId: t.id,
      recording: { packageId: pack.id, topicId: t.id, seconds: p.seconds },
    };
    db.prepare("INSERT INTO chapter_doubts(lesson_id,origin) VALUES(?,?)").run(
      lid,
      JSON.stringify(origin),
    );
    res.status(201).json({ lessonId: lid });
  });
}
