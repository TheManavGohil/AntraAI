import { z } from "zod";
import { createHash } from "node:crypto";
import { publicBoard } from "./teaching-sequence.mjs";
import { sequenceFor } from "../shared/teaching.mjs";

export function installTeachingTables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS teaching_preferences(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,pace TEXT NOT NULL DEFAULT 'normal',interests TEXT NOT NULL DEFAULT '',reduced_motion INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS teaching_progress(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,turn_id TEXT NOT NULL REFERENCES turns(id),scene_id TEXT NOT NULL,review_scene_id TEXT,elapsed REAL NOT NULL DEFAULT 0,revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS scene_attempts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,turn_id TEXT NOT NULL REFERENCES turns(id),scene_id TEXT NOT NULL,choice INTEGER NOT NULL,correct INTEGER NOT NULL,result TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE INDEX IF NOT EXISTS scene_attempt_lookup ON scene_attempts(user_id,turn_id,scene_id);`);
}

const preferenceSchema = z.object({
  pace: z.enum(["calm", "normal", "brisk"]).default("normal"),
  interests: z.string().trim().max(120).default(""),
  reducedMotion: z.boolean().default(false),
});
export function getTeachingPreferences(db, userId) {
  const row = db
    .prepare("SELECT * FROM teaching_preferences WHERE user_id=?")
    .get(userId);
  return row
    ? {
        pace: row.pace,
        interests: row.interests,
        reducedMotion: !!row.reduced_motion,
      }
    : { pace: "normal", interests: "", reducedMotion: false };
}
export function getLearningContext(db, userId, chapterId) {
  return db
    .prepare(
      `SELECT json_extract(t.board,'$.title') AS concept,a.correct,a.choice,a.created_at FROM scene_attempts a JOIN turns t ON t.id=a.turn_id JOIN lessons l ON l.id=a.lesson_id WHERE a.user_id=? AND l.source_chapter_id=? ORDER BY a.rowid DESC LIMIT 8`,
    )
    .all(userId, chapterId);
}

export function installTeachingRoutes({
  app,
  db,
  lessonFor,
  ai,
  aiLimit,
  speechLimit = aiLimit,
  tutors,
  preparedSpeech,
}) {
  const error = (message, status = 400) =>
    Object.assign(new Error(message), { status, expose: true });
  const turnFor = (lesson, turnId) => {
    const row = db
      .prepare(
        "SELECT * FROM turns WHERE id=? AND lesson_id=? AND role='assistant'",
      )
      .get(turnId, lesson.id);
    if (!row) throw error("Saved teacher response not found.", 404);
    return { ...row, board: JSON.parse(row.board || "null") };
  };
  const sceneFor = (turn, sceneId) => {
    const scene = sequenceFor(turn.board, turn.content).scenes.find(
      (s) => s.id === sceneId,
    );
    if (!scene) throw error("Teaching scene not found.", 404);
    return scene;
  };
  app.get("/api/teaching/preferences", (req, res) =>
    res.json(getTeachingPreferences(db, req.user.id)),
  );
  app.put("/api/teaching/preferences", (req, res) => {
    const p = preferenceSchema.parse(req.body);
    db.prepare(
      "INSERT INTO teaching_preferences(user_id,pace,interests,reduced_motion) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET pace=excluded.pace,interests=excluded.interests,reduced_motion=excluded.reduced_motion",
    ).run(req.user.id, p.pace, p.interests, Number(p.reducedMotion));
    res.json(p);
  });
  app.delete("/api/teaching/preferences", (req, res) => {
    db.prepare("DELETE FROM teaching_preferences WHERE user_id=?").run(
      req.user.id,
    );
    res.json(getTeachingPreferences(db, req.user.id));
  });
  app.get("/api/lessons/:id/teaching", (req, res) => {
    const lesson = lessonFor(req);
    res.json({
      progress:
        db
          .prepare("SELECT * FROM teaching_progress WHERE lesson_id=?")
          .get(lesson.id) || null,
      attempts: db
        .prepare(
          "SELECT turn_id,scene_id,result FROM scene_attempts WHERE lesson_id=? AND user_id=? ORDER BY rowid",
        )
        .all(lesson.id, req.user.id)
        .map((a) => ({ ...a, result: JSON.parse(a.result) })),
      preferences: getTeachingPreferences(db, req.user.id),
    });
  });
  app.put("/api/lessons/:id/progress", (req, res) => {
    const lesson = lessonFor(req);
    const p = z
      .object({
        turnId: z.string().min(1),
        sceneId: z.string().min(1),
        reviewSceneId: z.string().nullable().default(null),
        elapsed: z.number().min(0).max(600),
        revision: z.number().int().min(0),
        parameters: z.object({ angle: z.number().min(10).max(70) }).optional(),
      })
      .parse(req.body);
    const turn = turnFor(lesson, p.turnId);
    sceneFor(turn, p.sceneId);
    if (p.reviewSceneId) sceneFor(turn, p.reviewSceneId);
    const previous = db
      .prepare("SELECT revision FROM teaching_progress WHERE lesson_id=?")
      .get(lesson.id);
    if ((previous?.revision || 0) !== p.revision)
      return res.status(409).json({
        error:
          "Progress changed in another tab. Reload to resume the latest saved scene.",
      });
    db.prepare(
      "INSERT INTO teaching_progress(lesson_id,turn_id,scene_id,review_scene_id,elapsed,revision) VALUES(?,?,?,?,?,?) ON CONFLICT(lesson_id) DO UPDATE SET turn_id=excluded.turn_id,scene_id=excluded.scene_id,review_scene_id=excluded.review_scene_id,elapsed=excluded.elapsed,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP",
    ).run(
      lesson.id,
      p.turnId,
      p.sceneId,
      p.reviewSceneId,
      p.elapsed,
      p.revision + 1,
    );
    const mapping = db
      .prepare(
        "SELECT topic_id FROM chapter_turns WHERE lesson_id=? AND turn_id=?",
      )
      .get(lesson.id, p.turnId);
    if (mapping)
      db.prepare(
        "INSERT INTO chapter_topic_progress(lesson_id,topic_id,scene_id,review_scene_id,elapsed,parameters) VALUES(?,?,?,?,?,?) ON CONFLICT(lesson_id,topic_id) DO UPDATE SET scene_id=excluded.scene_id,review_scene_id=excluded.review_scene_id,elapsed=excluded.elapsed,parameters=excluded.parameters",
      ).run(
        lesson.id,
        mapping.topic_id,
        p.sceneId,
        p.reviewSceneId,
        p.elapsed,
        p.parameters ? JSON.stringify(p.parameters) : null,
      );
    res.json({ revision: p.revision + 1 });
  });
  app.post("/api/lessons/:id/scene-answer", (req, res) => {
    const lesson = lessonFor(req);
    if (lesson.status === "completed")
      throw error("This class is complete.", 409);
    const p = z
      .object({
        turnId: z.string().min(1),
        sceneId: z.string().min(1),
        submissionId: z.string().uuid(),
        choice: z.number().int().min(0).max(3),
      })
      .parse(req.body);
    const existing = db
      .prepare("SELECT * FROM scene_attempts WHERE id=?")
      .get(p.submissionId);
    if (existing) {
      if (
        existing.user_id !== req.user.id ||
        existing.turn_id !== p.turnId ||
        existing.scene_id !== p.sceneId ||
        existing.choice !== p.choice
      )
        throw error("This submission belongs to a different answer.", 409);
      return res.json(JSON.parse(existing.result));
    }
    const turn = turnFor(lesson, p.turnId),
      scene = sceneFor(turn, p.sceneId),
      q = scene.interaction;
    if (!q || p.choice >= q.choices.length)
      throw error("Choose an answer for this scene.");
    const prior = db
      .prepare(
        "SELECT correct,result FROM scene_attempts WHERE user_id=? AND turn_id=? AND scene_id=? ORDER BY rowid",
      )
      .all(req.user.id, p.turnId, p.sceneId);
    const solved = prior.find((a) => a.correct);
    if (solved) return res.json(JSON.parse(solved.result));
    if (prior.length >= 5)
      throw error(
        "Review the explanation, then continue or ask your teacher for help.",
        409,
      );
    const correct = p.choice === q.answer;
    const result = {
      correct,
      choice: p.choice,
      attempt: prior.length + 1,
      feedback: correct
        ? q.explanation
        : q.hint ||
          "Look again at the highlighted relationship, then try once more.",
      ...(correct || prior.length >= 1
        ? { explanation: q.explanation, answer: q.answer }
        : {}),
      sceneId: p.sceneId,
    };
    db.prepare(
      "INSERT INTO scene_attempts(id,user_id,lesson_id,turn_id,scene_id,choice,correct,result) VALUES(?,?,?,?,?,?,?,?)",
    ).run(
      p.submissionId,
      req.user.id,
      lesson.id,
      p.turnId,
      p.sceneId,
      p.choice,
      Number(correct),
      JSON.stringify(result),
    );
    res.json(result);
  });
  // A bounded cache deduplicates scene retries without retaining unlimited audio.
  const cache = new Map();
  let bytes = 0;

  app.post("/api/lessons/:id/scene-speech", speechLimit, async (req, res) => {
    const lesson = lessonFor(req);
    const p = z
      .object({
        turnId: z.string().min(1),
        sceneId: z.string().min(1),
        kind: z.enum(["narration", "feedback"]).default("narration"),
      })
      .parse(req.body);
    const turn = turnFor(lesson, p.turnId),
      scene = sceneFor(turn, p.sceneId);
    if (!lesson.source_book || !ai.speech)
      throw error("Speech is unavailable for this lesson.", 409);
    const tutor = tutors.find((t) => t.id === lesson.tutor);
    let text = scene.narration;
    if (p.kind === "narration" && preparedSpeech) {
      const audio = preparedSpeech(lesson, p.turnId, p.sceneId);
      if (audio)
        return res
          .set("Cache-Control", "private, max-age=86400")
          .json(await audio);
    }
    if (p.kind === "feedback") {
      const attempt = db
        .prepare(
          "SELECT result FROM scene_attempts WHERE user_id=? AND turn_id=? AND scene_id=? ORDER BY rowid DESC LIMIT 1",
        )
        .get(req.user.id, p.turnId, p.sceneId);
      if (!attempt)
        throw error("Answer this question before playing its feedback.", 404);
      text = JSON.parse(attempt.result).feedback;
    }
    const key = createHash("sha256")
      .update(
        JSON.stringify([
          req.user.id,
          p.turnId,
          p.sceneId,
          text,
          lesson.language,
          ai.voiceProvider,
          ai.speechCacheKey,
          tutor?.voice,
        ]),
      )
      .digest("hex");
    let item = cache.get(key);
    if (!item) {
      item = {
        size: 0,
        promise: ai.speech({
          text,
          language: lesson.language,
          tutor,
        }),
      };
      cache.set(key, item);
      item.promise.then(
        (audio) => {
          item.size = audio.data?.length || 0;
          bytes += item.size;
          while ((bytes > 24 * 1024 * 1024 || cache.size > 64) && cache.size) {
            const first = cache.keys().next().value;
            bytes -= cache.get(first).size;
            cache.delete(first);
          }
        },
        () => {
          cache.delete(key);
        },
      );
    }
    const audio = await item.promise;
    res.set("Cache-Control", "no-store").json(audio);
  });
  app.get("/api/lessons/:id/notebook", (req, res) => {
    const lesson = lessonFor(req);
    const turns = db
      .prepare(
        "SELECT id,content,board FROM turns WHERE lesson_id=? AND role='assistant' ORDER BY rowid",
      )
      .all(lesson.id)
      .map((t) => ({
        ...t,
        board: publicBoard(JSON.parse(t.board || "null")),
      }));
    const practice = db
      .prepare(
        "SELECT scene_id,result FROM scene_attempts WHERE lesson_id=? ORDER BY rowid",
      )
      .all(lesson.id)
      .map((a) => ({ ...a, result: JSON.parse(a.result) }));
    res.json({ lesson: lesson.topic, turns, practice });
  });
  return { turnFor, sceneFor };
}
