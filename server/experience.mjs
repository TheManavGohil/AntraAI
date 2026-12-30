import { atomic } from "./data-access.mjs";
import { z } from "zod";
import { languageSchema } from "./curriculum.mjs";
export const tourSteps = Object.freeze({
  home: 4,
  classroom: 4,
  upgrade: 1,
});
export { installExperienceTables } from "./database/legacy-schema.mjs";
export async function experienceFor(db, uid) {
  await db
    .prepare(
      "INSERT INTO experience_state(user_id) VALUES(?) ON CONFLICT DO NOTHING",
    )
    .run(uid);
  const state = await db
    .prepare("SELECT * FROM experience_state WHERE user_id=?")
    .get(uid);
  const tours = Object.fromEntries(
    await Promise.all(
      Object.keys(tourSteps).map(async (id) => [
        id,
        (await db
          .prepare(
            "SELECT status,step,revision FROM experience_tours WHERE user_id=? AND tour_id=? AND version=1",
          )
          .get(uid, id)) || {
          status: "not_started",
          step: 0,
          revision: 0,
        },
      ]),
    ),
  );
  return {
    ...state,
    subjectLanguages: JSON.parse(state.subject_languages),
    subject_languages: undefined,
    tours,
  };
}
export async function subjectLanguageFor(db, uid, subject) {
  const row = await db
    .prepare("SELECT subject_languages FROM experience_state WHERE user_id=?")
    .get(uid);
  return row ? JSON.parse(row.subject_languages)[subject] : undefined;
}
export function installExperienceRoutes({ app, db, bookLibrary }) {
  app.get("/api/experience", async (req, res) =>
    res.json(await experienceFor(db, req.user.id)),
  );
  app.put(
    "/api/experience",
    atomic(db, async (req, res) => {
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
        return res.status(400).json({
          error: "Choose an available subject and textbook.",
        });
      const current = await experienceFor(db, req.user.id);
      if (current.revision !== p.revision)
        return res.status(409).json({
          error:
            "Your preferences changed in another tab. Reload them and try again.",
        });
      if (
        current.setup_status === "completed" &&
        p.setup_status !== "completed"
      )
        return res.status(409).json({
          error:
            "Setup is already complete. Update your preferences from your account.",
        });
      await db.transaction(async () => {
        await db
          .prepare(
            "UPDATE experience_state SET locale=?,setup_status=?,setup_step=?,preferred_book=?,subject_languages=?,revision=revision+1,updated_at=app_now() WHERE user_id=? AND revision=?",
          )
          .run(
            p.locale,
            p.setup_status,
            p.setup_step,
            p.preferred_book,
            JSON.stringify(p.subjectLanguages),
            req.user.id,
            p.revision,
          );
        if (p.name)
          await db
            .prepare("UPDATE users SET name=? WHERE id=?")
            .run(p.name, req.user.id);
      });
      res.json({
        experience: await experienceFor(db, req.user.id),
        user: await db
          .prepare("SELECT * FROM users WHERE id=?")
          .get(req.user.id),
      });
    }),
  );
  app.put(
    "/api/experience/tours/:tourId",
    atomic(db, async (req, res) => {
      const tid = req.params.tourId;
      if (!Object.hasOwn(tourSteps, tid))
        return res.status(404).json({
          error: "Tour not found.",
        });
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
      const current = (await experienceFor(db, req.user.id)).tours[tid];
      if (current.revision !== p.revision)
        return res.status(409).json({
          error: "This tour was updated in another tab.",
        });
      if (["completed", "skipped"].includes(current.status) && !p.restart)
        return res.json(await experienceFor(db, req.user.id));
      await db
        .prepare(
          "INSERT INTO experience_tours(user_id,tour_id,status,step,revision) VALUES(?,?,?,?,?) ON CONFLICT(user_id,tour_id,version) DO UPDATE SET status=excluded.status,step=excluded.step,revision=excluded.revision,updated_at=app_now()",
        )
        .run(req.user.id, tid, p.status, p.step, p.revision + 1);
      res.json(await experienceFor(db, req.user.id));
    }),
  );
}
