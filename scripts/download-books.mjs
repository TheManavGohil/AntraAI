import { configureRuntime } from "../server/runtime.mjs";
configureRuntime();
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { bookDefinitions } from "../server/curriculum.mjs";

const root = process.env.BOOKS_DIR || "ebook";
const selected = process.argv.slice(2);
for (const book of bookDefinitions.filter(
  (b) => !selected.length || selected.includes(b.id),
)) {
  const file = resolve(root, book.collectionFile);
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file)) {
    console.log(`Already downloaded: ${book.title}`);
    continue;
  }
  const response = await fetch(book.sourceUrl, {
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok)
    throw new Error(
      `${book.title}: official server returned ${response.status}`,
    );
  const data = Buffer.from(await response.arrayBuffer());
  if (data.subarray(0, 5).toString() !== "%PDF-")
    throw new Error(`${book.title}: response is not a PDF`);
  const temp = file + ".download";
  try {
    writeFileSync(temp, data);
    execFileSync("pdfinfo", [temp], { stdio: "pipe" });
    const checksum = createHash("sha256").update(data).digest("hex");
    renameSync(temp, file);
    writeFileSync(
      file + ".source.json",
      JSON.stringify(
        {
          ...book,
          sha256: checksum,
          downloadedAt: new Date().toISOString(),
          bytes: data.length,
        },
        null,
        2,
      ),
    );
    console.log(
      `Downloaded: ${book.title} (${(data.length / 1048576).toFixed(1)} MB)`,
    );
  } finally {
    rmSync(temp, { force: true });
  }
}
