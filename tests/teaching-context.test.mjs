import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  teachingIntent,
  latestTeachingFocus,
} from "../server/teaching-context.mjs";
import { createBookLibrary } from "../server/books.mjs";
import { createBookPageRenderer } from "../server/book-page-images.mjs";

const request =
  "theoretical definitions used between weird so can you please provide some images and some diagrams and Real world examples so I can understand better";
test("presentation requests retain the last successful focus after a refusal, including retry and Indian languages", () => {
  assert.deepEqual(teachingIntent(request), {
    visuals: true,
    examples: true,
    followup: true,
  });
  assert.equal(teachingIntent("आकृती आणि उदाहरण द्या").visuals, true);
  assert.equal(teachingIntent("चित्र और उदाहरण से समझाओ").examples, true);
  assert.equal(
    teachingIntent("What is the capital of France?").followup,
    false,
  );
  const history = [
    {
      role: "assistant",
      board: JSON.stringify({
        title: "Cartesian Sign Conventions",
        summary: "Mirror sign rules",
        citations: [{ page: 135 }],
      }),
    },
    { role: "user", content: request },
    {
      role: "assistant",
      board: JSON.stringify({ supported: false, citations: [] }),
    },
  ];
  assert.equal(
    latestTeachingFocus(history).title,
    "Cartesian Sign Conventions",
  );
  assert.deepEqual(latestTeachingFocus(history).pageNumbers, [135]);
  assert.equal(teachingIntent("try again", history).visuals, true);
});
test("visual follow-up retains the active science page despite unrelated keyword hits and renders its pinned original", async () => {
  const library = createBookLibrary();
  const dir = mkdtempSync(join(tmpdir(), "yolearn-page-test-"));
  try {
    const source = library.context("science-maharashtra-9", 10, request, {
      focusPages: [135],
      preferFocus: true,
    });
    assert.ok(source.pageNumbers.includes(135));
    assert.match(
      source.passages.find((p) => p.page === 135).text,
      /Cartesian/i,
    );
    assert.ok(source.pageNumbers.every((p) => p >= 125 && p <= 137));
    assert.throws(
      () => library.pageInfo(source.bookId, 10, 1, source.revision),
      /valid page/,
    );
    assert.throws(
      () => library.pageInfo(source.bookId, 10, 135, "0".repeat(64)),
      /not indexed/,
    );
    const info = library.pageInfo(source.bookId, 10, 135, source.revision);
    const render = createBookPageRenderer({ cacheDir: dir });
    const [first, second] = await Promise.all([render(info), render(info)]);
    assert.equal(first, second);
    assert.equal(readFileSync(first).subarray(1, 4).toString(), "PNG");
    assert.equal(await render(info), first);
  } finally {
    library.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
