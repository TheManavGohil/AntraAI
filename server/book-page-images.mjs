import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, access, rename, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

const execute = promisify(execFile);
const exists = (path) =>
  access(path).then(
    () => true,
    () => false,
  );
export function createBookPageRenderer({
  cacheDir = process.env.BOOK_PAGE_CACHE_DIR || "data/book-pages",
  render = execute,
} = {}) {
  const pending = new Map();
  let active = 0;
  const queue = [];
  return async function pageImage({ bookId, revision, page, file }) {
    const folder = resolve(cacheDir, bookId, revision);
    const destination = resolve(folder, `${page}.png`);
    if (await exists(destination)) return destination;
    if (pending.has(destination)) return pending.get(destination);
    if (queue.length >= 12)
      throw Object.assign(
        new Error(
          "Textbook images are busy. Please open the PDF or try again shortly.",
        ),
        { status: 503 },
      );
    const task = (async () => {
      if (active >= 2) await new Promise((resolve) => queue.push(resolve));
      active++;
      const prefix = resolve(folder, `${page}-${randomUUID()}`);
      try {
        await mkdir(folder, { recursive: true });
        await render(
          "pdftoppm",
          [
            "-f",
            String(page),
            "-l",
            String(page),
            "-scale-to",
            "1400",
            "-singlefile",
            "-png",
            file,
            prefix,
          ],
          { timeout: 30000, maxBuffer: 1024 * 1024 },
        );
        await rename(prefix + ".png", destination);
        return destination;
      } catch {
        throw Object.assign(
          new Error(
            "The textbook image could not load. Open its PDF page instead.",
          ),
          { status: 503 },
        );
      } finally {
        await rm(prefix + ".png", { force: true });
        active--;
        queue.shift()?.();
        pending.delete(destination);
      }
    })();
    pending.set(destination, task);
    return task;
  };
}
