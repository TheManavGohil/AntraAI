import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
export function configureRuntime() {
  const root = process.env.DATA_ROOT;
  if (root) {
    const marker = resolve(root, ".antraai-data");
    if (
      !existsSync(marker) ||
      readFileSync(marker, "utf8").trim() !== "antraai-data-v1"
    )
      throw new Error(
        "Persistent data mount is absent or uninitialized. Run deployment init first.",
      );
    for (const [key, path] of Object.entries({
      BOOKS_DIR: "objects/books",
      BOOK_INDEX_DIR: "objects/indexes",
      CHAPTER_MEDIA_DIR: "objects/media",
      VISUAL_ASSET_DIR: "objects/visual-assets",
      OCR_CACHE_DIR: "objects/ocr",
      OCR_MODEL_CACHE_DIR: "cache/ocr-models",
      CHAPTER_REVIEW_DIR: "objects/reviews",
      BOOK_PAGE_CACHE_DIR: "cache/book-pages",
    }))
      process.env[key] ||= resolve(root, path);
  }
  if (process.env.NODE_ENV === "production") {
    if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32)
      throw new Error(
        "Set a production AUTH_SECRET of at least 32 characters.",
      );
    const origin = new URL(process.env.APP_ORIGIN || "");
    if (
      origin.protocol !== "https:" ||
      origin.origin !== process.env.APP_ORIGIN
    )
      throw new Error(
        "Production APP_ORIGIN must be an HTTPS origin without a path or trailing slash.",
      );
    if (!process.env.DATABASE_URL?.startsWith("postgres"))
      throw new Error("Production requires DATABASE_URL for PostgreSQL.");
  }
}
