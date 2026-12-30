import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.mjs";
import { openDatabase } from "./database-fixture.mjs";
import { Board } from "../server/ai.mjs";
import { createBookLibrary } from "../server/books.mjs";
const board = {
  title: "Coordinates",
  summary: "Two numbers locate a point.",
  blocks: [
    {
      kind: "heading",
      text: "Ordered pairs",
    },
    {
      kind: "equation",
      text: "A = (3, 2)",
    },
  ],
  diagram: {
    kind: "cartesian",
    labels: [],
    points: [
      {
        x: 3,
        y: 2,
        label: "A",
      },
    ],
  },
  check: {
    question: "Which is the x coordinate?",
    choices: ["3", "2"],
    answer: 0,
    explanation: "The x coordinate comes first.",
  },
  nextTopics: ["Quadrants"],
};
const resource = {
  title: "Coordinates quiz",
  summary: "Check your understanding.",
  sections: [],
  cards: [],
  questions: [
    {
      question: "What is the x coordinate of (3,2)?",
      choices: ["3", "2"],
      answer: 0,
      explanation: "The first coordinate is x.",
    },
    {
      question: "Where is the origin?",
      choices: ["(1,1)", "(0,0)"],
      answer: 1,
      explanation: "Both coordinates are zero.",
    },
  ],
};
async function harness(
  ai = {
    available: true,
    teach: async () => ({
      speech: "Coordinates describe position.",
      board,
    }),
    resource: async () => resource,
    realtime: async () => ({
      value: "test-only-ephemeral",
      expires_at: Date.now() + 60000,
    }),
  },
  bookLibrary,
  options = {},
) {
  const codes = new Map();
  const db = await openDatabase(":memory:");
  const { app } = await createApp({
    db,
    ai,
    ...(bookLibrary
      ? {
          bookLibrary,
        }
      : {}),
    ...options,
    auth: {
      production: false,
      secret: "test-only-secret",
      deliver: async (email, code) => codes.set(email, code),
    },
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = "http://127.0.0.1:" + server.address().port;
  async function request(
    path,
    { method = "GET", body, cookie, headers = {} } = {},
  ) {
    const response = await fetch(base + "/api" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie
          ? {
              Cookie: cookie,
            }
          : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: response.status,
      data: await response.json(),
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }
  async function login(email) {
    const sent = await request("/auth/request", {
      method: "POST",
      body: {
        email,
      },
    });
    assert.equal(sent.status, 200);
    const verified = await request("/auth/verify", {
      method: "POST",
      body: {
        email,
        code: codes.get(email),
      },
    });
    assert.equal(verified.status, 200);
    assert.ok(verified.cookie);
    return verified.cookie;
  }
  return {
    base,
    db,
    codes,
    request,
    login,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}
test("subject defaults apply to every textbook entry point and explicit explanation choices remain respected", async () => {
  const h = await harness();
  try {
    const cookie = await h.login("subject-languages@example.test");
    const other = await h.login("other-language-user@example.test");
    const { data: catalog } = await h.request("/catalog", {
      cookie,
    });
    let hindi;
    for (const book of catalog.books) {
      const tutor = catalog.tutors.find((t) =>
        book.tutorId ? t.id === book.tutorId : t.subject === book.subject,
      );
      const result = await h.request("/lessons", {
        cookie,
        method: "POST",
        body: {
          topic: book.chapters[0],
          tutor: tutor.id,
          bookId: book.id,
          chapterIndex: 0,
        },
      });
      assert.equal(result.status, 201, JSON.stringify(result.data));
      const expected =
        book.subject === "Hindi"
          ? "Hindi"
          : book.subject === "Marathi"
            ? "Marathi"
            : "English";
      assert.equal(result.data.lesson.language, expected, book.title);
      if (book.subject === "Hindi") hindi = result.data.lesson;
    }
    const explicit = await h.request("/lessons", {
      cookie,
      method: "POST",
      body: {
        topic: hindi.topic,
        tutor: hindi.tutor,
        bookId: hindi.source_book,
        chapterIndex: hindi.source_chapter,
        language: "English",
      },
    });
    assert.equal(explicit.data.lesson.language, "English");
    assert.equal(
      (
        await h.request(`/lessons/${hindi.id}/language`, {
          cookie: other,
          method: "POST",
          body: {
            language: "English",
          },
        })
      ).status,
      404,
    );
    const unchanged = await h.request(`/lessons/${hindi.id}/language`, {
      cookie,
      method: "POST",
      body: {
        language: "Hindi",
      },
    });
    assert.equal(unchanged.data.lesson.id, hindi.id);
    assert.equal(
      (
        await h.request(`/lessons/${hindi.id}/language`, {
          cookie,
          method: "POST",
          body: {
            language: "unsupported",
          },
        })
      ).status,
      400,
    );
    const switched = await h.request(`/lessons/${hindi.id}/language`, {
      cookie,
      method: "POST",
      body: {
        language: "English",
      },
    });
    assert.equal(switched.status, 201);
    assert.equal(switched.data.lesson.language, "English");
    assert.equal(switched.data.lesson.source_revision, hindi.source_revision);
    assert.equal(
      (
        await h.request(`/lessons/${hindi.id}`, {
          cookie,
        })
      ).data.lesson.language,
      "Hindi",
    );
    await h.db
      .prepare("UPDATE lessons SET status='completed' WHERE id=?")
      .run(hindi.id);
    assert.equal(
      (
        await h.request(`/lessons/${hindi.id}/language`, {
          cookie,
          method: "POST",
          body: {
            language: "English",
          },
        })
      ).status,
      409,
    );
  } finally {
    await h.close();
  }
});
test("visual follow-ups recover the active page after a refusal; image routes enforce sign-in and chapter boundaries", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yolearn-image-route-"));
  const image = join(dir, "page.png");
  writeFileSync(image, Buffer.from("89504e470d0a1a0a", "hex"));
  let calls = 0,
    renderCalls = 0;
  const h = await harness(
    {
      available: true,
      searchQuery: async ({ message }) => message,
      teach: async ({ source, teachingFocus }) => {
        calls++;
        if (calls === 3) {
          assert.deepEqual(teachingFocus.pageNumbers, [135]);
          assert.ok(source.pageNumbers.includes(135));
        }
        return {
          speech: "Sign convention",
          board: {
            ...board,
            title: "Cartesian Sign Conventions",
            supported: calls !== 2,
            citations:
              calls === 2
                ? []
                : [
                    {
                      page: 135,
                      printedPage: 125,
                    },
                  ],
          },
        };
      },
    },
    undefined,
    {
      renderBookPage: async (info) => {
        renderCalls++;
        assert.equal(info.page, 135);
        return image;
      },
    },
  );
  try {
    const path = "/books/science-maharashtra-9/chapters/10/pages/135/image";
    assert.equal((await h.request(path)).status, 401);
    const cookie = await h.login("visual-followup@example.test");
    const { data, status } = await h.request("/lessons", {
      method: "POST",
      cookie,
      body: {
        topic: "Reflection of Light",
        tutor: "pooja",
        language: "English",
        bookId: "science-maharashtra-9",
        chapterIndex: 10,
      },
    });
    assert.equal(status, 201);
    for (const message of [
      "Cartesian sign conventions",
      "Something unsupported",
      "Please provide images, diagrams and real world examples so I can understand better",
    ]) {
      assert.equal(
        (
          await h.request(`/lessons/${data.lesson.id}/turn`, {
            method: "POST",
            cookie,
            body: {
              message,
            },
          })
        ).status,
        200,
      );
    }
    const response = await fetch(h.base + "/api" + path, {
      headers: {
        Cookie: cookie,
      },
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /image\/png/);
    assert.match(response.headers.get("cache-control"), /private/);
    assert.equal(
      Buffer.from(await response.arrayBuffer())
        .subarray(1, 4)
        .toString(),
      "PNG",
    );
    for (const invalid of [
      path.replace("/135/", "/1/"),
      path + "?revision=invalid",
      path.replace("/10/", "/999/"),
    ])
      assert.equal(
        (
          await h.request(invalid, {
            cookie,
          })
        ).status,
        400,
      );
    assert.equal(renderCalls, 1);
  } finally {
    await h.close();
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  }
});
test("local textbooks require sign-in, retrieve only the selected chapter, and supply lesson and resource context", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yolearn-book-test-"));
  const pdf = join(dir, "test.pdf");
  writeFileSync(pdf, "%PDF-1.7\nTest-only document bytes.\n%%EOF");
  const stat = statSync(pdf);
  writeFileSync(
    join(dir, "test-book.json"),
    JSON.stringify({
      bytes: stat.size,
      modified: stat.mtimeMs,
      pages: [
        {
          page: 1,
          text: "Coordinates locate a point using an ordered pair.",
        },
        {
          page: 2,
          text: "The x coordinate comes before the y coordinate.",
        },
        {
          page: 3,
          text: "A separate chapter about electricity.",
        },
        {
          page: 4,
          text: "Electric current is the flow of charge.",
        },
      ],
    }),
  );
  const library = createBookLibrary({
    rootDir: dir,
    indexDir: dir,
    definitions: [
      {
        id: "test-book",
        file: "test.pdf",
        title: "Test textbook",
        subject: "Mathematics",
        grade: 9,
        board: "Test",
        pageCount: 4,
        chapters: ["Coordinates", "Electricity"],
        chapterPages: [1, 3],
      },
    ],
  });
  const selected = library.context("test-book", 0, "x coordinate");
  assert.deepEqual(selected.pageNumbers, [1, 2]);
  assert.ok(!selected.text.includes("electricity"));
  assert.throws(() => library.context("../../test", 0), /valid textbook/);
  assert.throws(() => library.context("test-book", 2), /valid textbook/);
  let teachSource, resourceSource;
  const h = await harness(
    {
      available: true,
      teach: async (args) => {
        teachSource = args.source;
        return {
          speech: "Coordinates locate points.",
          board,
        };
      },
      resource: async (args) => {
        resourceSource = args.source;
        return structuredClone(resource);
      },
    },
    library,
  );
  try {
    assert.equal(
      (await fetch(h.base + "/api/books/test-book/document")).status,
      401,
    );
    const cookie = await h.login("reader@example.test");
    const response = await fetch(h.base + "/api/books/test-book/document", {
      headers: {
        Cookie: cookie,
        Range: "bytes=0-7",
      },
    });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get("content-type"), "application/pdf");
    assert.match(await response.text(), /^%PDF/);
    assert.equal(
      (
        await h.request("/books/unknown/document", {
          cookie,
        })
      ).status,
      404,
    );
    const started = await h.request("/lessons", {
      method: "POST",
      cookie,
      body: {
        topic: "Coordinates",
        tutor: "dev",
        bookId: "test-book",
        chapterIndex: 0,
      },
    });
    assert.equal(started.status, 201);
    assert.equal(started.data.lesson.source_book, "test-book");
    await h.request("/lessons/" + started.data.lesson.id + "/turn", {
      method: "POST",
      cookie,
      body: {
        message: "Explain x coordinates",
      },
    });
    assert.equal(teachSource.chapter, "Coordinates");
    assert.ok(!teachSource.text.includes("electricity"));
    const made = await h.request("/resources", {
      method: "POST",
      cookie,
      body: {
        kind: "notes",
        topic: "Electricity",
        bookId: "test-book",
        chapterIndex: 1,
      },
    });
    assert.equal(made.status, 201);
    assert.ok(resourceSource.text.includes("flow of charge"));
    const saved = await h.request("/resources/" + made.data.id, {
      cookie,
    });
    assert.deepEqual(saved.data.artifact.content.source.pageNumbers, [3, 4]);
  } finally {
    await h.close();
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  }
});
test("OTP authentication rejects guesses, consumes codes, expires sessions on logout, and blocks cross-site writes", async () => {
  const h = await harness();
  try {
    assert.equal((await h.request("/catalog")).status, 401);
    assert.equal(
      (
        await h.request("/auth/request", {
          method: "POST",
          body: {
            email: "not-an-email",
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request("/auth/request", {
          method: "POST",
          body: {
            email: "student@example.com",
          },
          headers: {
            Origin: "https://untrusted.example",
          },
        })
      ).status,
      403,
    );
    await h.request("/auth/request", {
      method: "POST",
      body: {
        email: "student@example.com",
      },
    });
    assert.equal(
      (
        await h.request("/auth/request", {
          method: "POST",
          body: {
            email: "student@example.com",
          },
        })
      ).status,
      429,
    );
    const valid = h.codes.get("student@example.com");
    const wrong = valid === "111111" ? "222222" : "111111";
    assert.equal(
      (
        await h.request("/auth/verify", {
          method: "POST",
          body: {
            email: "student@example.com",
            code: wrong,
          },
        })
      ).status,
      400,
    );
    const r = await h.request("/auth/verify", {
      method: "POST",
      body: {
        email: "student@example.com",
        code: valid,
      },
    });
    assert.equal(r.status, 200);
    assert.equal(
      (
        await h.request("/auth/verify", {
          method: "POST",
          body: {
            email: "student@example.com",
            code: valid,
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request("/me", {
          cookie: r.cookie,
        })
      ).data.user.email,
      "student@example.com",
    );
    await h.request("/auth/logout", {
      method: "POST",
      cookie: r.cookie,
      body: {},
    });
    assert.equal(
      (
        await h.request("/catalog", {
          cookie: r.cookie,
        })
      ).status,
      401,
    );
  } finally {
    await h.close();
  }
});
test("OTP attempts stop at five and expired codes cannot sign in", async () => {
  const h = await harness();
  try {
    await h.request("/auth/request", {
      method: "POST",
      body: {
        email: "locked@example.com",
      },
    });
    const code = h.codes.get("locked@example.com");
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++)
      await h.request("/auth/verify", {
        method: "POST",
        body: {
          email: "locked@example.com",
          code: wrong,
        },
      });
    assert.equal(
      (
        await h.request("/auth/verify", {
          method: "POST",
          body: {
            email: "locked@example.com",
            code,
          },
        })
      ).status,
      400,
    );
    await h.request("/auth/request", {
      method: "POST",
      body: {
        email: "expired@example.com",
      },
    });
    await h.db
      .prepare("UPDATE otps SET expires=0 WHERE email=?")
      .run("expired@example.com");
    assert.equal(
      (
        await h.request("/auth/verify", {
          method: "POST",
          body: {
            email: "expired@example.com",
            code: h.codes.get("expired@example.com"),
          },
        })
      ).status,
      400,
    );
  } finally {
    await h.close();
  }
});
test("lesson ownership, persisted turns, completion and XP are enforced server-side", async () => {
  const h = await harness();
  try {
    const a = await h.login("a@example.com"),
      b = await h.login("b@example.com");
    const made = await h.request("/lessons", {
      method: "POST",
      cookie: a,
      body: {
        topic: "Coordinate geometry",
        tutor: "dev",
        language: "English",
        bookId: "mathematics-2-maharashtra-9",
        chapterIndex: 6,
      },
    });
    assert.equal(made.status, 201);
    const lid = made.data.lesson.id;
    assert.equal(
      (
        await h.request("/lessons/" + lid, {
          cookie: b,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request("/lessons/" + lid + "/turn", {
          method: "POST",
          cookie: b,
          body: {
            message: "Hello",
          },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request("/lessons/" + lid + "/complete", {
          method: "POST",
          cookie: a,
          body: {},
        })
      ).status,
      400,
    );
    const turn = await h.request("/lessons/" + lid + "/turn", {
      method: "POST",
      cookie: a,
      body: {
        message: "Teach me",
      },
    });
    assert.equal(turn.status, 200);
    assert.deepEqual(Board.parse(turn.data.board), board);
    const loaded = (
      await h.request("/lessons/" + lid, {
        cookie: a,
      })
    ).data;
    assert.equal(loaded.turns.length, 2);
    assert.equal(loaded.turns[0].content, "Teach me");
    for (let i = 0; i < 2; i++)
      assert.equal(
        (
          await h.request("/lessons/" + lid + "/complete", {
            method: "POST",
            cookie: a,
            body: {},
          })
        ).status,
        200,
      );
    assert.equal(
      (
        await h.request("/dashboard", {
          cookie: a,
        })
      ).data.xp,
      20,
    );
    assert.equal(
      (
        await h.request("/lessons/" + lid + "/turn", {
          method: "POST",
          cookie: a,
          body: {
            message: "Again",
          },
        })
      ).status,
      409,
    );
  } finally {
    await h.close();
  }
});
test("quizzes hide answers, grade server-side, prevent repeat rewards and isolate users", async () => {
  const h = await harness();
  try {
    const a = await h.login("quiz@example.com"),
      b = await h.login("other@example.com");
    const made = await h.request("/resources", {
      method: "POST",
      cookie: a,
      body: {
        kind: "quiz",
        topic: "Coordinates",
        bookId: "mathematics-2-maharashtra-9",
        chapterIndex: 6,
      },
    });
    const rid = made.data.id;
    const before = await h.request("/resources/" + rid, {
      cookie: a,
    });
    assert.equal(before.data.artifact.content.questions[0].answer, undefined);
    assert.equal(
      before.data.artifact.content.questions[0].explanation,
      undefined,
    );
    assert.equal(
      (
        await h.request("/resources/" + rid, {
          cookie: b,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request("/resources/" + rid + "/submit", {
          method: "POST",
          cookie: a,
          body: {
            answers: [0, 5],
          },
        })
      ).status,
      400,
    );
    const graded = await h.request("/resources/" + rid + "/submit", {
      method: "POST",
      cookie: a,
      body: {
        answers: [0, 0],
      },
    });
    assert.equal(graded.data.score, 1);
    assert.equal(graded.data.total, 2);
    assert.equal(graded.data.questions[1].answer, 1);
    assert.equal(
      (
        await h.request("/resources/" + rid + "/submit", {
          method: "POST",
          cookie: a,
          body: {
            answers: [0, 1],
          },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await h.request("/dashboard", {
          cookie: a,
        })
      ).data.xp,
      10,
    );
  } finally {
    await h.close();
  }
});
test("notes are owned, settings are validated, and missing providers return actionable errors", async () => {
  const h = await harness({
    available: false,
  });
  try {
    const a = await h.login("notes@example.com"),
      b = await h.login("not-owner@example.com");
    const note = await h.request("/bookmarks", {
      method: "POST",
      cookie: a,
      body: {
        title: "Coordinates",
        kind: "remember",
        content: "The x coordinate is first.",
      },
    });
    await h.request("/bookmarks/" + note.data.id, {
      method: "DELETE",
      cookie: b,
    });
    assert.equal(
      (
        await h.request("/library", {
          cookie: a,
        })
      ).data.bookmarks.length,
      1,
    );
    assert.equal(
      (
        await h.request("/library", {
          cookie: b,
        })
      ).data.bookmarks.length,
      0,
    );
    assert.equal(
      (
        await h.request("/me", {
          method: "PATCH",
          cookie: a,
          body: {
            name: "Test",
            board: "CBSE",
            grade: 99,
            language: "English",
          },
        })
      ).status,
      400,
    );
    const noAI = await h.request("/lessons", {
      method: "POST",
      cookie: a,
      body: {
        topic: "Motion",
        tutor: "pooja",
        bookId: "science-maharashtra-9",
        chapterIndex: 0,
      },
    });
    assert.equal(noAI.status, 503);
    assert.match(noAI.data.error, /OPENAI_API_KEY/);
  } finally {
    await h.close();
  }
});
test("lesson generation failures do not persist partial turns and the lock is released", async () => {
  let calls = 0;
  const h = await harness({
    available: true,
    teach: async () => {
      if (++calls === 1)
        throw Object.assign(new Error("Provider unavailable"), {
          status: 502,
        });
      return {
        speech: "Try again succeeded",
        board,
      };
    },
  });
  try {
    const cookie = await h.login("retry@example.com");
    const r = await h.request("/lessons", {
      method: "POST",
      cookie,
      body: {
        topic: "Coordinates",
        tutor: "dev",
        bookId: "mathematics-2-maharashtra-9",
        chapterIndex: 6,
      },
    });
    const path = "/lessons/" + r.data.lesson.id;
    assert.equal(
      (
        await h.request(path + "/turn", {
          method: "POST",
          cookie,
          body: {
            message: "Teach me",
          },
        })
      ).status,
      502,
    );
    assert.equal(
      (
        await h.request(path, {
          cookie,
        })
      ).data.turns.length,
      0,
    );
    assert.equal(
      (
        await h.request(path + "/turn", {
          method: "POST",
          cookie,
          body: {
            message: "Teach me",
          },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await h.request(path, {
          cookie,
        })
      ).data.turns.length,
      2,
    );
  } finally {
    await h.close();
  }
});
test("SQLite account and notes survive closing and reopening the database", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yl-persistence-"));
  const path = join(dir, "db.sqlite");
  let db = await openDatabase(path);
  try {
    await db
      .prepare("INSERT INTO users(id,email,name) VALUES(?,?,?)")
      .run("u1", "persist@example.com", "Persist");
    await db
      .prepare(
        "INSERT INTO bookmarks(id,user_id,title,kind,content) VALUES(?,?,?,?,?)",
      )
      .run("n1", "u1", "Note", "remember", "Remember me");
    await db.close();
    db = await openDatabase(path);
    assert.equal(
      (await db.prepare("SELECT content FROM bookmarks WHERE id=?").get("n1"))
        .content,
      "Remember me",
    );
    assert.equal(
      (await db.prepare("SELECT name FROM users WHERE id=?").get("u1")).name,
      "Persist",
    );
  } finally {
    await db.close();
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  }
});
test("curriculum scope is enforced on lessons, profiles and resources; unscoped history is read-only", async () => {
  const h = await harness();
  try {
    const cookie = await h.login("scope@example.test");
    const catalog = (
      await h.request("/catalog", {
        cookie,
      })
    ).data;
    assert.equal(catalog.curriculum.grade, 9);
    assert.ok(
      catalog.books.every((b) => b.board === "Maharashtra State Board"),
    );
    assert.ok(!catalog.books.some((b) => b.id === "math-9"));
    for (const body of [
      {
        topic: "Motion",
        tutor: "pooja",
      },
      {
        topic: "Motion",
        tutor: "pooja",
        bookId: "science-maharashtra-9",
        chapterIndex: 999,
      },
      {
        topic: "Motion",
        tutor: "dev",
        bookId: "science-maharashtra-9",
        chapterIndex: 0,
      },
    ])
      assert.equal(
        (
          await h.request("/lessons", {
            cookie,
            method: "POST",
            body,
          })
        ).status,
        400,
      );
    assert.equal(
      (
        await h.request("/resources", {
          cookie,
          method: "POST",
          body: {
            kind: "notes",
            topic: "Motion",
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request("/resources", {
          cookie,
          method: "POST",
          body: {
            kind: "video-notes",
            topic: "Motion",
            source: "Outside video",
            bookId: "science-maharashtra-9",
            chapterIndex: 0,
          },
        })
      ).status,
      400,
    );
    const me = (
      await h.request("/me", {
        cookie,
      })
    ).data.user;
    assert.equal(me.board, "Maharashtra State Board");
    assert.equal(me.medium, "English");
    assert.equal(
      (
        await h.request("/me", {
          cookie,
          method: "PATCH",
          body: {
            name: "Scope",
            board: "CBSE",
            grade: 9,
            language: "English",
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request("/me", {
          cookie,
          method: "PATCH",
          body: {
            name: "Scope",
            board: "Maharashtra State Board",
            grade: 9,
            language: "Marathi",
          },
        })
      ).status,
      200,
    );
    await h.db
      .prepare(
        "INSERT INTO lessons(id,user_id,topic,subject,tutor,language) VALUES(?,?,?,?,?,?)",
      )
      .run("legacy", me.id, "Old topic", "Science", "pooja", "English");
    assert.equal(
      (
        await h.request("/lessons/legacy", {
          cookie,
        })
      ).data.lesson.legacy,
      true,
    );
    assert.equal(
      (
        await h.request("/lessons/legacy/turn", {
          cookie,
          method: "POST",
          body: {
            message: "Teach me",
          },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await h.request("/lessons/legacy/voice", {
          cookie,
          method: "POST",
          body: {},
        })
      ).status,
      409,
    );
  } finally {
    await h.close();
  }
});
test("voice speaks only a saved server answer and rejects client-invented teacher turns", async () => {
  let spoken;
  const h = await harness({
    available: true,
    voiceAvailable: true,
    teach: async () => ({
      speech: "Verified answer",
      board,
    }),
    speech: async (args) => {
      spoken = args.text;
      return {
        data: "test",
        mimeType: "audio/wav",
      };
    },
  });
  try {
    const cookie = await h.login("speech@example.test"),
      other = await h.login("speech-other@example.test");
    const lesson = (
      await h.request("/lessons", {
        cookie,
        method: "POST",
        body: {
          topic: "Geometry",
          tutor: "dev",
          bookId: "mathematics-2-maharashtra-9",
          chapterIndex: 6,
        },
      })
    ).data.lesson;
    const turn = (
      await h.request("/lessons/" + lesson.id + "/turn", {
        cookie,
        method: "POST",
        body: {
          message: "Teach me",
        },
      })
    ).data;
    const path = "/lessons/" + lesson.id;
    assert.equal(
      (
        await h.request(path + "/voice", {
          cookie,
          method: "POST",
          body: {},
        })
      ).data.provider,
      "grounded",
    );
    assert.equal(
      (
        await h.request(path + "/speech", {
          cookie,
          method: "POST",
          body: {
            turnId: turn.turnId,
            text: "Unverified text",
          },
        })
      ).status,
      200,
    );
    assert.equal(spoken, "Verified answer");
    assert.equal(
      (
        await h.request(path + "/speech", {
          cookie: other,
          method: "POST",
          body: {
            turnId: turn.turnId,
          },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request(path + "/speech", {
          cookie,
          method: "POST",
          body: {
            turnId: "invented",
          },
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await h.request(path + "/voice-turn", {
          cookie,
          method: "POST",
          body: {
            role: "assistant",
            content: "Invented",
          },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await h.request(path, {
          cookie,
        })
      ).data.turns.length,
      2,
    );
  } finally {
    await h.close();
  }
});
