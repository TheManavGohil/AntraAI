import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { createAI, validateEvidence } from "../server/ai.mjs";
import { createBookLibrary } from "../server/books.mjs";
import { tutors } from "../server/catalog.mjs";

const source = {
  bookId: "test",
  chapter: "Motion",
  chapterId: "test:ch-1",
  chapterIndex: 0,
  revision: "a".repeat(64),
  pageNumbers: [11],
  title: "Test Science",
  text: "[PDF page 11] An object remains at rest unless a force acts on it.",
  evidence: [{ id: "p11-s1", page: 11, quote: "An object remains at rest" }],
  passages: [
    {
      page: 11,
      printedPage: 1,
      text: "An object remains at rest unless a force acts on it.",
    },
  ],
};
const answer = {
  supported: true,
  citations: [{ page: 11, quote: "An object remains at rest" }],
  speech: "An object at rest needs a force to change its motion.",
  board: {
    title: "Motion",
    summary: "A force changes motion.",
    blocks: [{ kind: "text", text: "A force can change motion." }],
    diagram: { kind: "none", labels: [], points: [] },
    check: {
      question: "What changes motion?",
      choices: ["Force", "Colour"],
      answer: 0,
      explanation: "A force changes motion.",
    },
    nextTopics: [],
  },
};
function aiWith(responses) {
  responses = responses.map((r) =>
    r?.citations
      ? {
          ...r,
          citations: r.citations.map((c) => ({
            evidenceId:
              c.quote === "An object remains at rest" && c.page === 11
                ? "p11-s1"
                : "invalid-evidence",
          })),
        }
      : r,
  );
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    ai: createAI({
      env: {
        AI_PROVIDER: "gemini",
        GEMINI_API_KEY: "test-only",
        GEMINI_MODEL: "test",
      },
      fetchImpl: async () =>
        Response.json({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [{ text: JSON.stringify(responses[calls++]) }],
              },
            },
          ],
        }),
    }),
  };
}
const args = {
  lesson: { subject: "Science", language: "English" },
  user: {},
  history: [],
  message: "Explain inertia",
  tutor: tutors.find((t) => t.id === "pooja"),
  source,
};
test("teacher responses require real page evidence and an independent accuracy check", async () => {
  const h = aiWith([answer, { supported: true }]);
  const result = await h.ai.teach(args);
  assert.equal(h.calls, 2);
  assert.equal(result.board.source.chapterId, "test:ch-1");
  assert.deepEqual(result.board.citations, [{ page: 11, printedPage: 1 }]);
  assert.equal(JSON.stringify(result).includes('"quote"'), false);
  for (const citations of [
    [{ page: 99, quote: "An object remains at rest" }],
    [{ page: 11, quote: "An invented textbook quotation" }],
    [],
  ]) {
    assert.throws(
      () => validateEvidence({ ...answer, citations }, source),
      /evidence|reference/,
    );
  }
  const invented = aiWith([
    { ...answer, citations: [{ page: 99, quote: "Invented quote" }] },
  ]);
  await assert.rejects(() => invented.ai.teach(args), /invalid lesson format/);
  const bad = aiWith([answer, { supported: false }]);
  assert.equal((await bad.ai.teach(args)).board.supported, false);
});
test("missing evidence produces a safe limitation rather than the model's unsupported content", async () => {
  const h = aiWith([
    {
      ...answer,
      supported: false,
      citations: [],
      speech: "Unrelated invented fact",
    },
  ]);
  const result = await h.ai.teach(args);
  assert.equal(h.calls, 1);
  assert.match(result.speech, /enough evidence/);
  assert.equal(result.board.check.choices.length, 0);
  assert.equal(result.speech.includes("invented"), false);
  await assert.rejects(
    () => h.ai.teach({ ...args, source: null }),
    /indexed textbook/,
  );
  assert.throws(
    () => validateEvidence(answer, { ...source, passages: [] }),
    /verified textbook/,
  );
});
test("a visual explanation keeps verified evidence and provides pinned textbook images", async () => {
  const visual = {
    kind: "flow",
    title: "A push changes motion",
    description: "Illustrative example: a push on a box.",
    items: ["Push the box", "Observe its change in motion"],
    points: [],
    assetId: null,
    illustration: "none",
  };
  const scene = {
    title: "Explain the push",
    narration: "A force can change an object's motion.",
    template: "notes",
    bullets: ["A push is an example of force."],
    focus: "all",
    interaction: null,
  };
  const h = aiWith([
    { ...answer, teachingVisual: visual, scenes: [scene] },
    { supported: true },
  ]);
  const result = await h.ai.teach({
    ...args,
    message:
      "Please provide images, diagrams and real world examples so I can understand better",
  });
  assert.equal(result.board.supported, true);
  assert.deepEqual(result.board.sequence.scenes[0].visualSpec, visual);
  assert.equal(result.board.textbookVisuals.length, 1);
  assert.match(
    result.board.textbookVisuals[0].imageUrl,
    /chapters\/0\/pages\/11\/image\?revision=a{64}$/,
  );
  const bad = aiWith([
    { ...answer, teachingVisual: visual, scenes: [scene] },
    { supported: false },
  ]);
  const rejected = await bad.ai.teach({ ...args, message: "Draw a diagram" });
  assert.equal(rejected.board.supported, false);
  assert.equal(rejected.board.visual, undefined);
  assert.equal(rejected.board.textbookVisuals, undefined);
});
test("textbook revisions remain readable after the current original changes, and retrieval stays in chapter", () => {
  const dir = mkdtempSync(join(tmpdir(), "curriculum-revisions-"));
  let library;
  try {
    const pdf = join(dir, "book.pdf"),
      bytes = Buffer.from("%PDF-1.7\nold edition\n%%EOF"),
      sha = createHash("sha256").update(bytes).digest("hex");
    writeFileSync(pdf, bytes);
    mkdirSync(join(dir, "revisions", "test"), { recursive: true });
    copyFileSync(pdf, join(dir, "revisions", "test", sha + ".pdf"));
    const chapters = [
      {
        id: "first",
        title: "Motion",
        pdfPage: 1,
        endPage: 1,
        printedPage: 1,
        ready: true,
      },
      {
        id: "second",
        title: "Electricity",
        pdfPage: 2,
        endPage: 2,
        printedPage: 2,
        ready: true,
      },
    ];
    const index = {
      sha256: sha,
      chapters,
      pages: [
        {
          page: 1,
          text: "Objects remain at rest until a force acts. Inertia resists changes of motion.",
        },
        { page: 2, text: "Electric current flows through a conductor." },
      ],
    };
    writeFileSync(join(dir, "test.json"), JSON.stringify(index));
    writeFileSync(
      join(dir, "revisions", "test", sha + ".json"),
      JSON.stringify(index),
    );
    library = createBookLibrary({
      rootDir: dir,
      indexDir: dir,
      definitions: [
        {
          id: "test",
          file: "book.pdf",
          title: "Test",
          subject: "Science",
          grade: 9,
        },
      ],
    });
    const first = library.context("test", 0, "electric current");
    assert.deepEqual(first.pageNumbers, [1]);
    assert.equal(first.text.includes("conductor"), false);
    writeFileSync(pdf, "%PDF-1.7\nnew edition\n%%EOF");
    assert.throws(() => library.context("test", 0, "motion"), /not indexed/);
    assert.equal(
      library.context("test", 0, "motion", { revision: sha }).revision,
      sha,
    );
    assert.match(library.file("test", sha), new RegExp(sha));
    assert.throws(
      () => library.context("test", 0, "motion", { revision: "../../escape" }),
      /valid textbook/,
    );
  } finally {
    library?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
