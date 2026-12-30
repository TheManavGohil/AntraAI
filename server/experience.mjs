import { z } from "zod";
import { languageSchema } from "./curriculum.mjs";

export const tourSteps = Object.freeze({ home: 4, classroom: 4, upgrade: 1 });
export function installExperienceTables(db) {
  const existed = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='experience_state'",
    )
    .get();
  db.exec(`CREATE TABLE IF NOT EXISTS experience_state(
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    locale TEXT NOT NULL DEFAULT 'en', setup_status TEXT NOT NULL DEFAULT 'not_started',
    setup_step INTEGER NOT NULL DEFAULT 0, preferred_book TEXT,
    subject_languages TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 0,
    legacy INTEGER NOT NULL DEFAULT 0, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS experience_tours(
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tour_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(user_id,tour_id,version));
    CREATE TABLE IF NOT EXISTS lesson_variants(lesson_id TEXT PRIMARY KEY REFERENCES lessons(id) ON DELETE CASCADE,
    previous_id TEXT NOT NULL REFERENCES lessons(id), root_id TEXT NOT NULL REFERENCES lessons(id));`);
  // Only accounts that predate this migration skip first-time setup.
  if (!existed)
    db.prepare(
      "INSERT OR IGNORE INTO experience_state(user_id,setup_status,legacy) SELECT id,'completed',1 FROM users",
    ).run();
}
export function experienceFor(db, uid) {
  db.prepare("INSERT OR IGNORE INTO experience_state(user_id) VALUES(?)").run(
    uid,
  );
  const state = db
    .prepare("SELECT * FROM experience_state WHERE user_id=?")
    .get(uid);
  const tours = Object.fromEntries(
    Object.keys(tourSteps).map((id) => [
      id,
      db
        .prepare(
          "SELECT status,step,revision FROM experience_tours WHERE user_id=? AND tour_id=? AND version=1",
        )
        .get(uid, id) || { status: "not_started", step: 0, revision: 0 },
    ]),
  );
  return {
    ...state,
    subjectLanguages: JSON.parse(state.subject_languages),
    subject_languages: undefined,
    tours,
  };
}
export function subjectLanguageFor(db, uid, subject) {
  const row = db
    .prepare("SELECT subject_languages FROM experience_state WHERE user_id=?")
    .get(uid);
  return row ? JSON.parse(row.subject_languages)[subject] : undefined;
}
export function installExperienceRoutes({ app, db, bookLibrary }) {
  app.get("/api/experience", (req, res) =>
    res.json(experienceFor(db, req.user.id)),
  );
  app.put("/api/experience", (req, res) => {
    const p = z
      .object({
        revision: z.number().int().min(0),
        locale: z.enum(["en", "hi", "mr"]),
        setup_status: z.enum(["in_progress", "completed"]),
        setup_step: z.number().int().min(0).max(2),
        name: z.string().trim().min(1).max(80).optional(),
        preferred_book: z.string().nullable(),
        subjectLanguages: z.record(z.string(), languageSchema),
        grade: z.literal(9).optional(),
      })
      .parse(req.body);
    const books = bookLibrary.catalog;
    if (
      (p.preferred_book && !books.some((b) => b.id === p.preferred_book)) ||
      Object.keys(p.subjectLanguages).some(
        (s) => !books.some((b) => b.subject === s),
      )
    )
      return res
        .status(400)
        .json({ error: "Choose an available subject and textbook." });
    const current = experienceFor(db, req.user.id);
    if (current.revision !== p.revision)
      return res.status(409).json({
        error:
          "Your preferences changed in another tab. Reload them and try again.",
      });
    if (current.setup_status === "completed" && p.setup_status !== "completed")
      return res.status(409).json({
        error:
          "Setup is already complete. Update your preferences from your account.",
      });
    db.exec("BEGIN");
    try {
      db.prepare(
        "UPDATE experience_state SET locale=?,setup_status=?,setup_step=?,preferred_book=?,subject_languages=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND revision=?",
      ).run(
        p.locale,
        p.setup_status,
        p.setup_step,
        p.preferred_book,
        JSON.stringify(p.subjectLanguages),
        req.user.id,
        p.revision,
      );
      if (p.name)
        db.prepare("UPDATE users SET name=? WHERE id=?").run(
          p.name,
          req.user.id,
        );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    res.json({
      experience: experienceFor(db, req.user.id),
      user: db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id),
    });
  });
  app.put("/api/experience/tours/:tourId", (req, res) => {
    const tid = req.params.tourId;
    if (!Object.hasOwn(tourSteps, tid))
      return res.status(404).json({ error: "Tour not found." });
    const p = z
      .object({
        revision: z.number().int().min(0),
        status: z.enum(["in_progress", "completed", "skipped"]),
        step: z
          .number()
          .int()
          .min(0)
          .max(tourSteps[tid] - 1),
        restart: z.boolean().default(false),
      })
      .parse(req.body);
    const current = experienceFor(db, req.user.id).tours[tid];
    if (current.revision !== p.revision)
      return res
        .status(409)
        .json({ error: "This tour was updated in another tab." });
    if (["completed", "skipped"].includes(current.status) && !p.restart)
      return res.json(experienceFor(db, req.user.id));
    db.prepare(
      "INSERT INTO experience_tours(user_id,tour_id,status,step,revision) VALUES(?,?,?,?,?) ON CONFLICT(user_id,tour_id,version) DO UPDATE SET status=excluded.status,step=excluded.step,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP",
    ).run(req.user.id, tid, p.status, p.step, p.revision + 1);
    res.json(experienceFor(db, req.user.id));
  });
}
