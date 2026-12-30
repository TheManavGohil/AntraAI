import { configureRuntime } from "../server/runtime.mjs";
configureRuntime();
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  copyFileSync,
  constants,
} from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { localDocuments } from "../server/books.mjs";

const root = process.env.BOOKS_DIR || "ebook";
const output = process.env.BOOK_INDEX_DIR || "data/books";
mkdirSync(output, { recursive: true });
for (const book of localDocuments) {
  const file = resolve(root, book.collectionFile || book.file);
  if (!existsSync(file)) continue;
  const stat = statSync(file);
  const destination = resolve(output, book.id + ".json");
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  const repairs = (book.chapters || [])
    .flatMap((ch) =>
      Array.from(
        { length: ch.endPage - ch.pdfPage + 1 },
        (_, i) => ch.pdfPage + i,
      ),
    )
    .flatMap((page) => {
      const path = resolve(
        process.env.OCR_CACHE_DIR || "data/ocr-cache",
        `${book.id}-${page}.json`,
      );
      if (!existsSync(path)) return [];
      const candidate = JSON.parse(readFileSync(path, "utf8"));
      return candidate.reviewed === true &&
        candidate.sha256 === sha256 &&
        candidate.page === page &&
        typeof candidate.text === "string"
        ? [candidate]
        : [];
    });
  const repairSignature = createHash("sha256")
    .update(JSON.stringify(repairs))
    .digest("hex");
  if (existsSync(destination)) {
    const old = JSON.parse(readFileSync(destination, "utf8"));
    if (
      old.sha256 === sha256 &&
      old.manifest === JSON.stringify(book.chapters) &&
      old.repairSignature === repairSignature &&
      !process.argv.includes("--force")
    ) {
      console.log(book.title + ": text index is current.");
      continue;
    }
  }
  try {
    const text = execFileSync("pdftotext", ["-layout", file, "-"], {
      encoding: "utf8",
      maxBuffer: 30 * 1024 * 1024,
      timeout: 60000,
    });
    const pages = text
      .split("\f")
      .map((text, i) => ({ page: i + 1, text: text.trim() }));
    if (!pages.at(-1).text) pages.pop();
    if (!pages.some((p) => p.text))
      throw new Error("This PDF needs OCR before importing.");
    for (const repair of repairs) {
      const page = pages.find((p) => p.page === repair.page);
      if (page) {
        page.text = repair.text;
        page.ocrReviewed = true;
      }
    }
    if (!book.contentsVerified || !book.chapters?.length)
      throw new Error(
        "Verify chapter boundaries in the curriculum manifest first.",
      );
    const chapters = book.chapters.map((ch) => {
      if (
        ch.pdfPage < 1 ||
        ch.endPage > pages.length ||
        ch.endPage < ch.pdfPage
      )
        throw new Error("Invalid chapter page range: " + ch.title);
      const body = pages.filter(
        (p) => p.page >= ch.pdfPage && p.page <= ch.endPage,
      );
      const readable = body.filter(
        (p) => (p.text.match(/[\p{L}\p{N}]/gu) || []).length >= 60,
      ).length;
      return {
        ...ch,
        ready: readable / body.length >= 0.75,
        readablePages: readable,
        totalPages: body.length,
      };
    });
    const index = {
      sha256,
      repairSignature,
      bytes: stat.size,
      modified: stat.mtimeMs,
      edition: book.edition,
      sourceUrl: book.sourceUrl,
      manifest: JSON.stringify(book.chapters),
      chapters,
      pages,
    };
    const revisionDir = resolve(output, "revisions", book.id);
    const originalDir = resolve(root, "revisions", book.id);
    mkdirSync(revisionDir, { recursive: true });
    mkdirSync(originalDir, { recursive: true });
    const original = resolve(originalDir, sha256 + ".pdf");
    if (!existsSync(original))
      copyFileSync(file, original, constants.COPYFILE_FICLONE);
    writeFileSync(
      resolve(revisionDir, sha256 + ".json"),
      JSON.stringify(index),
      { mode: 0o600 },
    );
    writeFileSync(destination, JSON.stringify(index), { mode: 0o600 });
    console.log(
      `${book.title}: indexed ${pages.length} PDF pages. Chapter text is ready for AI tutoring.`,
    );
  } catch (error) {
    console.error(
      error.code === "ENOENT"
        ? "Install Poppler (pdftotext), then run npm run books:import again. The PDF reader works without an index."
        : "Could not index " + book.title + ": " + error.message,
    );
    process.exitCode = 1;
  }
}
