import { createFileStorage } from "./storage.mjs";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { bookDefinitions } from "./curriculum.mjs";

export const localDocuments = bookDefinitions;
const fail = (message, status = 400) =>
  Object.assign(new Error(message), { status, expose: true });
const stops = new Set([
  "the",
  "and",
  "what",
  "how",
  "explain",
  "please",
  "this",
  "that",
  "with",
  "from",
  "teach",
  "lesson",
  "start",
  "continue",
  "again",
  "about",
  "chapter",
  "first",
]);
const words = (text) => [
  ...new Set(
    (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu) || []).filter(
      (w) => !stops.has(w),
    ),
  ),
];
export const normalizeEvidence = (text) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

export function createBookLibrary({
  rootDir = process.env.BOOKS_DIR || "ebook",
  indexDir = process.env.BOOK_INDEX_DIR || "data/books",
  definitions = localDocuments,
} = {}) {
  const originals = createFileStorage(rootDir),
    indexes = createFileStorage(indexDir);
  const registered = new Map(
    definitions.map((b) => [
      b.id,
      { ...b, filePath: originals.path(b.collectionFile || b.file) },
    ]),
  );
  const cache = new Map();
  function load(book, revision) {
    const indexPath = indexes.path(
      revision ? `revisions/${book.id}/${revision}.json` : book.id + ".json",
    );
    if (!existsSync(indexPath)) return null;
    const signature = `${statSync(indexPath).mtimeMs}:${existsSync(book.filePath) ? statSync(book.filePath).mtimeMs : "missing"}`;
    const old = cache.get(indexPath);
    if (old?.signature === signature) return old.value;
    if (old) {
      cache.delete(indexPath);
      old.value.search.close();
    }
    try {
      const index = JSON.parse(readFileSync(indexPath, "utf8"));
      const pdf =
        revision && index.sha256
          ? originals.path(`revisions/${book.id}/${index.sha256}.pdf`)
          : book.filePath;
      if (!existsSync(pdf)) return null;
      const bytes = readFileSync(pdf);
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (index.sha256 ? index.sha256 !== sha256 : index.bytes !== bytes.length)
        return null;
      const chapters =
        index.chapters ||
        book.chapters?.map((title, i) => ({
          id: `${book.id}:ch-${i + 1}`,
          title,
          pdfPage: book.chapterPages[i],
          endPage: (book.chapterPages[i + 1] || book.pageCount + 1) - 1,
          printedPage: null,
          ready: true,
        }));
      if (!chapters?.length || !Array.isArray(index.pages)) return null;
      const search = new DatabaseSync(":memory:");
      search.exec(
        "CREATE VIRTUAL TABLE passages USING fts5(text, page UNINDEXED, chapter UNINDEXED, tokenize='unicode61 remove_diacritics 2')",
      );
      const insert = search.prepare(
        "INSERT INTO passages(text,page,chapter) VALUES(?,?,?)",
      );
      index.pages.forEach((p) => {
        const ch = chapters.findIndex(
          (c) => p.page >= c.pdfPage && p.page <= c.endPage,
        );
        if (ch < 0 || !p.text?.trim()) return;
        for (let offset = 0; offset < p.text.length; offset += 1500)
          insert.run(p.text.slice(offset, offset + 2000), p.page, ch);
      });
      const value = { ...index, sha256, chapters, search, pdf };
      cache.set(indexPath, { signature, value });
      const max = Math.max(1, Number(process.env.BOOK_SEARCH_CACHE_MAX) || 12);
      while (cache.size > max) {
        const oldest = cache.keys().next().value;
        cache.get(oldest).value.search.close();
        cache.delete(oldest);
      }
      return value;
    } catch {
      return null;
    }
  }
  function get(bookId, revision) {
    const book = registered.get(bookId);
    if (!book || (revision && !/^[a-f0-9]{64}$/.test(revision)))
      throw fail("Choose a valid textbook chapter.");
    let index = load(book, revision);
    if (!index && revision) {
      const current = load(book);
      if (current?.sha256 === revision) index = current;
    }
    if (!index)
      throw fail(
        "This textbook edition is not indexed yet. Import and verify its pages before starting a lesson.",
        503,
      );
    return { book, index };
  }
  function context(
    bookId,
    chapterIndex,
    query = "",
    { revision, focusPages = [], preferFocus = false, exactPages } = {},
  ) {
    const { book, index } = get(bookId, revision);
    const chapter = index.chapters[chapterIndex];
    if (!Number.isInteger(chapterIndex) || !chapter)
      throw fail("Choose a valid textbook chapter.");
    if (chapter.ready === false)
      throw fail(
        "This chapter needs a text-quality review before AI teaching. You can read its PDF meanwhile.",
        503,
      );
    const tokens = words(query).slice(0, 36);
    const results = tokens.length
      ? index.search
          .prepare(
            "SELECT text,page,bm25(passages) AS rank FROM passages WHERE passages MATCH ? AND chapter=? ORDER BY rank LIMIT 6",
          )
          .all(
            tokens.map((t) => '"' + t.replaceAll('"', "") + '"').join(" OR "),
            chapterIndex,
          )
      : [];
    const selected = [];
    const add = (page) => {
      if (
        !page ||
        selected.some((p) => p.page === page) ||
        page < chapter.pdfPage ||
        page > chapter.endPage
      )
        return;
      const content = index.pages.find((p) => p.page === page);
      if (content?.text?.trim()) selected.push(content);
    };
    if (preferFocus)
      focusPages.slice(0, 3).forEach((page) => {
        add(page);
        add(page + 1);
      });
    add(chapter.pdfPage);
    // A definition may continue onto the next page; isolated keyword hits lose it.
    results.slice(0, 3).forEach((p) => {
      add(p.page);
      add(p.page + 1);
    });
    if (!results.length) focusPages.slice(-2).forEach(add);
    add(chapter.pdfPage);
    if (!results.length || selected.length < 2) add(chapter.pdfPage + 1);
    if (exactPages) {
      if (
        !Array.isArray(exactPages) ||
        !exactPages.length ||
        exactPages.length > 4 ||
        exactPages.some(
          (p) =>
            !Number.isInteger(p) || p < chapter.pdfPage || p > chapter.endPage,
        )
      )
        throw fail("Choose valid subtopic pages.");
      selected.length = 0;
      exactPages.forEach(add);
      if (selected.length !== new Set(exactPages).size)
        throw fail("Subtopic pages need a text review.", 503);
    }
    const passages = selected
      .slice(0, 6)
      .sort((a, b) => a.page - b.page)
      .map((p) => ({
        page: p.page,
        printedPage:
          typeof chapter.printedPage === "number"
            ? chapter.printedPage + p.page - chapter.pdfPage
            : null,
        text: exactPages ? p.text : p.text.slice(0, 6200),
      }));
    if (!passages.length)
      throw fail("No readable text was found for this chapter.", 503);
    return {
      bookId,
      revision: index.sha256,
      title: book.title,
      subject: book.subject,
      tutorId: book.tutorId,
      board: book.board,
      grade: book.grade,
      medium: book.medium || "English",
      edition: index.edition || book.edition || "Edition recorded in PDF",
      chapter: chapter.title,
      chapterId: chapter.id,
      chapterIndex,
      pageNumbers: passages.map((p) => p.page),
      documentUrl: `/api/books/${bookId}/document?revision=${index.sha256}`,
      sourceUrl: book.sourceUrl,
      passages,
      evidence: passages.flatMap((p) => {
        const chunks = p.text.match(/[\s\S]{1,140}(?:\s|$)/g) || [p.text];
        return chunks
          .map((text, i) => ({
            id: `p${p.page}-s${i + 1}`,
            page: p.page,
            quote: text.trim().split(/\s+/u).slice(0, 12).join(" "),
          }))
          .filter((e) => normalizeEvidence(e.quote).length >= 8);
      }),
      text: passages
        .map(
          (p) =>
            `[PDF page ${p.page}${p.printedPage !== null ? `; printed page ${p.printedPage}` : ""}]\n${p.text}`,
        )
        .join("\n\n"),
    };
  }
  return {
    get catalog() {
      return [...registered.values()]
        .filter((b) => existsSync(b.filePath))
        .map(({ filePath, file, collectionFile, ...book }) => {
          const index = load(registered.get(book.id));
          const chapters =
            index?.chapters ||
            (book.chapters || []).map((chapter, i) =>
              typeof chapter === "string"
                ? { title: chapter, pdfPage: book.chapterPages?.[i] }
                : chapter,
            );
          return {
            ...book,
            revision: index?.sha256,
            edition: index?.edition,
            chapters: chapters.map((c) => c.title),
            chapterDetails: chapters.map((c) => ({
              ...c,
              ready: !!index && c.ready !== false,
            })),
            document: {
              url: `/api/books/${book.id}/document${index ? `?revision=${index.sha256}` : ""}`,
              chapterPages: chapters.map((c) => c.pdfPage),
              pageCount: index?.pages.length || book.pageCount || 0,
              indexed: !!index,
              ready: !!index?.chapters.some((c) => c.ready !== false),
            },
          };
        });
    },
    context,
    inventory(bookId, chapterIndex, revision) {
      const { book, index } = get(bookId, revision);
      const chapter = index.chapters[chapterIndex];
      if (
        !Number.isInteger(chapterIndex) ||
        !chapter ||
        chapter.ready === false
      )
        throw fail("This chapter needs a text-quality review.", 503);
      const passages = index.pages
        .filter((p) => p.page >= chapter.pdfPage && p.page <= chapter.endPage)
        .map((p) => ({ page: p.page, text: p.text || "" }));
      if (
        passages.length !== chapter.endPage - chapter.pdfPage + 1 ||
        passages.some((p) => p.text.trim().length < 30)
      )
        throw fail(
          "Some chapter pages need a text-quality review before complete teaching.",
          503,
        );
      return {
        bookId,
        revision: index.sha256,
        chapterId: chapter.id,
        chapterIndex,
        title: chapter.title,
        subject: book.subject,
        passages,
      };
    },
    pageInfo(bookId, chapterIndex, page, revision) {
      const { book, index } = get(bookId, revision);
      const chapter = index.chapters[chapterIndex];
      if (
        !Number.isInteger(chapterIndex) ||
        !chapter ||
        !Number.isInteger(page) ||
        page < chapter.pdfPage ||
        page > chapter.endPage
      )
        throw fail("Choose a valid page in this textbook chapter.");
      return { bookId: book.id, revision: index.sha256, page, file: index.pdf };
    },
    file(bookId, revision) {
      try {
        const book = registered.get(bookId);
        return revision
          ? get(bookId, revision).index.pdf
          : book && existsSync(book.filePath)
            ? book.filePath
            : null;
      } catch {
        return null;
      }
    },
    close() {
      for (const item of cache.values()) item.value.search.close();
      cache.clear();
    },
  };
}
