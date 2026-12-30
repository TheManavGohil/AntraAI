import express from "express";
import { chromium } from "@playwright/test";
import ffmpeg from "ffmpeg-static";
import { spawn } from "node:child_process";
import {
  mkdtemp,
  writeFile,
  stat,
  rm,
  rename,
  readFile,
  appendFile,
} from "node:fs/promises";
import { resolve, join } from "node:path";

function command(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.env.FFMPEG_PATH || ffmpeg,
      ["-hide_banner", "-loglevel", "error", "-y", ...args],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    let error = "";
    child.stderr.on("data", (c) => {
      error = (error + c).slice(-2000);
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`Video rendering failed (${code}): ${error}`)),
    );
  });
}
const time = (t) => {
  const ms = Math.round(t * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor(ms / 60000) % 60).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
};
export function captionCues(text, start, duration) {
  const words = text.trim().split(/\s+/),
    chunks = [];
  let part = "";
  for (const w of words) {
    if (part.length + w.length > 95) {
      chunks.push(part);
      part = "";
    }
    part += (part ? " " : "") + w;
  }
  if (part) chunks.push(part);
  return chunks
    .map(
      (chunk, i) =>
        `${time(start + (duration * i) / chunks.length)} --> ${time(start + (duration * (i + 1)) / chunks.length)}\n${chunk.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}\n`,
    )
    .join("\n");
}
export async function renderChapterVideo({
  package: p,
  topic,
  root,
  audioFor,
  assetHandler,
}) {
  const board = JSON.parse(topic.board),
    scenes = board.sequence.scenes;
  const tmp = await mkdtemp(join(root, "render-"));
  const app = express();
  if (assetHandler) app.get("/api/visual-assets/:id", assetHandler);
  app.use(express.static(resolve("dist")));
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      ...(process.env.CHROMIUM_PATH
        ? { executablePath: process.env.CHROMIUM_PATH }
        : {}),
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1,
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/recording.html`);
    await page.waitForFunction(() => !!window.renderLectureScene);
    let duration = 0,
      captions = "WEBVTT\n\n";
    const timeline = [],
      imageEntries = [],
      combinedAudio = join(tmp, "narration.pcm");
    for (const [index, scene] of scenes.entries()) {
      const audio = await audioFor(p, topic, scene),
        input = join(tmp, `audio-${index}.input`),
        pcm = join(tmp, `audio-${index}.pcm`);
      await writeFile(input, Buffer.from(audio.data, "base64"));
      const pcmFormat = /audio\/(pcm|l16)/i.test(audio.mimeType)
        ? [
            "-f",
            "s16le",
            "-ar",
            String(Number(audio.mimeType.match(/rate=(\d+)/)?.[1]) || 24000),
            "-ac",
            "1",
          ]
        : [];
      await command([
        ...pcmFormat,
        "-i",
        input,
        "-f",
        "s16le",
        "-ar",
        "24000",
        "-ac",
        "1",
        pcm,
      ]);
      const seconds = (await stat(pcm)).size / 48000;
      if (seconds < 0.1) throw new Error("Narration was empty.");
      const frames = [];
      for (const [j, fraction] of [0.15, 0.4, 0.7, 1].entries()) {
        await page.evaluate((args) => window.renderLectureScene(args), {
          board,
          scene,
          fraction,
          chapter: p.title,
          topicNumber: topic.position + 1,
          sceneNumber: index + 1,
          sceneCount: scenes.length,
        });
        await page.evaluate(() => document.fonts.ready);
        await page.evaluate(async () => {
          await Promise.all(
            [...document.querySelectorAll("img,image")].map(async (element) => {
              const src =
                element.tagName.toLowerCase() === "image"
                  ? element.href.baseVal
                  : element.src;
              if (!src) return;
              const image = new Image();
              image.src = src;
              await image.decode();
            }),
          );
        });
        const overflow = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              ".lecture-render-visual,.lecture-render-notes",
            ),
          ].some(
            (e) =>
              e.scrollHeight > e.clientHeight + 3 ||
              e.scrollWidth > e.clientWidth + 3,
          ),
        );
        if (overflow)
          throw new Error(
            `Scene ${index + 1} does not fit the video. Shorten its board labels before recording.`,
          );
        const frame = join(tmp, `frame-${index}-${j}.png`);
        await page.screenshot({ path: frame });
        frames.push(frame);
      }
      imageEntries.push(
        ...frames.map(
          (f, i) =>
            `file '${f.replaceAll("'", "'\\''")}'\nduration ${seconds * [0.2, 0.25, 0.25, 0.3][i]}`,
        ),
      );
      await appendFile(combinedAudio, await readFile(pcm));
      timeline.push({
        id: scene.id,
        title: scene.title,
        start: duration,
        end: duration + seconds,
      });
      captions += captionCues(scene.narration, duration, seconds) + "\n";
      duration += seconds;
    }
    const list = join(tmp, "images.txt");
    await writeFile(
      list,
      imageEntries.join("\n") +
        "\n" +
        imageEntries.at(-1).split("\n")[0] +
        "\n",
    );
    const output = join(tmp, "final.mp4"),
      name = `${p.id}-${topic.position}`;
    await command([
      "-safe",
      "0",
      "-f",
      "concat",
      "-i",
      list,
      "-f",
      "s16le",
      "-ar",
      "24000",
      "-ac",
      "1",
      "-i",
      combinedAudio,
      "-t",
      String(duration),
      "-vf",
      "fps=20,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "ultrafast",
      "-crf",
      "24",
      "-c:a",
      "aac",
      "-movflags",
      "+faststart",
      output,
    ]);
    await rename(output, join(root, `${name}.mp4`));
    await writeFile(join(root, `${name}.vtt`), captions);
    return {
      video: `${name}.mp4`,
      captions: `${name}.vtt`,
      duration,
      scenes: timeline,
      rendererVersion: "catalog-video-v1",
    };
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
    await rm(tmp, { recursive: true, force: true });
  }
}
