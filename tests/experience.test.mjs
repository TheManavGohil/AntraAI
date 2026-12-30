import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { openDatabase } from "./database-fixture.mjs";
import {
  installExperienceTables,
  experienceFor,
} from "../server/experience.mjs";
import { DatabaseSync } from "node:sqlite";
test("pre-rebrand accounts keep their profile and skip setup while receiving a versioned introduction", async () => {
  const db = new DatabaseSync(":memory:");
  await db.exec(
    "CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('existing');",
  );
  installExperienceTables(db);
  const old = await experienceFor(db, "existing");
  assert.equal(old.setup_status, "completed");
  assert.equal(old.legacy, 1);
  assert.equal(old.tours.upgrade.status, "not_started");
  await db.prepare("INSERT INTO users VALUES('new')").run();
  installExperienceTables(db);
  assert.equal((await experienceFor(db, "new")).setup_status, "not_started");
  await db.close();
});
test("onboarding, subject preferences and tours are validated, durable, private and protected from stale tabs", async () => {
  const db = await openDatabase(":memory:"),
    codes = new Map();
  const { app, chapters } = await createApp({
    db,
    ai: {
      available: true,
    },
    auth: {
      production: false,
      secret: "experience-test",
      deliver: async (email, code) => codes.set(email, code),
    },
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function req(path, cookie, body, method = body ? "PUT" : "GET") {
    const r = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie
          ? {
              Cookie: cookie,
            }
          : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  async function login(email) {
    await req(
      "/auth/request",
      null,
      {
        email,
      },
      "POST",
    );
    return (
      await req(
        "/auth/verify",
        null,
        {
          email,
          code: codes.get(email),
        },
        "POST",
      )
    ).cookie;
  }
  try {
    const a = await login("experience-a@example.test"),
      b = await login("experience-b@example.test");
    assert.equal((await req("/experience")).status, 401);
    const initial = (await req("/experience", a)).data;
    assert.equal(initial.setup_status, "not_started");
    assert.equal(initial.legacy, 0);
    const choices = {
      ...initial,
      locale: "mr",
      setup_status: "in_progress",
      setup_step: 1,
      preferred_book: "science-maharashtra-9",
      subjectLanguages: {
        Science: "Hindi",
      },
      name: "Maya",
      grade: 9,
    };
    assert.equal(
      (
        await req("/experience", a, {
          ...choices,
          grade: 10,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await req("/experience", a, {
          ...choices,
          subjectLanguages: {
            "Unknown subject": "Hindi",
          },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await req("/experience", a, {
          ...choices,
          preferred_book: "unknown",
        })
      ).status,
      400,
    );
    const saved = await req("/experience", a, choices);
    assert.equal(saved.status, 200);
    assert.equal(saved.data.user.name, "Maya");
    assert.equal(saved.data.experience.revision, 1);
    assert.equal((await req("/experience", a, choices)).status, 409);
    const finished = await req("/experience", a, {
      ...choices,
      revision: 1,
      setup_status: "completed",
      setup_step: 2,
    });
    assert.equal(finished.data.experience.locale, "mr");
    assert.equal(
      (
        await req("/experience", a, {
          ...choices,
          revision: 2,
        })
      ).status,
      409,
    );
    assert.equal((await req("/experience", b)).data.locale, "en");
    const lesson = (
      await req(
        "/lessons",
        a,
        {
          topic: "Laws of Motion",
          bookId: "science-maharashtra-9",
          chapterIndex: 0,
          tutor: "pooja",
        },
        "POST",
      )
    ).data.lesson;
    assert.equal(lesson.language, "Hindi");
    const explicit = (
      await req(
        "/lessons",
        a,
        {
          topic: "Laws of Motion",
          bookId: "science-maharashtra-9",
          chapterIndex: 0,
          tutor: "pooja",
          language: "English",
        },
        "POST",
      )
    ).data.lesson;
    assert.equal(explicit.language, "English");
    assert.equal(
      (
        await req("/experience/tours/unknown", a, {
          revision: 0,
          status: "skipped",
          step: 0,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await req("/experience/tours/home", a, {
          revision: 0,
          status: "in_progress",
          step: 4,
        })
      ).status,
      400,
    );
    const skipped = await req("/experience/tours/home", a, {
      revision: 0,
      status: "skipped",
      step: 1,
    });
    assert.equal(skipped.data.tours.home.status, "skipped");
    assert.equal(
      (
        await req("/experience/tours/home", a, {
          revision: 0,
          status: "in_progress",
          step: 0,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await req("/experience/tours/home", a, {
          revision: 1,
          status: "in_progress",
          step: 0,
        })
      ).data.tours.home.status,
      "skipped",
    );
    const restart = await req("/experience/tours/home", a, {
      revision: 1,
      status: "in_progress",
      step: 0,
      restart: true,
    });
    assert.equal(restart.data.tours.home.status, "in_progress");
    const complete = await req("/experience/tours/home", a, {
      revision: 2,
      status: "completed",
      step: 3,
    });
    assert.equal(complete.data.tours.home.status, "completed");
    assert.equal(
      (await req("/experience", b)).data.tours.home.status,
      "not_started",
    );
    const after = (await req("/experience", a)).data;
    assert.equal(after.setup_status, "completed");
    assert.equal(after.tours.home.status, "completed");
  } finally {
    await chapters.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
});
