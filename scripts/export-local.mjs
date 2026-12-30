import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync, cpSync, existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const destination = process.argv[2];
if (!destination) throw new Error("Pass a new private destination directory.");
const root = resolve(destination);
if (existsSync(root))
  throw new Error("Destination already exists. Choose a new directory.");
mkdirSync(root, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(
  process.env.DATABASE_PATH || "data/yolearn.sqlite",
  { readOnly: true },
);
try {
  await backup(db, resolve(root, "legacy.sqlite"));
} finally {
  db.close();
}
for (const [source, key] of [
  [process.env.BOOKS_DIR || "ebook", "books"],
  [process.env.BOOK_INDEX_DIR || "data/books", "indexes"],
  [process.env.CHAPTER_MEDIA_DIR || "data/chapter-media", "media"],
  [process.env.VISUAL_ASSET_DIR || "data/visual-assets", "visual-assets"],
  [process.env.OCR_CACHE_DIR || "data/ocr-cache", "ocr"],
  [process.env.CHAPTER_REVIEW_DIR || "data/chapter-reviews", "reviews"],
]) {
  if (existsSync(source))
    cpSync(source, resolve(root, "objects", key), {
      recursive: true,
      dereference: false,
      errorOnExist: true,
    });
}
writeFileSync(
  resolve(root, "export.json"),
  JSON.stringify(
    {
      version: 1,
      createdAt: new Date().toISOString(),
      database: "legacy.sqlite",
      objects: "objects",
      secretsIncluded: false,
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
console.log(
  "Private data export saved. Transfer it securely; it contains student records and local textbooks.",
);
console.log(root);
