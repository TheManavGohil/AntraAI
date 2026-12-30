import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server/app.mjs";
import { openDatabase } from "./database-fixture.mjs";
import { compileSequence, publicBoard } from "../server/teaching-sequence.mjs";
import {
  sequenceFor,
  paginateText,
  reflectionGeometry,
} from "../shared/teaching.mjs";
import { randomUUID } from "node:crypto";
function answer() {
  return compileSequence({
    speech: "The pole is the origin.",
    scenes: [
      {
        title: "Mirror signs",
        narration:
          "Measure from the pole. The left side has negative distance.",
        template: "mirror-signs",
        focus: "signs",
        bullets: ["Pole = origin", "Left: negative"],
        interaction: {
          question: "Which sign applies to an object on the left?",
          choices: ["Negative", "Positive"],
          answer: 0,
          hint: "Start at the pole and check the direction.",
          explanation:
            "Distances to the left are negative under this convention.",
        },
      },
    ],
    board: {
      title: "Cartesian sign conventions",
      summary: "Measure from the pole",
      blocks: [
        {
          kind: "text",
          text: "Pole = origin",
        },
      ],
      diagram: {
        kind: "none",
        labels: [],
        points: [],
      },
      check: {
        question: "Left?",
        choices: ["Negative", "Positive"],
        answer: 0,
        explanation: "Left is negative",
      },
      nextTopics: [],
      citations: [
        {
          page: 135,
        },
      ],
      supported: true,
    },
  });
}
test("sequence compilation separates an explanation from its question, hides grading and preserves old lessons", () => {
  const result = answer();
  assert.equal(result.board.sequence.scenes.length, 2);
  assert.equal(result.board.sequence.scenes[0].interaction, null);
  assert.equal(
    publicBoard(result.board).sequence.scenes[1].interaction.answer,
    undefined,
  );
  assert.equal(publicBoard(result.board).check.answer, undefined);
  assert.equal(result.board.sequence.scenes[1].interaction.answer, 0);
  assert.equal(
    result.speech,
    result.board.sequence.scenes.map((s) => s.narration).join(" "),
  );
  const legacy = {
    ...result.board,
  };
  delete legacy.sequence;
  const adapted = sequenceFor(legacy, result.speech);
  assert.equal(adapted.version, 0);
  assert.ok(adapted.scenes.length > 1);
  const text = "An explanation with words. ".repeat(50).trim();
  assert.equal(paginateText(text).join(" "), text);
});
test("plane reflection geometry is symmetric and measures equal angles from the normal", () => {
  for (const angle of [10, 25, 45, 70]) {
    const g = reflectionGeometry(angle);
    assert.equal(g.incident.x, g.reflected.x);
    assert.ok(
      Math.abs(g.pole.y - g.incident.y - (g.reflected.y - g.pole.y)) < 1e-9,
    );
    const measured =
      (Math.atan2(g.pole.y - g.incident.y, g.pole.x - g.incident.x) * 180) /
      Math.PI;
    assert.ok(Math.abs(measured - angle) < 1e-9);
  }
  assert.equal(reflectionGeometry(100).angle, 70);
});
test("saved scenes enforce ownership, private grading, idempotency, progress versions, exact speech and preferences", async () => {
  const db = await openDatabase(":memory:");
  let code,
    speechCalls = 0,
    lastTeach;
  const { app } = await createApp({
    db,
    auth: {
      production: false,
      secret: "scene-test",
      deliver: async (_email, value) => {
        code = value;
      },
    },
    ai: {
      available: true,
      voiceAvailable: true,
      teach: async (args) => {
        lastTeach = args;
        return answer();
      },
      speech: async (args) => {
        speechCalls++;
        assert.ok(
          [
            "Measure from the pole. The left side has negative distance.",
            "Distances to the left are negative under this convention.",
          ].includes(args.text),
        );
        return {
          data: "test-audio",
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
  async function request(
    path,
    body,
    method = body ? "POST" : "GET",
    otherCookie = cookie,
  ) {
    const r = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(otherCookie
          ? {
              Cookie: otherCookie,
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
  try {
    async function login(email) {
      await request("/auth/request", {
        email,
      });
      return (
        await request("/auth/verify", {
          email,
          code,
        })
      ).cookie;
    }
    cookie = await login("scenes@example.test");
    const otherCookie = await login("scene-other@example.test");
    await request(
      "/teaching/preferences",
      {
        pace: "calm",
        interests: "cricket",
        reducedMotion: true,
      },
      "PUT",
    );
    const created = await request("/lessons", {
      topic: "Cartesian sign conventions",
      tutor: "pooja",
      language: "English",
      bookId: "science-maharashtra-9",
      chapterIndex: 10,
    });
    const path = `/lessons/${created.data.lesson.id}`;
    const turn = await request(path + "/turn", {
      message: "Explain sign conventions",
    });
    assert.equal(turn.status, 200);
    const turnId = turn.data.turnId;
    assert.equal(lastTeach.preferences.interests, "cricket");
    assert.equal(turn.data.board.check.answer, undefined);
    assert.equal(
      turn.data.board.sequence.scenes[1].interaction.hint,
      undefined,
    );
    const sceneId = turn.data.board.sequence.scenes[1].id;
    assert.equal(
      (
        await request(path + "/scene-speech", {
          turnId,
          sceneId,
          kind: "feedback",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          path + "/scene-answer",
          {
            turnId,
            sceneId,
            choice: 1,
            submissionId: randomUUID(),
          },
          "POST",
          otherCookie,
        )
      ).status,
      404,
    );
    const submissionId = randomUUID(),
      wrong = {
        turnId,
        sceneId,
        choice: 1,
        submissionId,
      };
    const first = await request(path + "/scene-answer", wrong);
    assert.equal(first.data.correct, false);
    assert.equal(first.data.answer, undefined);
    assert.match(first.data.feedback, /pole/);
    assert.deepEqual(
      (await request(path + "/scene-answer", wrong)).data,
      first.data,
    );
    assert.equal(
      (
        await request(path + "/scene-answer", {
          ...wrong,
          choice: 0,
        })
      ).status,
      409,
    );
    const correct = await request(path + "/scene-answer", {
      turnId,
      sceneId,
      choice: 0,
      submissionId: randomUUID(),
    });
    assert.equal(correct.data.correct, true);
    assert.equal(
      (await db.prepare("SELECT COUNT(*) AS n FROM scene_attempts").get()).n,
      2,
    );
    const p = {
      turnId,
      sceneId,
      elapsed: 1.5,
      revision: 0,
      reviewSceneId: "scene-1",
    };
    assert.equal(
      (await request(path + "/progress", p, "PUT")).data.revision,
      1,
    );
    assert.equal((await request(path + "/progress", p, "PUT")).status, 409);
    assert.equal(
      (
        await request(
          path + "/progress",
          {
            ...p,
            revision: 1,
            sceneId: "bogus",
          },
          "PUT",
        )
      ).status,
      404,
    );
    const saved = await request(path + "/teaching");
    assert.equal(saved.data.progress.review_scene_id, "scene-1");
    assert.equal(saved.data.attempts.length, 2);
    assert.equal(
      (
        await request(path + "/scene-speech", {
          turnId,
          sceneId: "scene-1",
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await request(path + "/scene-speech", {
          turnId,
          sceneId: "scene-1",
        })
      ).status,
      200,
    );
    assert.equal(speechCalls, 1);
    assert.equal(
      (
        await request(path + "/scene-speech", {
          turnId,
          sceneId,
          kind: "feedback",
        })
      ).status,
      200,
    );
    assert.equal(speechCalls, 2);
    assert.equal(
      (
        await request(path + "/scene-speech", {
          turnId,
          sceneId: "bad",
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          path + "/scene-speech",
          {
            turnId,
            sceneId: "scene-1",
          },
          "POST",
          otherCookie,
        )
      ).status,
      404,
    );
    const next = await request(path + "/turn", {
      message: "Explain this differently",
      sceneContext: {
        turnId,
        sceneId: "scene-1",
        objectId: "pole",
      },
    });
    assert.equal(next.status, 200);
    assert.equal(lastTeach.sceneContext.objectId, "pole");
    assert.equal(lastTeach.learningContext.length, 2);
    assert.equal(
      (
        await request(path + "/turn", {
          message: "Explain this",
          sceneContext: {
            turnId,
            sceneId: "scene-1",
            objectId: "injected",
          },
        })
      ).status,
      400,
    );
    const notebook = await request(path + "/notebook");
    assert.equal(notebook.data.turns.length, 2);
    assert.equal(notebook.data.practice.length, 2);
    assert.equal(
      notebook.data.turns[0].board.sequence.scenes[1].interaction.answer,
      undefined,
    );
    assert.equal(
      (await request("/teaching/preferences", undefined, "DELETE")).data
        .interests,
      "",
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }
});
