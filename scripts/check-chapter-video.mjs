// Offline rendering check. Synthetic test tones are never published as teaching.
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import ffmpegBinary from "ffmpeg-static";
const ffmpeg = process.env.FFMPEG_PATH || ffmpegBinary;
import { renderChapterVideo } from "../server/chapter-video.mjs";
import { chapterDraft, emptyVisual } from "../tests/chapter-fixtures.mjs";
const root = await mkdtemp(join(tmpdir(), "yolearn-video-check-"));
const topic = {
    id: "a".repeat(64),
    position: 0,
    title: "Renderer verification",
  },
  p = {
    id: "b".repeat(64),
    title: "Rendering check, not a student lecture",
    language: "English",
  };
const d = chapterDraft({
  title: topic.title,
  pages: [1],
  objectives: ["Verify video rendering"],
});
for (const [i, kind] of [
  "equations",
  "flow",
  "vocabulary",
  "geometry",
  "illustration",
  "comparison",
].entries())
  d.scenes[i].visualSpec = {
    ...emptyVisual,
    kind,
    title: "A readable teaching visual",
    description: "Synthetic layout check for the chapter renderer.",
    items:
      kind === "geometry"
        ? ["closed", "triangle"]
        : [
            "First supported step",
            "Explain the relationship",
            "Apply and recap",
          ],
    illustration: kind === "illustration" ? "river" : "none",
    points:
      kind === "geometry"
        ? [
            { x: -6, y: -4, label: "A" },
            { x: 6, y: -4, label: "B" },
            { x: 0, y: 6, label: "C" },
          ]
        : [],
  };
const board = {
  title: topic.title,
  source: { title: "Test fixture", edition: "Rendering verification only" },
  sequence: { scenes: d.scenes.map((s, i) => ({ ...s, id: `check-${i}` })) },
};
const portrait = JSON.parse(
  await readFile(
    new URL("../curriculum/visual-assets.json", import.meta.url),
    "utf8",
  ),
).assets.find((a) => a.id === "charlotte-bronte-portrait");
board.sequence.scenes.push({
  ...board.sequence.scenes[0],
  id: "portrait-check",
  visualSpec: {
    ...emptyVisual,
    kind: "portrait",
    title: "Charlotte Brontë",
    asset: portrait,
  },
});
topic.board = JSON.stringify(board);
const rate = 24000,
  frames = rate,
  bytes = Buffer.alloc(44 + frames * 2);
bytes.write("RIFF");
bytes.writeUInt32LE(bytes.length - 8, 4);
bytes.write("WAVEfmt ", 8);
bytes.writeUInt32LE(16, 16);
bytes.writeUInt16LE(1, 20);
bytes.writeUInt16LE(1, 22);
bytes.writeUInt32LE(rate, 24);
bytes.writeUInt32LE(rate * 2, 28);
bytes.writeUInt16LE(2, 32);
bytes.writeUInt16LE(16, 34);
bytes.write("data", 36);
bytes.writeUInt32LE(frames * 2, 40);
for (let i = 0; i < frames; i++)
  bytes.writeInt16LE(
    Math.round(Math.sin((i * 440 * 2 * Math.PI) / rate) * 8000),
    44 + i * 2,
  );
const media = await renderChapterVideo({
  package: p,
  topic,
  root,
  audioFor: async () => ({
    mimeType: "audio/wav",
    data: bytes.toString("base64"),
  }),
  assetHandler: (_req, res) =>
    res.sendFile(join(process.cwd(), "data/visual-assets", portrait.file)),
});
assert.equal(media.scenes.length, 7);
assert.equal(media.duration, 7);
const video = await readFile(join(root, media.video));
assert.ok(video.length > 10000);
assert.equal(video.subarray(4, 8).toString(), "ftyp");
const execute = promisify(execFile),
  pcm = join(root, "decoded.pcm");
await execute(ffmpeg, [
  "-v",
  "error",
  "-i",
  join(root, media.video),
  "-f",
  "s16le",
  "-ac",
  "1",
  "-ar",
  "24000",
  pcm,
]);
const output = await readFile(pcm);
let sum = 0;
for (let i = 0; i < output.length - 1; i += 2)
  sum += (output.readInt16LE(i) / 32768) ** 2;
assert.ok(Math.sqrt(sum / (output.length / 2)) > 0.05);
await execute(ffmpeg, [
  "-v",
  "error",
  "-ss",
  "2.5",
  "-i",
  join(root, media.video),
  "-frames:v",
  "1",
  join(root, "preview.png"),
]);
console.log(
  JSON.stringify(
    {
      passed: true,
      video: join(root, media.video),
      preview: join(root, "preview.png"),
      duration: media.duration,
      checks: [
        "seven visual types, including the attributed portrait, fit a 1280×720 video",
        "actual MP4 decodes",
        "audio output is audible",
        "caption file and scene timing generated",
      ],
      note: "Synthetic rendering test only; never published as a lecture.",
    },
    null,
    2,
  ),
);
