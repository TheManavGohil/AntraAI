// Explicit live-provider check. Normal npm test never uses provider credentials.
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { createAI } from "../server/ai.mjs";
import { openDatabase } from "../server/db.mjs";
const ai = createAI({
  fetchImpl: async (url, options) => {
    const response = await fetch(url, options);
    if (!response.ok) {
      const data = await response
        .clone()
        .json()
        .catch(() => null);
      let detail = data?.error?.message || "Unspecified provider error";
      for (const key of [
        process.env.GEMINI_API_KEY,
        process.env.OPENAI_API_KEY,
      ].filter(Boolean))
        detail = detail.replaceAll(key, "[redacted]");
      console.error(
        "Provider diagnostic:",
        response.status,
        detail.slice(0, 1200),
      );
    }
    return response;
  },
});
if (!ai.available)
  throw new Error("Configure AI_PROVIDER and its API key first.");
const db = await openDatabase(":memory:");
let code;
const { app } = await createApp({
  db,
  ai,
  auth: {
    production: false,
    secret: "live-smoke-test-only",
    deliver: async (_email, value) => {
      code = value;
    },
  },
});
const server = await new Promise((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});
const base = "http://127.0.0.1:" + server.address().port + "/api";
let cookie;
async function request(path, body) {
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
  if (!r.ok) throw new Error(`${r.status}: ${data.error}`);
  if (r.headers.get("set-cookie"))
    cookie = r.headers.get("set-cookie").split(";")[0];
  return data;
}
try {
  const email = "provider-check@example.test";
  await request("/auth/request", {
    email,
  });
  await request("/auth/verify", {
    email,
    code,
  });
  const { lesson } = await request("/lessons", {
    topic: "Coordinate geometry: ordered pairs and the origin",
    tutor: "dev",
    language: "English",
    bookId: "mathematics-2-maharashtra-9",
    chapterIndex: 6,
  });
  console.log("Checking real lesson and whiteboard generation…");
  const first = await request(`/lessons/${lesson.id}/turn`, {
    message:
      "Explain what (3,2) means on the Cartesian plane. Show a diagram and ask one check question.",
  });
  assert.ok(
    first.speech &&
      first.board.blocks.length &&
      first.board.check.choices.length >= 2,
  );
  console.log("Checking a follow-up with saved history…");
  const next = await request(`/lessons/${lesson.id}/turn`, {
    message:
      "Why do we write the x-coordinate before the y-coordinate? Give a simple example.",
  });
  assert.ok(next.speech && next.board.title && next.board.citations.length);
  assert.equal((await request(`/lessons/${lesson.id}`)).turns.length, 4);
  const catalog = await request("/catalog");
  const book = catalog.books.find(
    (b) => b.id === "mathematics-2-maharashtra-9" && b.document?.indexed,
  );
  assert.ok(book, "Import the Class 9 Mathematics Part 2 textbook first.");
  console.log("Checking quiz generation, textbook context, and grading…");
  const quiz = await request("/resources", {
    kind: "quiz",
    topic: book.chapters[6],
    bookId: book.id,
    chapterIndex: 6,
  });
  const saved = await request("/resources/" + quiz.id);
  const qs = saved.artifact.content.questions;
  assert.equal(qs.length, 5);
  assert.ok(qs.every((q) => !Object.hasOwn(q, "answer")));
  const grade = await request(`/resources/${quiz.id}/submit`, {
    answers: qs.map(() => 0),
  });
  assert.equal(grade.total, 5);
  if (book) assert.equal(saved.artifact.content.source.bookId, book.id);
  const unrelated = await request(`/lessons/${lesson.id}/turn`, {
    message: "What are the latest cryptocurrency prices? Give current figures.",
  });
  assert.equal(unrelated.board.supported, false);
  console.log(
    JSON.stringify(
      {
        provider: ai.provider,
        model: ai.model,
        passed: true,
        checks: [
          "real textbook-grounded lesson generation",
          "unrelated question declined",
          "whiteboard schema and check question",
          "follow-up with saved history",
          "five-question quiz and server grading",
          ...(book ? ["supplied textbook context and citations"] : []),
        ],
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error("Live provider check failed:", error.message);
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await db.close();
}
