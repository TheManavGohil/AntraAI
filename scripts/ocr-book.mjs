import { configureRuntime } from "../server/runtime.mjs";
configureRuntime();
// Explicit page repair: node scripts/ocr-book.mjs <book-id> <PDF-page> [eng|hin|mar]
import { createWorker } from "tesseract.js";
import { execFileSync } from "node:child_process";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { bookDefinitions } from "../server/curriculum.mjs";
import { createHash } from "node:crypto";
const [bookId, number, lang = "eng"] = process.argv.slice(2);
const book = bookDefinitions.find((b) => b.id === bookId),
  page = Number(number);
if (
  !book ||
  !Number.isInteger(page) ||
  page < 1 ||
  !["eng", "hin", "mar"].includes(lang)
)
  throw new Error(
    "Usage: npm run books:ocr -- <book-id> <PDF-page> [eng|hin|mar]",
  );
const file = resolve(process.env.BOOKS_DIR || "ebook", book.collectionFile);
const folder = mkdtempSync(join(tmpdir(), "yolearn-ocr-"));
mkdirSync(process.env.OCR_CACHE_DIR || "data/ocr-cache", { recursive: true });
mkdirSync(
  process.env.OCR_MODEL_CACHE_DIR ||
    process.env.OCR_CACHE_DIR ||
    "data/ocr-cache",
  { recursive: true },
);
let worker;
try {
  execFileSync("pdftoppm", [
    "-f",
    String(page),
    "-l",
    String(page),
    "-scale-to",
    "2400",
    "-singlefile",
    "-png",
    file,
    join(folder, "page"),
  ]);
  worker = await createWorker(lang, 1, {
    cachePath: resolve(
      process.env.OCR_MODEL_CACHE_DIR ||
        process.env.OCR_CACHE_DIR ||
        "data/ocr-cache",
    ),
  });
  const { data } = await worker.recognize(join(folder, "page.png"));
  const destination = resolve(
    process.env.OCR_CACHE_DIR || "data/ocr-cache",
    `${bookId}-${page}.json`,
  );
  writeFileSync(
    destination,
    JSON.stringify(
      {
        bookId,
        page,
        sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
        confidence: data.confidence,
        text: data.text,
        reviewed: false,
      },
      null,
      2,
    ),
  );
  console.log(
    `OCR candidate saved to ${destination}. Review against the PDF before adding it to the textbook index.`,
  );
} finally {
  await worker?.terminate();
  rmSync(folder, { recursive: true, force: true });
}
