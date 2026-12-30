import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server/app.mjs";
import { openDatabase } from "./database-fixture.mjs";
import { validateOutline, validateTopic } from "../server/chapter-schema.mjs";
import { assertOriginalNarration } from "../server/original-narration.mjs";
import { chapterDraft, emptyVisual } from "./chapter-fixtures.mjs";
import { captionCues } from "../server/chapter-video.mjs";
import { validateNumericSteps } from "../shared/numeric-steps.mjs";
test("chapter coverage rejects omitted pages, shallow teaching, missing objectives and unsafe geometry", () => {
  const inventory = {
      passages: [
        {
          page: 1,
        },
        {
          page: 2,
        },
      ],
    },
    topic = {
      title: "A complete topic",
      pages: [1, 2],
      objectives: ["Explain the principle"],
    };
  assert.throws(
    () =>
      validateOutline(
        {
          title: "Chapter",
          introduction: "A complete chapter introduction.",
          topics: [
            {
              ...topic,
              pages: [1],
              contentType: "concept",
            },
          ],
        },
        inventory,
      ),
    /omitted/,
  );
  const draft = chapterDraft(topic);
  assert.equal(validateTopic(draft, topic).scenes.length, 6);
  assert.throws(() =>
    validateTopic(
      {
        ...draft,
        scenes: draft.scenes.slice(0, 2),
      },
      topic,
    ),
  );
  assert.throws(
    () =>
      validateTopic(
        {
          ...draft,
          coveredObjectives: ["Different objective"],
        },
        topic,
      ),
    /objective/,
  );
  const bad = structuredClone(draft);
  bad.scenes[0].visualSpec = {
    ...emptyVisual,
    kind: "geometry",
    items: ["triangle"],
    points: [
      {
        x: 0,
        y: 0,
        label: "A",
      },
      {
        x: 1,
        y: 1,
        label: "B",
      },
      {
        x: 2,
        y: 2,
        label: "C",
      },
    ],
  };
  assert.throws(() => validateTopic(bad, topic), /collinear/);
  const missingAsset = structuredClone(draft);
  missingAsset.scenes[0].visualSpec = {
    ...emptyVisual,
    kind: "portrait",
    assetId: "invented-poet",
  };
  assert.equal(
    validateTopic(missingAsset, topic).scenes[0].visualSpec.kind,
    "none",
  );
  assert.throws(
    () =>
      assertOriginalNarration(
        {
          scenes: [
            {
              narration: "one two three four five six seven eight nine",
              bullets: [],
            },
          ],
        },
        {
          subject: "Hindi",
          text: "poem one two three four five six seven eight nine ten",
        },
      ),
    /paraphrase/,
  );
  assert.match(captionCues("If x < 3, compare y > 1.", 0, 4), /x &lt; 3/);
  validateNumericSteps([
    {
      bullets: ["(2 + 3) × 4 = 20", "-2^2 = -4", "2^3^2 = 512"],
    },
  ]);
  assert.throws(
    () =>
      validateNumericSteps([
        {
          bullets: ["2 × (3 + 4) = 20"],
        },
      ]),
    /incorrect equality/,
  );
  assert.throws(
    () =>
      validateNumericSteps([
        {
          bullets: ["1 / 0 = 0"],
        },
      ]),
    /Division by zero/,
  );
});
test("shared chapter topics, durable audio, private doubts, recording progress and publication boundaries", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chapter-api-")),
    db = await openDatabase(":memory:"),
    codes = new Map();
  let outlines = 0,
    topics = 0,
    speeches = 0;
  const ai = {
    available: true,
    voiceAvailable: true,
    chapterOutline: async ({ inventory }) => {
      outlines++;
      return {
        title: inventory.title,
        introduction: "We will understand every part of this chapter.",
        topics: [0, 1].map((i) => ({
          title: `Subtopic ${i + 1}`,
          objectives: [`Explain objective ${i + 1}`],
          pages: [11],
          contentType: "concept",
        })),
      };
    },
    chapterTopic: async ({ topic }) => {
      topics++;
      return chapterDraft(topic);
    },
    speech: async () => {
      speeches++;
      return {
        data: Buffer.from("saved narrator").toString("base64"),
        mimeType: "audio/wav",
      };
    },
    teach: async ({ source }) => ({
      speech: "Here is the answer to your contextual doubt.",
      board: {
        title: "Your answer",
        summary: "Here is the explanation.",
        supported: true,
        citations: [
          {
            page: 11,
          },
        ],
        source: {
          ...source,
          text: undefined,
        },
        sequence: {
          version: 1,
          scenes: [
            {
              id: "doubt-1",
              title: "Clarification",
              template: "notes",
              narration: "Here is the answer to your contextual doubt.",
              bullets: ["Clarification"],
              interaction: null,
              objectIds: [],
            },
          ],
        },
      },
    }),
  };
  const { app, chapters } = await createApp({
    db,
    ai,
    auth: {
      production: false,
      secret: "chapter-test",
      deliver: async (e, c) => codes.set(e, c),
    },
    chapterOptions: {
      mediaDir: dir,
      renderTopic: async ({ package: p, topic: t, root: renderRoot }) => {
        const video = `${p.id}-${t.position}.mp4`,
          captions = `${p.id}-${t.position}.vtt`;
        writeFileSync(join(renderRoot, video), "fake-test-media");
        writeFileSync(join(renderRoot, captions), "WEBVTT\n");
        return {
          video,
          captions,
          duration: 30,
          scenes: JSON.parse(t.board).sequence.scenes.map((s, i) => ({
            id: s.id,
            start: i * 5,
            end: (i + 1) * 5,
          })),
        };
      },
    },
  });
  const server = await new Promise((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    }),
    base = `http://127.0.0.1:${server.address().port}/api`;
  async function req(path, cookie, body, method = body ? "POST" : "GET") {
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
    await req("/auth/request", null, {
      email,
    });
    return (
      await req("/auth/verify", null, {
        email,
        code: codes.get(email),
      })
    ).cookie;
  }
  async function lesson(cookie) {
    const r = await req("/lessons", cookie, {
      topic: "सर्वात्मका शिवसुंदरा",
      tutor: "meera",
      language: "English",
      bookId: "marathi-maharashtra-9",
      chapterIndex: 0,
    });
    assert.equal(r.status, 201);
    return r.data.lesson;
  }
  try {
    const a = await login("chapter-a@example.test"),
      b = await login("chapter-b@example.test"),
      la = await lesson(a),
      lb = await lesson(b);
    await req(`/lessons/${la.id}/chapter`, a, {});
    await chapters.drain();
    await req(`/lessons/${lb.id}/chapter`, b, {});
    await chapters.drain();
    assert.equal(outlines, 1);
    const st = (await req(`/lessons/${la.id}/chapter`, a)).data.chapter,
      [t1, t2] = st.topics;
    await req(`/lessons/${la.id}/chapter/topics/${t1.id}`, a, {});
    await chapters.drain();
    const first = (
      await req(`/lessons/${la.id}/chapter/topics/${t1.id}`, a, {})
    ).data.turn;
    const second = (
      await req(`/lessons/${lb.id}/chapter/topics/${t1.id}`, b, {})
    ).data.turn;
    assert.equal(topics, 1);
    assert.notEqual(first.id, second.id);
    assert.equal(first.board.sequence.scenes[5].interaction, null);
    const scene = first.board.sequence.scenes[0];
    const savedPosition = await req(
      `/lessons/${la.id}/progress`,
      a,
      {
        turnId: first.id,
        sceneId: first.board.sequence.scenes[1].id,
        elapsed: 4,
        revision: 0,
      },
      "PUT",
    );
    assert.equal(savedPosition.status, 200);
    await req(`/lessons/${la.id}/scene-speech`, a, {
      turnId: first.id,
      sceneId: scene.id,
    });
    await req(`/lessons/${lb.id}/scene-speech`, b, {
      turnId: second.id,
      sceneId: scene.id,
    });
    assert.equal(speeches, 1);
    const prefetched = await req(`/lessons/${la.id}/chapter/prefetch`, a, {});
    assert.equal(prefetched.data.chapter.currentTopicId, t1.id);
    await chapters.drain();
    assert.equal((await chapters.topicFor(st.id, t2.id)).status, "ready");
    const origin = {
      turnId: first.id,
      sceneId: scene.id,
      elapsed: 3,
      parameters: {
        angle: 40,
      },
    };
    assert.equal(
      (await req(`/lessons/${la.id}/chapter/doubt`, a, origin)).status,
      200,
    );
    assert.equal((await req(`/lessons/${la.id}/chapter`, b)).status, 404);
    assert.equal(
      (await req(`/lessons/${la.id}/chapter/topics/${t2.id}`, a, {})).status,
      409,
    );
    await req(`/lessons/${la.id}/turn`, a, {
      message: "Why this step?",
      sceneContext: {
        turnId: first.id,
        sceneId: scene.id,
      },
    });
    const restored = (await req(`/lessons/${la.id}/chapter`, a)).data.chapter;
    assert.equal(restored.doubt.origin.elapsed, 3);
    assert.equal(restored.doubt.turn.board.title, "Your answer");
    assert.equal(restored.currentTopicId, t1.id);
    assert.equal(
      (await req(`/lessons/${lb.id}/chapter`, b)).data.chapter.doubt,
      null,
    );
    const returned = await req(
      `/lessons/${la.id}/chapter/doubt`,
      a,
      null,
      "DELETE",
    );
    assert.equal(returned.data.origin.sceneId, scene.id);
    assert.equal((await req(`/recordings/${st.id}`, a)).status, 404);
    await assert.rejects(
      async () => await chapters.publish(st.id, "Test reviewer"),
      /every subtopic/,
    );
    await req(`/lessons/${la.id}/chapter/topics/${t2.id}`, a, {});
    await chapters.drain();
    const revisited = await req(
      `/lessons/${la.id}/chapter/topics/${t1.id}`,
      a,
      {},
    );
    assert.equal(
      revisited.data.progress.scene_id,
      first.board.sequence.scenes[1].id,
    );
    assert.equal(revisited.data.progress.elapsed, 4);
    for (const t of st.topics) {
      await chapters.enqueue(st.id, t.id, "media");
      await chapters.drain();
    }
    await chapters.publish(st.id, "Test reviewer");
    assert.equal((await req("/recordings", a)).data.recordings.length, 1);
    let r = await req(
      `/recordings/${st.id}/progress`,
      a,
      {
        topicId: t1.id,
        seconds: 10,
        range: [8, 10],
        revision: 0,
      },
      "PUT",
    );
    assert.equal(r.status, 200);
    r = await req(
      `/recordings/${st.id}/progress`,
      a,
      {
        topicId: t1.id,
        seconds: 25,
        range: [23, 25],
        revision: 1,
      },
      "PUT",
    );
    assert.equal(r.data.intervals.length, 2); // seeking does not mark 10–23 watched
    assert.equal(
      (
        await req(
          `/recordings/${st.id}/progress`,
          a,
          {
            topicId: t1.id,
            seconds: 0,
            revision: 0,
          },
          "PUT",
        )
      ).status,
      409,
    );
    assert.equal((await req(`/recordings/${st.id}`, b)).data.progress, null);
    assert.equal(
      (
        await req(`/recordings/${st.id}/doubt`, a, {
          topicId: t1.id,
          seconds: 5,
        })
      ).status,
      201,
    );
    const media = await fetch(
      base + `/recordings/${st.id}/topics/${t1.id}/video`,
      {
        headers: {
          Cookie: a,
          Range: "bytes=0-3",
        },
      },
    );
    assert.equal(media.status, 206);
    const unauthorized = await fetch(
      base + `/recordings/${st.id}/topics/${t1.id}/video`,
    );
    assert.equal(unauthorized.status, 401);
  } finally {
    await chapters.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await db.close();
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  }
});
test("changing explanation language uses a separate prepared package and resumes by source pages", async () => {
  const dir = mkdtempSync(join(tmpdir(), "chapter-language-"));
  const db = await openDatabase(":memory:"),
    codes = new Map(),
    requests = [],
    speeches = [];
  const { app, chapters } = await createApp({
    db,
    auth: {
      production: false,
      secret: "language-test",
      deliver: async (email, code) => codes.set(email, code),
    },
    chapterOptions: {
      mediaDir: dir,
    },
    ai: {
      available: true,
      voiceAvailable: true,
      chapterOutline: async ({ inventory, language }) => {
        const size = language === "Hindi" ? 2 : 4;
        return {
          title: inventory.title,
          introduction: "Understand the chapter in ordered subtopics.",
          topics: Array.from(
            {
              length: Math.ceil(inventory.passages.length / size),
            },
            (_, i) => ({
              title: `${language} subtopic ${i + 1}`,
              objectives: [`Explain objective ${i + 1}`],
              pages: inventory.passages
                .slice(i * size, (i + 1) * size)
                .map((p) => p.page),
              contentType: "concept",
            }),
          ),
        };
      },
      chapterTopic: async ({ topic, language }) => {
        requests.push(language);
        const draft = chapterDraft(topic);
        if (language === "Hindi")
          for (const scene of draft.scenes)
            scene.narration =
              "अब हम इस विचार को एक उदाहरण से समझेंगे। हर चरण का कारण समझते हुए आगे बढ़ेंगे और पहले सीखी हुई बातों से इसका संबंध देखेंगे।";
        return draft;
      },
      speech: async ({ language, text }) => {
        speeches.push({
          language,
          text,
        });
        return {
          data: Buffer.from(language).toString("base64"),
          mimeType: "audio/wav",
        };
      },
    },
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let cookie;
  async function req(path, body) {
    const r = await fetch(base + path, {
      method: body ? "POST" : "GET",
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
    const data = await r.json();
    assert.ok(r.ok, JSON.stringify(data));
    return {
      data,
      cookie: r.headers.get("set-cookie")?.split(";")[0],
    };
  }
  try {
    const email = "chapter-language@example.test";
    await req("/auth/request", {
      email,
    });
    cookie = (
      await req("/auth/verify", {
        email,
        code: codes.get(email),
      })
    ).cookie;
    const { lesson } = (
      await req("/lessons", {
        topic: "Co-ordinate Geometry",
        tutor: "dev",
        bookId: "mathematics-2-maharashtra-9",
        chapterIndex: 6,
      })
    ).data;
    await req(`/lessons/${lesson.id}/chapter`, {});
    await chapters.drain();
    const old = (await req(`/lessons/${lesson.id}/chapter`)).data.chapter;
    const oldTopic = old.topics[1];
    await req(`/lessons/${lesson.id}/chapter/topics/${oldTopic.id}`, {});
    await chapters.drain();
    const { turn } = (
      await req(`/lessons/${lesson.id}/chapter/topics/${oldTopic.id}`, {})
    ).data;
    const { lesson: next } = (
      await req(`/lessons/${lesson.id}/language`, {
        language: "Hindi",
        sceneContext: {
          turnId: turn.id,
          sceneId: turn.board.sequence.scenes[0].id,
        },
      })
    ).data;
    assert.notEqual(next.id, lesson.id);
    assert.equal(next.source_revision, lesson.source_revision);
    assert.equal(
      (await req(`/lessons/${next.id}`)).data.previousLessonId,
      lesson.id,
    );
    const dashboard = (await req("/dashboard")).data;
    assert.equal(
      dashboard.lessons.find((l) => l.id === next.id).root_id,
      lesson.id,
    );
    await chapters.drain();
    const translated = (await req(`/lessons/${next.id}/chapter`)).data.chapter;
    assert.notEqual(translated.id, old.id);
    assert.equal(translated.language, "Hindi");
    assert.equal(translated.continuing, true);
    assert.equal(translated.suggestedTopicId, translated.topics[2].id);
    assert.equal(translated.currentTopicId, null);
    await req(
      `/lessons/${next.id}/chapter/topics/${translated.suggestedTopicId}`,
      {},
    );
    await chapters.drain();
    const result = (
      await req(
        `/lessons/${next.id}/chapter/topics/${translated.suggestedTopicId}`,
        {},
      )
    ).data;
    assert.equal(result.chapter.continuing, false);
    assert.match(result.turn.board.sequence.scenes[0].narration, /अब हम/);
    assert.deepEqual(requests, ["English", "Hindi"]);
    for (const [id, saved] of [
      [lesson.id, turn],
      [next.id, result.turn],
    ])
      await req(`/lessons/${id}/scene-speech`, {
        turnId: saved.id,
        sceneId: saved.board.sequence.scenes[0].id,
      });
    assert.deepEqual(
      speeches.map((s) => s.language),
      ["English", "Hindi"],
    );
    assert.match(speeches[1].text, /अब हम/);
    const original = (await req(`/lessons/${lesson.id}/chapter`)).data.chapter;
    assert.equal(original.language, "English");
    assert.equal(original.currentTopicId, oldTopic.id);
    assert.equal(
      (await req(`/lessons/${lesson.id}`)).data.turns[0].id,
      turn.id,
    );
    assert.equal(
      (await db.prepare("SELECT language FROM users WHERE email=?").get(email))
        .language,
      "English",
    );
  } finally {
    await chapters.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
    rmSync(dir, {
      recursive: true,
      force: true,
    });
  }
});
