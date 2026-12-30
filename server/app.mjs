import { verifySchema } from "./database/postgres.mjs";
import { withLease } from "./leases.mjs";
import { atomic } from "./data-access.mjs";
import express from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { installAuth, requireUser } from "./auth.mjs";
import { openDatabase, id, event } from "./db.mjs";
import { tutors } from "./catalog.mjs";
import { createAI, Board } from "./ai.mjs";
import { createBookLibrary } from "./books.mjs";
import { createBookPageRenderer } from "./book-page-images.mjs";
import { latestTeachingFocus, teachingIntent } from "./teaching-context.mjs";
import { publicBoard } from "./teaching-sequence.mjs";
import { createChapterService } from "./chapter-service.mjs";
import { installChapterRoutes } from "./chapter-routes.mjs";
import { defaultTeachingLanguage } from "../shared/teaching-language.mjs";
import { installExperienceRoutes, subjectLanguageFor } from "./experience.mjs";
import {
  installTeachingRoutes,
  getTeachingPreferences,
  getLearningContext,
} from "./teaching-routes.mjs";
import {
  curriculum,
  languageSchema,
  studyContextSchema,
  publicSource,
} from "./curriculum.mjs";
export async function createApp({
  db,
  ai = createAI(),
  auth = {},
  bookLibrary = createBookLibrary(),
  renderBookPage = createBookPageRenderer(),
  chapterOptions = {},
} = {}) {
  db = await (db || (await openDatabase()));
  await verifySchema(db);
  const app = express();
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY_HOPS)
    app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
  app.use(
    helmet({
      contentSecurityPolicy:
        process.env.NODE_ENV === "production"
          ? {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", "data:"],
                fontSrc: ["'self'"],
                connectSrc: [
                  "'self'",
                  "https://api.openai.com",
                  "wss://generativelanguage.googleapis.com",
                ],
                mediaSrc: ["'self'", "blob:"],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
                upgradeInsecureRequests: null,
              },
            }
          : false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    express.json({
      limit: "96kb",
    }),
  );
  app.get("/api/health", (_req, res) =>
    res.json({
      ok: true,
    }),
  );
  app.get("/api/ready", async (_req, res) => {
    try {
      await db.prepare("SELECT 1 AS ok").get();
      const books = bookLibrary.catalog;
      if (
        process.env.REQUIRE_TEXTBOOKS === "true" &&
        !books.some((b) => b.document?.ready)
      )
        return res
          .status(503)
          .json({ ok: false, reason: "Textbooks need provisioning" });
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  installAuth(app, db, auth);
  app.get("/api/config", (_req, res) =>
    res.json({
      ai: ai.available,
      aiProvider: ai.provider || "openai",
      aiModel: ai.model,
      voiceProvider: ai.voiceProvider || "openai",
      voiceAvailable: ai.voiceAvailable ?? ai.available,
      completeChapters: !!ai.chapterOutline && !!ai.chapterTopic,
      curriculum,
      voiceMode: "grounded",
      authMode: auth.mode || process.env.AUTH_MODE || "email-otp",
      email: !!process.env.SMTP_HOST,
      development: process.env.NODE_ENV !== "production",
    }),
  );
  app.use("/api", requireUser);
  installExperienceRoutes({
    app,
    db,
    bookLibrary,
  });
  app.get("/api/catalog", (_req, res) =>
    res.json({
      tutors,
      books: bookLibrary.catalog,
      shorts: [],
      curriculum,
    }),
  );
  app.get("/api/books/:id/document", (req, res) => {
    const file = bookLibrary.file(req.params.id, req.query.revision);
    if (!file)
      return res.status(404).json({
        error: "Book document not found.",
      });
    res.set("Content-Security-Policy", "frame-ancestors 'self'");
    res.set("Cache-Control", "private, max-age=60");
    res.type("application/pdf").sendFile(file);
  });
  app.get(
    "/api/books/:id/chapters/:chapter/pages/:page/image",
    rateLimit({
      windowMs: 60000,
      limit: 30,
      keyGenerator: (req) => req.user.id,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
    async (req, res) => {
      const revision = z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional()
        .parse(req.query.revision);
      const chapter = z.coerce.number().int().min(0).parse(req.params.chapter);
      const page = z.coerce.number().int().positive().parse(req.params.page);
      const info = bookLibrary.pageInfo(req.params.id, chapter, page, revision);
      const image = await renderBookPage(info);
      res
        .set("Cache-Control", "private, max-age=86400")
        .type("image/png")
        .sendFile(image);
    },
  );
  app.patch(
    "/api/me",
    atomic(db, async (req, res) => {
      const p = z
        .object({
          name: z.string().trim().min(1).max(80),
          board: z.literal(curriculum.board),
          medium: z.literal("English").default("English"),
          grade: z.literal(9),
          language: languageSchema,
        })
        .parse(req.body);
      await db
        .prepare(
          "UPDATE users SET name=?,board=?,grade=?,language=?,medium=? WHERE id=?",
        )
        .run(p.name, p.board, p.grade, p.language, p.medium, req.user.id);
      res.json({
        user: await db
          .prepare("SELECT * FROM users WHERE id=?")
          .get(req.user.id),
      });
    }),
  );
  app.get("/api/dashboard", async (req, res) => {
    const uid = req.user.id;
    res.json({
      lessons: await db
        .prepare(
          "SELECT l.*,t.title AS current_topic,COALESCE(v.root_id,l.id) AS root_id FROM lessons l LEFT JOIN chapter_sessions s ON s.lesson_id=l.id LEFT JOIN chapter_topics t ON t.id=s.topic_id LEFT JOIN lesson_variants v ON v.lesson_id=l.id WHERE l.user_id=? ORDER BY l.updated_at DESC,l.seq DESC LIMIT 100",
        )
        .all(uid),
      events: await db
        .prepare(
          "SELECT * FROM events WHERE user_id=? ORDER BY created_at DESC LIMIT 60",
        )
        .all(uid),
      xp: (
        await db
          .prepare(
            "SELECT COALESCE(SUM(xp),0) AS n FROM events WHERE user_id=?",
          )
          .get(uid)
      ).n,
      completed: (
        await db
          .prepare(
            "SELECT COUNT(*) AS n FROM lessons WHERE user_id=? AND status='completed'",
          )
          .get(uid)
      ).n,
      quizzes: (
        await db
          .prepare("SELECT COUNT(*) AS n FROM attempts WHERE user_id=?")
          .get(uid)
      ).n,
      recordingProgress: await db
        .prepare(
          "SELECT rp.*,p.title,p.language FROM recording_progress rp JOIN chapter_packages p ON p.id=rp.package_id WHERE rp.user_id=? ORDER BY rp.updated_at DESC",
        )
        .all(uid),
      practiceResults: await db
        .prepare(
          "SELECT a.id,a.score,a.total,a.created_at,r.title FROM attempts a JOIN artifacts r ON r.id=a.artifact_id WHERE a.user_id=? ORDER BY a.seq DESC LIMIT 30",
        )
        .all(uid),
    });
  });
  const aiLimit = rateLimit({
    windowMs: 60000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    message: {
      error: "Please wait a moment before asking again.",
    },
  });
  const voiceSaveLimit = rateLimit({
    windowMs: 60000,
    limit: 120,
    keyGenerator: (req) => req.user.id,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      error: "Voice progress is arriving too quickly. Pause and reconnect.",
    },
  });
  const lessonFor = async (req) => {
    const lesson = await db
      .prepare("SELECT * FROM lessons WHERE id=? AND user_id=?")
      .get(req.params.id, req.user.id);
    if (!lesson)
      throw Object.assign(new Error("Lesson not found."), {
        status: 404,
      });
    return {
      ...lesson,
      legacy: !lesson.source_book,
    };
  };
  const teaching = installTeachingRoutes({
    app,
    db,
    lessonFor,
    ai,
    aiLimit,
    speechLimit: voiceSaveLimit,
    tutors,
    preparedSpeech: async (lesson, turnId, sceneId) => {
      const saved = await chapters.savedScene(lesson, turnId, sceneId);
      return saved ? chapters.audioFor(saved.p, saved.t, saved.scene) : null;
    },
  });
  const chapters = await createChapterService({
    db,
    ai,
    bookLibrary,
    tutors,
    ...chapterOptions,
  });
  installChapterRoutes({
    app,
    db,
    chapters,
    lessonFor,
    teaching,
    aiLimit,
  });
  app.post(
    "/api/lessons",
    aiLimit,
    atomic(db, async (req, res) => {
      const p = z
        .object({
          topic: z.string().trim().min(2).max(500),
          tutor: z.string(),
          language: languageSchema.optional(),
          ...studyContextSchema,
        })
        .parse(req.body);
      const tutor = tutors.find((t) => t.id === p.tutor);
      if (!tutor)
        return res.status(400).json({
          error: "Choose a valid tutor.",
        });
      const source = bookLibrary.context(p.bookId, p.chapterIndex, p.topic);
      if (
        source.tutorId
          ? source.tutorId !== tutor.id
          : source.subject !== tutor.subject
      )
        return res.status(400).json({
          error: "Choose the teacher for this textbook’s subject.",
        });
      if (!ai.available)
        return res.status(503).json({
          error:
            "AI teaching is not configured. Set AI_PROVIDER and its matching GEMINI_API_KEY or OPENAI_API_KEY on the server.",
        });
      const lid = id();
      await db
        .prepare(
          "INSERT INTO lessons(id,user_id,topic,subject,tutor,language,source_book,source_chapter,source_revision,source_chapter_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
        )
        .run(
          lid,
          req.user.id,
          p.topic,
          source.subject,
          tutor.id,
          p.language ??
            (await subjectLanguageFor(db, req.user.id, source.subject)) ??
            defaultTeachingLanguage(source.subject),
          p.bookId,
          p.chapterIndex,
          source.revision,
          source.chapterId,
        );
      await event(db, req.user.id, "lesson", "Started " + p.topic);
      res.status(201).json({
        lesson: await db.prepare("SELECT * FROM lessons WHERE id=?").get(lid),
      });
    }),
  );
  app.get("/api/lessons/:id", async (req, res) => {
    const lesson = await lessonFor(req);
    let source = null;
    if (lesson.source_book) {
      try {
        source = publicSource(
          bookLibrary.context(
            lesson.source_book,
            lesson.source_chapter,
            lesson.topic,
            {
              revision: lesson.source_revision,
            },
          ),
        );
      } catch {}
    }
    res.json({
      lesson,
      source,
      previousLessonId:
        (
          await db
            .prepare(
              "SELECT previous_id FROM lesson_variants WHERE lesson_id=?",
            )
            .get(lesson.id)
        )?.previous_id || null,
      turns: (
        await db
          .prepare("SELECT * FROM turns WHERE lesson_id=? ORDER BY seq")
          .all(lesson.id)
      ).map((t) => ({
        ...t,
        board: t.board ? publicBoard(JSON.parse(t.board)) : null,
      })),
    });
  });
  const pending = new Set();
  app.post(
    "/api/lessons/:id/language",
    aiLimit,
    atomic(db, async (req, res) => {
      const lesson = await lessonFor(req);
      const p = z
        .object({
          language: languageSchema,
          sceneContext: z
            .object({
              turnId: z.string(),
              sceneId: z.string(),
            })
            .optional(),
        })
        .parse(req.body);
      if (lesson.status !== "active" || lesson.legacy)
        return res.status(409).json({
          error: "Choose an active textbook lesson.",
        });
      if (pending.has(lesson.id))
        return res.status(409).json({
          error: "Wait for the current answer before changing language.",
        });
      if (p.language === lesson.language)
        return res.json({
          lesson,
        });
      if (!ai.available)
        return res.status(503).json({
          error: "AI teaching is currently unavailable.",
        });
      // Retain the exact source edition and the student's original class. A
      // prepared script/audio package is immutable and belongs to one language.
      bookLibrary.context(
        lesson.source_book,
        lesson.source_chapter,
        lesson.topic,
        {
          revision: lesson.source_revision,
        },
      );
      const previous = await chapters.state(lesson);
      const topic = previous?.topics.find(
        (t) => t.id === previous.currentTopicId,
      );
      let pages = topic?.plan.pages || [];
      if (p.sceneContext) {
        const turn = await teaching.turnFor(lesson, p.sceneContext.turnId);
        const scene = teaching.sceneFor(turn, p.sceneContext.sceneId);
        if (
          turn.board?.chapterTopic?.topicId === topic?.id &&
          scene.sourcePages?.length
        )
          pages = scene.sourcePages.filter((page) => pages.includes(page));
      }
      const next = {
        ...lesson,
        id: id(),
        language: p.language,
      };
      await db.transaction(async () => {
        await db
          .prepare(
            "INSERT INTO lessons(id,user_id,topic,subject,tutor,language,source_book,source_chapter,source_revision,source_chapter_id) VALUES(?,?,?,?,?,?,?,?,?,?)",
          )
          .run(
            next.id,
            req.user.id,
            next.topic,
            next.subject,
            next.tutor,
            next.language,
            next.source_book,
            next.source_chapter,
            next.source_revision,
            next.source_chapter_id,
          );
        await db
          .prepare(
            "INSERT INTO lesson_variants(lesson_id,previous_id,root_id) VALUES(?,?,?)",
          )
          .run(
            next.id,
            lesson.id,
            (
              await db
                .prepare(
                  "SELECT root_id FROM lesson_variants WHERE lesson_id=?",
                )
                .get(lesson.id)
            )?.root_id || lesson.id,
          );
        if (previous)
          await chapters.ensure(next, {
            resumePages: pages,
          });
        await event(
          db,
          req.user.id,
          "lesson",
          `Continued ${next.topic} in ${next.language}`,
        );
      });
      res.status(201).json({
        lesson: await db
          .prepare("SELECT * FROM lessons WHERE id=?")
          .get(next.id),
      });
    }),
  );
  app.post("/api/lessons/:id/turn", aiLimit, async (req, res) => {
    const lesson = await lessonFor(req);
    const { message, sceneContext } = z
      .object({
        message: z.string().trim().min(1).max(4000),
        sceneContext: z
          .object({
            turnId: z.string().min(1),
            sceneId: z.string().min(1),
            objectId: z.string().max(40).optional(),
            parameters: z
              .object({
                angle: z.number().min(10).max(70),
              })
              .optional(),
          })
          .optional(),
      })
      .parse(req.body);
    if (lesson.status === "completed")
      return res.status(409).json({
        error: "This lesson is complete. Start a new class to continue.",
      });
    if (pending.has(lesson.id))
      return res.status(409).json({
        error: "Your tutor is still preparing the previous response.",
      });
    return withLease(db, "lesson:" + lesson.id, async (assertLease) => {
      pending.add(lesson.id);
      try {
        const current = await db
          .prepare("SELECT status FROM lessons WHERE id=?")
          .get(lesson.id);
        if (current?.status !== "active")
          throw Object.assign(
            new Error(
              "This lesson is complete. Start a new class to continue.",
            ),
            { status: 409, expose: true },
          );
        const history = await db
          .prepare(
            "SELECT role,content,board FROM turns WHERE lesson_id=? ORDER BY seq",
          )
          .all(lesson.id);
        if (!lesson.source_book)
          return res.status(409).json({
            error:
              "This older lesson is read-only. Choose a textbook chapter to start a new class.",
          });
        let visibleScene;
        if (sceneContext) {
          const turn = await teaching.turnFor(lesson, sceneContext.turnId);
          const scene = teaching.sceneFor(turn, sceneContext.sceneId);
          if (
            sceneContext.objectId &&
            !scene.objectIds?.includes(sceneContext.objectId)
          )
            return res.status(400).json({
              error: "Choose an object visible in this scene.",
            });
          visibleScene = {
            title: scene.title,
            narration: scene.narration,
            template: scene.template,
            objectId: sceneContext.objectId,
            visualSpec: scene.visualSpec,
            parameters:
              scene.template === "plane-reflection" && sceneContext.parameters
                ? {
                    incidenceAngle: sceneContext.parameters.angle,
                    reflectedAngle: sceneContext.parameters.angle,
                  }
                : undefined,
            pageNumbers:
              scene.sourcePages ||
              turn.board.citations?.map((c) => c.page) ||
              [],
          };
        }
        const teachingFocus = visibleScene
          ? {
              title: visibleScene.title,
              summary: visibleScene.narration,
              pageNumbers: visibleScene.pageNumbers,
            }
          : latestTeachingFocus(history);
        const intent = teachingIntent(message, history);
        const focusPages = teachingFocus?.pageNumbers || [];
        let query = message;
        if (ai.searchQuery)
          query = await ai.searchQuery({
            message,
            history,
            topic: lesson.topic,
            language: lesson.language,
            teachingFocus,
          });
        const source = bookLibrary.context(
          lesson.source_book,
          lesson.source_chapter,
          query,
          {
            revision: lesson.source_revision,
            focusPages,
            preferFocus: intent.followup && !!teachingFocus,
          },
        );
        if (!lesson.source_revision)
          await db
            .prepare(
              "UPDATE lessons SET source_revision=?,source_chapter_id=? WHERE id=?",
            )
            .run(source.revision, source.chapterId, lesson.id);
        const answer = await ai.teach({
          lesson,
          user: req.user,
          history,
          message,
          tutor: tutors.find((t) => t.id === lesson.tutor),
          source,
          teachingFocus,
          sceneContext: visibleScene,
          assets: chapters.assetsFor(source),
          preferences: await getTeachingPreferences(db, req.user.id),
          learningContext: await getLearningContext(
            db,
            req.user.id,
            lesson.source_chapter_id,
          ),
        });
        await db.transaction(async () => {
          const latest = await db
            .prepare(
              "SELECT status FROM lessons WHERE id=?" +
                (db.dialect === "postgres" ? " FOR UPDATE" : ""),
            )
            .get(lesson.id);
          if (latest?.status !== "active")
            throw Object.assign(
              new Error(
                "This lesson changed while the answer was preparing. Reopen your class.",
              ),
              { status: 409, expose: true },
            );
          await assertLease();
          await db
            .prepare(
              "INSERT INTO turns(id,lesson_id,role,content) VALUES(?,?,?,?)",
            )
            .run(id(), lesson.id, "user", message);
          const turnId = id();
          answer.turnId = turnId;
          await db
            .prepare(
              "INSERT INTO turns(id,lesson_id,role,content,board) VALUES(?,?,?,?,?)",
            )
            .run(
              turnId,
              lesson.id,
              "assistant",
              answer.speech,
              JSON.stringify(answer.board),
            );
          await db
            .prepare("UPDATE lessons SET updated_at=app_now() WHERE id=?")
            .run(lesson.id);
          await db
            .prepare(
              "UPDATE chapter_doubts SET turn_id=?,updated_at=app_now() WHERE lesson_id=?",
            )
            .run(turnId, lesson.id);
        });
        res.json({
          ...answer,
          board: publicBoard(answer.board),
          source: publicSource(source),
        });
      } finally {
        pending.delete(lesson.id);
      }
    });
  });
  app.post(
    "/api/lessons/:id/complete",
    atomic(db, async (req, res) => {
      const lesson = await lessonFor(req);
      if (pending.has(lesson.id))
        return res.status(409).json({
          error: "Wait for your tutor to finish before completing the lesson.",
        });
      if (lesson.status !== "completed") {
        const count = (
          await db
            .prepare(
              "SELECT COUNT(*) AS n FROM turns WHERE lesson_id=? AND role='assistant'",
            )
            .get(lesson.id)
        ).n;
        if (!count)
          return res.status(400).json({
            error: "Learn at least one step before completing this class.",
          });
        await db
          .prepare(
            "UPDATE lessons SET status='completed',updated_at=app_now() WHERE id=?",
          )
          .run(lesson.id);
        await event(db, req.user.id, "completed", lesson.topic, 20);
      }
      res.json({
        ok: true,
      });
    }),
  );
  app.post(
    "/api/lessons/:id/voice",
    aiLimit,
    atomic(db, async (req, res) => {
      const lesson = await lessonFor(req);
      if (lesson.status === "completed")
        return res.status(409).json({
          error: "This class is complete.",
        });
      if (!lesson.source_book)
        return res.status(409).json({
          error: "Choose a textbook chapter to start a voice lesson.",
        });
      bookLibrary.context(
        lesson.source_book,
        lesson.source_chapter,
        lesson.topic,
        {
          revision: lesson.source_revision,
        },
      );
      if (!ai.voiceAvailable)
        return res.status(503).json({
          error: "Voice teaching is not configured.",
        });
      res.set("Cache-Control", "no-store").json({
        provider: "grounded",
        language: lesson.language,
      });
    }),
  );
  app.post("/api/lessons/:id/speech", aiLimit, async (req, res) => {
    const lesson = await lessonFor(req);
    const { turnId } = z
      .object({
        turnId: z.string().min(1),
      })
      .parse(req.body);
    const turn = await db
      .prepare(
        "SELECT content FROM turns WHERE id=? AND lesson_id=? AND role='assistant'",
      )
      .get(turnId, lesson.id);
    if (!turn)
      return res.status(404).json({
        error: "Saved teacher response not found.",
      });
    if (!lesson.source_book || !ai.speech)
      return res.status(409).json({
        error: "Speech is unavailable for this lesson.",
      });
    const audio = await ai.speech({
      text: turn.content,
      language: lesson.language,
      tutor: tutors.find((t) => t.id === lesson.tutor),
    });
    res.set("Cache-Control", "no-store").json(audio);
  });
  app.post(
    "/api/lessons/:id/transcribe",
    aiLimit,
    express.raw({
      type: ["audio/*", "video/webm"],
      limit: "2mb",
    }),
    async (req, res) => {
      const lesson = await lessonFor(req);
      if (lesson.status === "completed" || !lesson.source_book)
        return res.status(409).json({
          error: "Start an active textbook lesson first.",
        });
      if (!Buffer.isBuffer(req.body) || !req.body.length || !ai.transcribe)
        return res.status(400).json({
          error: "Record a short question first.",
        });
      const text = await ai.transcribe({
        data: req.body.toString("base64"),
        mimeType: req.get("content-type").split(";")[0],
        language: lesson.language,
      });
      res.set("Cache-Control", "no-store").json({
        text,
      });
    },
  );
  app.post(
    "/api/lessons/:id/voice-turn",
    voiceSaveLimit,
    atomic(db, async (req, res) => {
      await lessonFor(req);
      res.status(409).json({
        error:
          "Use the textbook lesson endpoint for voice questions. Teacher answers are validated and saved by the server.",
      });
    }),
  );
  app.get("/api/library", async (req, res) =>
    res.json({
      artifacts: await db
        .prepare(
          "SELECT id,kind,title,created_at,json_value(content,'$.source.bookId') AS book_id FROM artifacts WHERE user_id=? ORDER BY seq DESC",
        )
        .all(req.user.id),
      bookmarks: await db
        .prepare(
          "SELECT b.*,l.subject,l.source_book AS book_id FROM bookmarks b LEFT JOIN lessons l ON l.id=b.lesson_id WHERE b.user_id=? ORDER BY b.seq DESC",
        )
        .all(req.user.id),
    }),
  );
  app.post(
    "/api/bookmarks",
    atomic(db, async (req, res) => {
      const p = z
        .object({
          title: z.string().trim().min(1).max(500),
          kind: z.enum(["remember", "confused", "mistake", "bookmark"]),
          content: z.string().trim().min(1).max(20000),
          lessonId: z.string().optional(),
        })
        .parse(req.body);
      if (
        p.lessonId &&
        !(await db
          .prepare("SELECT id FROM lessons WHERE id=? AND user_id=?")
          .get(p.lessonId, req.user.id))
      )
        return res.status(404).json({
          error: "Lesson not found.",
        });
      const bid = id();
      await db
        .prepare(
          "INSERT INTO bookmarks(id,user_id,title,kind,content,lesson_id) VALUES(?,?,?,?,?,?)",
        )
        .run(bid, req.user.id, p.title, p.kind, p.content, p.lessonId || null);
      res.status(201).json({
        id: bid,
      });
    }),
  );
  app.delete(
    "/api/bookmarks/:id",
    atomic(db, async (req, res) => {
      await db
        .prepare("DELETE FROM bookmarks WHERE id=? AND user_id=?")
        .run(req.params.id, req.user.id);
      res.json({
        ok: true,
      });
    }),
  );
  app.post("/api/resources", aiLimit, async (req, res) => {
    const p = z
      .object({
        kind: z.enum([
          "notes",
          "flashcards",
          "formula-sheet",
          "quiz",
          "rapid-fire",
          "explain-back",
          "concept",
          "video-notes",
          "visualizer",
          "mindmap",
          "infographic",
          "mnemonic",
          "prompts",
          "podcast",
          "story",
          "vocab",
        ]),
        topic: z.string().trim().min(2).max(500),
        source: z.string().max(30000).optional(),
        ...studyContextSchema,
      })
      .parse(req.body);
    if (p.kind === "video-notes")
      return res.status(400).json({
        error:
          "External video notes are outside this textbook curriculum. Choose chapter notes instead.",
      });
    if (p.kind === "explain-back" && !p.source?.trim())
      return res.status(400).json({
        error: "Provide your explanation first.",
      });
    const query = ai.searchQuery
      ? await ai.searchQuery({
          message: p.topic,
          history: [],
          topic: p.topic,
          language: req.user.language,
        })
      : p.topic;
    const bookSource = bookLibrary.context(p.bookId, p.chapterIndex, query);
    const content = await ai.resource({
      ...p,
      source: bookSource,
      studentInput: p.source,
      user: req.user,
    });
    content.source = {
      ...publicSource(bookSource),
      pageNumbers: content.citations?.length
        ? [...new Set(content.citations.map((c) => c.page))]
        : bookSource.pageNumbers,
    };
    const aid = id();
    await db
      .prepare(
        "INSERT INTO artifacts(id,user_id,kind,title,content) VALUES(?,?,?,?,?)",
      )
      .run(aid, req.user.id, p.kind, content.title, JSON.stringify(content));
    await event(db, req.user.id, "resource", content.title, 5);
    res.status(201).json({
      id: aid,
    });
  });
  app.get("/api/resources/:id", async (req, res) => {
    const a = await db
      .prepare("SELECT * FROM artifacts WHERE id=? AND user_id=?")
      .get(req.params.id, req.user.id);
    if (!a)
      return res.status(404).json({
        error: "Resource not found.",
      });
    const content = JSON.parse(a.content);
    const attempt = await db
      .prepare("SELECT * FROM attempts WHERE artifact_id=? AND user_id=?")
      .get(a.id, req.user.id);
    if (!attempt && ["quiz", "rapid-fire"].includes(a.kind))
      content.questions = content.questions.map(
        ({ answer, explanation, ...q }) => q,
      );
    res.json({
      artifact: {
        ...a,
        content,
      },
      attempt: attempt
        ? {
            ...attempt,
            answers: JSON.parse(attempt.answers),
          }
        : null,
    });
  });
  app.post(
    "/api/resources/:id/submit",
    atomic(db, async (req, res) => {
      const a = await db
        .prepare("SELECT * FROM artifacts WHERE id=? AND user_id=?")
        .get(req.params.id, req.user.id);
      if (!a)
        return res.status(404).json({
          error: "Quiz not found.",
        });
      if (!["quiz", "rapid-fire"].includes(a.kind))
        return res.status(400).json({
          error: "This resource is not a quiz.",
        });
      if (
        await db
          .prepare("SELECT id FROM attempts WHERE user_id=? AND artifact_id=?")
          .get(req.user.id, a.id)
      )
        return res.status(409).json({
          error: "This quiz has already been submitted.",
        });
      const questions = JSON.parse(a.content).questions;
      const { answers } = z
        .object({
          answers: z.array(z.number().int().min(-1).max(20)),
        })
        .parse(req.body);
      if (
        !questions.length ||
        answers.length !== questions.length ||
        answers.some((v, i) => v >= questions[i].choices.length)
      )
        return res.status(400).json({
          error: "Submit an answer for each question.",
        });
      const score = questions.reduce(
        (n, q, i) => n + (q.answer === answers[i] ? 1 : 0),
        0,
      );
      await db
        .prepare(
          "INSERT INTO attempts(id,user_id,artifact_id,answers,score,total) VALUES(?,?,?,?,?,?)",
        )
        .run(
          id(),
          req.user.id,
          a.id,
          JSON.stringify(answers),
          score,
          questions.length,
        );
      await event(db, req.user.id, "quiz", a.title, score * 5);
      res.json({
        score,
        total: questions.length,
        questions,
      });
    }),
  );
  app.use("/api", (_req, res) =>
    res.status(404).json({
      error: "API endpoint not found.",
    }),
  );
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error: err.issues[0]?.message || "Invalid input.",
      });
    console.error("Request failed:", err.name, err.status || 500);
    if (err.retryAfter) res.set("Retry-After", String(err.retryAfter));
    res.status(err.status >= 400 && err.status < 600 ? err.status : 500).json({
      error:
        err.expose || err.status === 503
          ? err.message
          : err.status === 404
            ? err.message
            : err.status === 502
              ? err.message
              : "The request could not be completed. Please try again.",
    });
  });
  return {
    app,
    db,
    chapters,
    bookLibrary,
  };
}
