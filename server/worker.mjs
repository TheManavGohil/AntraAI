import {verifySchema} from './database/postgres.mjs';
import { writeFileSync } from "node:fs";
import { configureRuntime } from "./runtime.mjs";
import { openDatabase } from "./db.mjs";
import { createAI } from "./ai.mjs";
import { createBookLibrary } from "./books.mjs";
import { createChapterService } from "./chapter-service.mjs";
import { tutors } from "./catalog.mjs";
configureRuntime();
const db = await openDatabase(),
  books = createBookLibrary();
await verifySchema(db);
const renderer = process.env.WORKER_KIND === "render";
const renderTopic = renderer
  ? (await import("./chapter-video.mjs")).renderChapterVideo
  : undefined;
const worker = await createChapterService({
  db,
  ai: createAI(),
  bookLibrary: books,
  tutors,
  runJobs: true,
  jobKinds: renderer ? ["media"] : ["outline", "topic"],
  renderTopic,
});
console.log(
  renderer ? "AntraAI render worker ready" : "AntraAI teaching worker ready",
);
async function heartbeat() {
  try {
    await db.prepare("SELECT 1 AS ok").get();
    writeFileSync("/tmp/antraai-worker-health", String(Date.now()));
  } catch {}
}
await heartbeat();
const keepAlive = setInterval(heartbeat, 15000);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, async () => {
    clearInterval(keepAlive);
    await worker.close();
    books.close();
    await db.close();
    process.exit(0);
  });
