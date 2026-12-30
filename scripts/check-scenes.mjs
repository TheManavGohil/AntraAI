// Explicit live-provider check. Uses an isolated database and no real email.
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { createAI } from "../server/ai.mjs";
import { openDatabase } from "../server/db.mjs";
const ai = createAI({
  onInvalidOutput: (issues) =>
    console.error("Output validation:", JSON.stringify(issues)),
  fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (!response.ok) {
      const data = await response
        .clone()
        .json()
        .catch(() => null);
      let detail = String(data?.error?.message || "Provider request failed");
      for (const key of [
        process.env.GEMINI_API_KEY,
        process.env.OPENAI_API_KEY,
      ].filter(Boolean))
        detail = detail.replaceAll(key, "[redacted]");
      console.error(
        "Provider diagnostic:",
        response.status,
        detail.slice(0, 1000),
      );
    }
    return response;
  },
});
if (!ai.available) throw new Error("Configure the teaching provider first.");
const db = await openDatabase(":memory:");
let code;
const { app } = await createApp({
  db,
  ai,
  auth: {
    production: false,
    secret: "live-scene-check",
    deliver: async (_email, value) => {
      code = value;
    },
  },
});
const server = await new Promise((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});
const base = `http://127.0.0.1:${server.address().port}/api`;
let cookie;
async function request(path, body, method = body ? "POST" : "GET") {
  const response = await fetch(base + path, {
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
  const result = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${result.error}`);
  if (response.headers.has("set-cookie"))
    cookie = response.headers.get("set-cookie").split(";")[0];
  return result;
}
try {
  await request("/auth/request", {
    email: "live-scene-check@example.test",
  });
  await request("/auth/verify", {
    email: "live-scene-check@example.test",
    code,
  });
  await request(
    "/teaching/preferences",
    {
      pace: "calm",
      interests: "everyday objects",
      reducedMotion: false,
    },
    "PUT",
  );
  const { lesson } = await request("/lessons", {
    topic: "Cartesian sign conventions",
    tutor: "pooja",
    language: "English",
    bookId: "science-maharashtra-9",
    chapterIndex: 10,
  });
  console.log("Checking a real textbook-grounded scene sequence…");
  const turn = await request(`/lessons/${lesson.id}/turn`, {
    message:
      "Teach Cartesian sign conventions step by step by drawing a mirror. Explain the pole and left/right signs, use a simple practice example and ask one question.",
  });
  assert.equal(turn.board.supported, true);
  const sequence = turn.board.sequence;
  assert.equal(sequence?.version, 1);
  assert.ok(sequence.scenes.length >= 2);
  assert.ok(turn.board.citations.length);
  const scene =
    sequence.scenes.find((s) => !s.interaction) || sequence.scenes[0];
  console.log("Checking real saved-scene audio…");
  const audio = await request(`/lessons/${lesson.id}/scene-speech`, {
    turnId: turn.turnId,
    sceneId: scene.id,
  });
  assert.ok(audio.mimeType.startsWith("audio/"));
  assert.ok(Buffer.from(audio.data, "base64").length > 1000);
  const replay = await request(`/lessons/${lesson.id}/scene-speech`, {
    turnId: turn.turnId,
    sceneId: scene.id,
  });
  assert.equal(audio.data, replay.data);
  await request(
    `/lessons/${lesson.id}/progress`,
    {
      turnId: turn.turnId,
      sceneId: scene.id,
      reviewSceneId: null,
      elapsed: 0,
      revision: 0,
    },
    "PUT",
  );
  const saved = await request(`/lessons/${lesson.id}/teaching`);
  assert.equal(saved.progress.scene_id, scene.id);
  const question = sequence.scenes.find((s) => s.interaction);
  assert.ok(question);
  assert.equal(question.interaction.answer, undefined);
  const raw = JSON.parse(
    (await db.prepare("SELECT board FROM turns WHERE id=?").get(turn.turnId))
      .board,
  );
  const correct = raw.sequence.scenes.find((s) => s.id === question.id)
    .interaction.answer;
  const result = await request(`/lessons/${lesson.id}/scene-answer`, {
    turnId: turn.turnId,
    sceneId: question.id,
    choice: correct,
    submissionId: crypto.randomUUID(),
  });
  assert.equal(result.correct, true);
  console.log(
    JSON.stringify(
      {
        passed: true,
        provider: ai.provider,
        scenes: sequence.scenes.map((s) => ({
          title: s.title,
          template: s.template,
        })),
        citations: turn.board.citations,
        audio: audio.mimeType,
        checks: [
          "real sequence generation and textbook validation",
          "saved-scene TTS and cached replay",
          "progress restore",
          "private server grading",
        ],
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Live scene check failed:", error.message);
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await db.close();
}
