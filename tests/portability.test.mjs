import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "./database-fixture.mjs";
import { createApp } from "../server/app.mjs";
import { createInvitation } from "../server/password-auth.mjs";
import { createChapterService } from "../server/chapter-service.mjs";
import { createFileStorage } from "../server/storage.mjs";
import { importSqlite } from "../scripts/import-sqlite.mjs";
import { openLegacyDatabase } from "../server/database/legacy.mjs";
import { withLease } from "../server/leases.mjs";

test("invite login is private, single use, durable, resets sessions and serializes concurrent preferences", async () => {
  const db = await openDatabase(":memory:");
  const appState = await createApp({
    db,
    ai: { available: false },
    auth: { mode: "invite-password", production: false },
    bookLibrary: {
      catalog: [{ id: "science", subject: "Science" }],
      close() {},
    },
  });
  const server = await new Promise((resolve) => {
    const s = appState.app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const url = "http://127.0.0.1:" + server.address().port + "/api";
  async function req(path, body, cookie, method = "POST") {
    const r = await fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return {
      status: r.status,
      data: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  try {
    const invitation = await createInvitation(db, {
      username: "pilot.student",
      name: "Student",
    });
    assert.equal(
      (await req("/auth/request", { email: "pilot@example.test" })).status,
      404,
    );
    const activations = await Promise.all([
      req("/auth/activate", {
        token: invitation.token,
        password: "A unique pilot password!",
      }),
      req("/auth/activate", {
        token: invitation.token,
        password: "A unique pilot password!",
      }),
    ]);
    assert.deepEqual(activations.map((r) => r.status).sort(), [200, 400]);
    const cookie = activations.find((r) => r.status === 200).cookie;
    assert.equal(
      activations.find((r) => r.status === 200).data.user.id,
      invitation.userId,
    );
    assert.equal(
      (
        await req("/auth/login", {
          username: invitation.username,
          password: "wrong password",
        })
      ).status,
      401,
    );
    const signed = await req("/auth/login", {
      username: invitation.username,
      password: "A unique pilot password!",
    });
    assert.equal(signed.status, 200);
    const initial = (await req("/experience", undefined, cookie, "GET")).data;
    const prefs = {
      revision: initial.revision,
      locale: "en",
      setup_status: "completed",
      setup_step: 2,
      preferred_book: "science",
      subjectLanguages: { Science: "English" },
    };
    const updates = await Promise.all([
      req("/experience", prefs, cookie, "PUT"),
      req("/experience", prefs, cookie, "PUT"),
    ]);
    assert.deepEqual(updates.map((r) => r.status).sort(), [200, 409]);
    await assert.rejects(
      () =>
        createInvitation(db, {
          username: "another.student",
          email: activations.find((r) => r.status === 200).data.user.email,
        }),
      /existing user ID/,
    );
    const reset = await createInvitation(db, {
      username: invitation.username,
      userId: invitation.userId,
    });
    assert.equal(
      (
        await req("/auth/activate", {
          token: reset.token,
          password: "A different pilot password!",
        })
      ).status,
      200,
    );
    assert.equal((await req("/me", undefined, cookie, "GET")).data.user, null);
    assert.equal(
      (
        await req("/auth/login", {
          username: invitation.username,
          password: "A unique pilot password!",
        })
      ).status,
      401,
    );
    const expired = await createInvitation(db, {
      username: invitation.username,
      userId: invitation.userId,
    });
    await db.prepare("UPDATE auth_invitations SET expires=0").run();
    assert.equal(
      (
        await req("/auth/activate", {
          token: expired.token,
          password: "A different pilot password!",
        })
      ).status,
      400,
    );
    const credentials = await db
      .prepare("SELECT password_hash FROM auth_credentials WHERE user_id=?")
      .get(invitation.userId);
    assert.match(credentials.password_hash, /^scrypt-v2\$/);
    assert.ok(!credentials.password_hash.includes("password!"));
  } finally {
    await appState.chapters.close();
    await new Promise((r) => server.close(r));
    await db.close();
  }
});

test("storage rejects traversal and symlinks, preserves stable keys and replaces objects atomically", () => {
  const root = mkdtempSync(join(tmpdir(), "antra-storage-"));
  try {
    const store = createFileStorage(root);
    const first = store.put(
      "media/chapter/file.json",
      JSON.stringify({ value: 1 }),
    );
    assert.equal(first.key, "media/chapter/file.json");
    assert.deepEqual(JSON.parse(store.read(first.key)), { value: 1 });
    store.put(first.key, JSON.stringify({ value: 2 }));
    assert.deepEqual(JSON.parse(store.read(first.key)), { value: 2 });
    for (const key of ["../escape", "/absolute", "books/../../escape", "a\\b"])
      assert.throws(() => store.read(key), /Invalid storage/);
    symlinkSync(tmpdir(), join(root, "link"));
    assert.throws(() => store.path("link/file"), /symlinks/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("separate workers recover expired leases and claim each chapter job only once", async () => {
  const db = await openDatabase(":memory:"),
    root = mkdtempSync(join(tmpdir(), "antra-jobs-"));
  const inventory = { passages: [{ page: 1 }] };
  let calls = 0;
  const ai = {
    chapterOutline: async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 30));
      return {
        title: "A chapter",
        introduction: "A complete introduction to this chapter.",
        topics: [
          {
            title: "Topic one",
            objectives: ["Understand the concept"],
            pages: [1],
            contentType: "concept",
          },
        ],
      };
    },
  };
  await db
    .prepare(
      "INSERT INTO chapter_packages(id,book_id,chapter_index,source_revision,language,tutor,title,status) VALUES('package','book',0,'revision','English','pooja','Chapter','queued')",
    )
    .run();
  await db
    .prepare(
      "INSERT INTO chapter_jobs(id,package_id,kind,status,owner_id,lease_until) VALUES('recover','package','outline','running','dead-worker',0)",
    )
    .run();
  const options = {
    db,
    ai,
    bookLibrary: { inventory: () => inventory },
    tutors: [],
    mediaDir: root,
    runJobs: false,
  };
  const idle = await createChapterService(options);
  assert.equal(
    (
      await db
        .prepare("SELECT status FROM chapter_jobs WHERE id='recover'")
        .get()
    ).status,
    "running",
  );
  const a = await createChapterService({ ...options, runJobs: true }),
    b = await createChapterService({ ...options, runJobs: true });
  try {
    await Promise.all([a.drain(), b.drain()]);
    assert.equal(calls, 1);
    assert.equal(
      (
        await db
          .prepare("SELECT status FROM chapter_jobs WHERE id='recover'")
          .get()
      ).status,
      "ready",
    );
    let release;
    const gate = new Promise((r) => (release = r));
    const first = withLease(db, "same-operation", () => gate);
    await new Promise((r) => setTimeout(r, 30));
    await assert.rejects(
      () => withLease(db, "same-operation", async () => {}),
      (e) => e.status === 409,
    );
    release();
    await first;
  } finally {
    await Promise.all([idle.close(), a.close(), b.close()]);
    await db.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test(
  "SQLite import preserves IDs and content, rejects nonempty targets and invalidates old authentication",
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const dir = mkdtempSync(join(tmpdir(), "antra-import-")),
      path = join(dir, "legacy.sqlite");
    const raw = openLegacyDatabase(path);
    raw
      .prepare(
        "INSERT INTO users(id,email,name) VALUES('old-student','old@example.test','Student')",
      )
      .run();
    raw
      .prepare(
        "INSERT INTO bookmarks(id,user_id,title,kind,content) VALUES('old-note','old-student','Remember','remember','My durable note')",
      )
      .run();
    raw
      .prepare(
        "INSERT INTO auth_sessions(token_hash,user_id,expires) VALUES('old-session','old-student',9999999999999)",
      )
      .run();
    raw.close();
    const db = await openDatabase(":memory:");
    try {
      const counts = await importSqlite(db, path);
      assert.equal(counts.users, 1);
      assert.equal(
        (
          await db
            .prepare("SELECT content FROM bookmarks WHERE id='old-note'")
            .get()
        ).content,
        "My durable note",
      );
      assert.equal(
        (await db.prepare("SELECT COUNT(*) AS n FROM auth_sessions").get()).n,
        0,
      );
      await assert.rejects(() => importSqlite(db, path), /empty target/);
    } finally {
      await db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
