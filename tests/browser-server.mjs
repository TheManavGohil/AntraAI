// Isolated browser-test server. Never imported by the application entrypoint.
import express from "express";
import { resolve } from "node:path";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { chapterDraft } from "./chapter-fixtures.mjs";
import { createApp } from "../server/app.mjs";
import { openDatabase } from "./database-fixture.mjs";
import { publicSource } from "../server/curriculum.mjs";
import { compileSequence } from "../server/teaching-sequence.mjs";
import { teachingIntent } from "../server/teaching-context.mjs";
import { textbookVisuals } from "../server/teaching-visuals.mjs";
process.env.APP_ORIGIN = "http://127.0.0.1:3100";
process.env.NODE_ENV = "production";
const codes = new Map();
const board = (first) => ({
  title: first ? "The Cartesian Plane" : "Understanding quadrants",
  summary:
    "The first coordinate measures horizontal position, the second vertical position.",
  blocks: [
    {
      kind: "heading",
      text: "Every point has an address",
    },
    {
      kind: "text",
      text: "An ordered pair (x, y) tells us exactly where a point sits on the plane.",
    },
    {
      kind: "equation",
      text: "A = (3, 2)",
    },
    {
      kind: "bullet",
      text: "Move 3 units right along the x-axis.",
    },
    {
      kind: "bullet",
      text: "Then move 2 units up along the y-axis.",
    },
    {
      kind: "callout",
      text: "Remember: x comes first, then y.",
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
      {
        x: -4,
        y: -2,
        label: "B",
      },
    ],
  },
  check: {
    question: "What is the x-coordinate of A?",
    choices: ["3", "2"],
    answer: 0,
    explanation: "The first number is the x-coordinate.",
  },
  nextTopics: ["Quadrants", "Plot another point"],
});
const resource = {
  title: "Coordinate Geometry",
  summary: "Practice locating points on the Cartesian plane.",
  sections: [
    {
      heading: "Ordered pairs",
      body: "The first coordinate measures horizontal position.",
    },
  ],
  cards: [
    {
      front: "What is the origin?",
      back: "The point (0, 0).",
    },
  ],
  questions: [
    {
      question: "What is the x-coordinate of (3, 2)?",
      choices: ["3", "2"],
      answer: 0,
      explanation: "The x-coordinate comes first.",
    },
    {
      question: "Where is the origin?",
      choices: ["(1, 1)", "(0, 0)"],
      answer: 1,
      explanation: "Both coordinates at the origin are zero.",
    },
  ],
};
const testAI = {
  available: true,
  voiceAvailable: true,
  teach: async ({ source, history, message }) =>
    compileSequence({
      scenes: [
        {
          title: "Build the diagram",
          narration:
            source.bookId === "science-maharashtra-9" &&
            source.chapterIndex === 10
              ? "A plane mirror reflects light. Compare the incident and reflected angles measured from the normal."
              : "Move three units right, then two units up to locate A.",
          template:
            source.bookId === "science-maharashtra-9"
              ? "plane-reflection"
              : teachingIntent(message).visuals
                ? "visual"
                : "cartesian",
          bullets: ["Follow the highlighted diagram."],
          focus: "axis",
          interaction: null,
        },
        {
          title: "Try it yourself",
          narration: "What is the x-coordinate of A?",
          template: "notes",
          bullets: [],
          focus: "all",
          interaction: {
            question: "What is the x-coordinate of A?",
            choices: ["3", "2"],
            answer: 0,
            hint: "Look at the first number in (3, 2).",
            explanation: "The first number is the x-coordinate.",
          },
        },
      ],
      speech:
        "Let's locate A together. Move three units right, then two units up.",
      board: {
        ...board(!history.length),
        source: publicSource(source),
        citations: [
          {
            page: source.pageNumbers[0],
          },
        ],
        ...(teachingIntent(message).visuals
          ? {
              visual: {
                title: "A point on a classroom map",
                description:
                  "Illustrative example: a location described by an ordered pair.",
                objects: [
                  {
                    kind: "box",
                    x: 50,
                    y: 50,
                    width: 20,
                    height: 20,
                    label: "Desk (3, 2)",
                  },
                ],
                arrows: [
                  {
                    x1: 15,
                    y1: 50,
                    x2: 38,
                    y2: 50,
                    label: "3 units right",
                  },
                ],
              },
              textbookVisuals: textbookVisuals(source, [
                {
                  page: source.pageNumbers[0],
                },
              ]),
            }
          : {}),
      },
    }),
  resource: async () => structuredClone(resource),
  speech: async ({ text }) => ({
    data: tone(text.includes("plane mirror") ? 6 : 2),
    mimeType: "audio/wav",
  }),
  transcribe: async () => "Explain the origin",
};
const mediaDir = mkdtempSync(resolve(tmpdir(), "yo-browser-chapters-"));
const { app, db, chapters } = await createApp({
  chapterOptions: {
    mediaDir,
  },
  db: await openDatabase(":memory:"),
  auth: {
    requestLimit: 200,
    production: false,
    secret: "browser-test-only",
    deliver: async (email, code) => codes.set(email, code),
  },
  ai: testAI,
});
app.post("/__test/chapters/:mode", (req, res) => {
  if (req.params.mode === "enable") {
    testAI.chapterOutline = async ({ inventory }) => ({
      title: inventory.title,
      introduction:
        "We will develop the complete chapter through ordered subtopics and examples.",
      topics: Array.from(
        {
          length: Math.ceil(inventory.passages.length / 4),
        },
        (_, i) => ({
          title: `Chapter topic ${i + 1}`,
          objectives: [
            `Explain the concepts on pages ${inventory.passages
              .slice(i * 4, i * 4 + 4)
              .map((p) => p.page)
              .join(", ")}`,
          ],
          pages: inventory.passages.slice(i * 4, i * 4 + 4).map((p) => p.page),
          contentType: "concept",
        }),
      ),
    });
    testAI.chapterTopic = async ({ topic, source, language }) => {
      const draft = chapterDraft(
        topic,
        source.subject === "Mathematics"
          ? "equations"
          : source.subject === "Marathi"
            ? "vocabulary"
            : "flow",
      );
      const narration = {
        Hindi:
          "अब हम इस विचार को एक उदाहरण से समझेंगे। हर चरण का कारण समझते हुए आगे बढ़ेंगे और पहले सीखी हुई बातों से इसका संबंध देखेंगे।",
        Marathi:
          "आता आपण ही कल्पना एका उदाहरणाने समजून घेऊ. प्रत्येक टप्प्यामागील कारण समजून घेऊन पुढे जाऊ आणि आधी शिकलेल्या गोष्टींशी त्याचा संबंध पाहू.",
        Hinglish:
          "Ab hum is concept ko ek example se samjhenge. Har step ka reason samajhkar aage badhenge aur pehle seekhi hui baaton se iska connection dekhenge.",
      }[language];
      if (narration)
        for (const scene of draft.scenes) scene.narration = narration;
      return draft;
    };
  } else {
    delete testAI.chapterOutline;
    delete testAI.chapterTopic;
  }
  res.json({
    ok: true,
  });
});
app.get("/__test/otp", (req, res) =>
  res.json({
    code: codes.get(req.query.email),
  }),
);
app.use(express.static(resolve("dist")));
app.get("/{*path}", (_req, res) => res.sendFile(resolve("dist/index.html")));
const server = app.listen(3100, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, async () => {
    server.closeAllConnections();
    server.close();
    await chapters.close();
    await db.close();
    rmSync(mediaDir, {
      recursive: true,
      force: true,
    });
    process.exit(0);
  });
function tone(seconds = 2) {
  const rate = 24000,
    frames = rate * seconds,
    data = Buffer.alloc(44 + frames * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++)
    data.writeInt16LE(
      Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 16000),
      44 + i * 2,
    );
  return data.toString("base64");
}
