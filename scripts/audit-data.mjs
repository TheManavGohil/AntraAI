import { configureRuntime } from "../server/runtime.mjs";
import { openDatabase } from "../server/db.mjs";
import { createFileStorage } from "../server/storage.mjs";
import { createHash } from "node:crypto";
export async function auditData(db) {
  const books = createFileStorage(process.env.BOOKS_DIR || "ebook"),
    indexes = createFileStorage(process.env.BOOK_INDEX_DIR || "data/books"),
    media = createFileStorage(
      process.env.CHAPTER_MEDIA_DIR || "data/chapter-media",
    );
  const refs = await db
    .prepare(
      "SELECT source_book AS book,source_revision AS revision FROM lessons WHERE source_revision IS NOT NULL UNION SELECT book_id AS book,source_revision AS revision FROM chapter_packages",
    )
    .all();
  const issues = [];
  for (const { book, revision } of refs) {
    const pdf = `revisions/${book}/${revision}.pdf`,
      index = `revisions/${book}/${revision}.json`;
    if (!books.exists(pdf) || !indexes.exists(index)) {
      issues.push("Missing pinned textbook revision: " + book);
      continue;
    }
    if (
      createHash("sha256").update(books.read(pdf)).digest("hex") !== revision ||
      JSON.parse(indexes.read(index)).sha256 !== revision
    )
      issues.push("Textbook checksum mismatch: " + book);
  }
  for (const row of await db
    .prepare("SELECT media FROM chapter_topics WHERE media IS NOT NULL")
    .all()) {
    const m = JSON.parse(row.media);
    for (const key of [m.video, m.captions])
      if (!media.exists(key)) issues.push("Missing published media object");
  }
  if (issues.length) throw new Error([...new Set(issues)].join("; "));
  return { pinnedRevisions: refs.length, ok: true };
}
if (process.argv[1]?.endsWith("/audit-data.mjs")) {
  configureRuntime();
  const db = await openDatabase();
  try {
    console.log(await auditData(db));
  } finally {
    await db.close();
  }
}
