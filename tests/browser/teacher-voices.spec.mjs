import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.route("**/api/lessons/*/scene-speech", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Test device voice fallback" },
    }),
  );
});

import { login as sharedLogin } from "./helpers.mjs";
const login = (page, request, email) =>
  sharedLogin(page, request, email.toLowerCase());

test("device read-aloud selects male Dev, switches Hindi pronunciation mid-lesson, and selects female Pooja", async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    window.__spoken = [];
    const voices = [
      { name: "British male", lang: "en-GB", voiceURI: "british" },
      { name: "Microsoft Neerja", lang: "en-IN", voiceURI: "neerja" },
      { name: "Microsoft Ravi", lang: "en-IN", voiceURI: "ravi" },
      { name: "Microsoft Kalpana", lang: "hi-IN", voiceURI: "kalpana" },
      { name: "Microsoft Madhur", lang: "hi-IN", voiceURI: "madhur" },
    ];
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => voices,
        cancel() {},
        pause() {},
        resume() {},
        speak(u) {
          window.__spoken.push({
            voice: u.voice.name,
            lang: u.lang,
            text: u.text,
          });
          u.onstart?.();
          u.onend?.();
        },
      },
    });
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
  });
  const email = "teacher-voices@example.test";
  await login(page, request, email);
  const { lesson } = await (
    await page.request.post("/api/lessons", {
      data: {
        topic: "Voice selection",
        tutor: "dev",
        language: "English",
        bookId: "mathematics-2-maharashtra-9",
        chapterIndex: 6,
      },
    })
  ).json();
  await page.goto("/live-class/" + lesson.id);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__spoken.at(-1)?.voice))
    .toBe("Microsoft Ravi");

  await page.route("**/api/lessons/*/turn", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const scene of data.board.sequence.scenes)
      scene.narration = "अब हम बिंदु के निर्देशांक समझते हैं।";
    await route.fulfill({
      response,
      json: { ...data, speech: "अब हम बिंदु के निर्देशांक समझते हैं।" },
    });
  });
  await page.getByLabel("Type your doubt").fill("हिंदी में समझाओ");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__spoken.at(-1)))
    .toEqual({
      voice: "Microsoft Madhur",
      lang: "hi-IN",
      text: "अब हम बिंदु के निर्देशांक समझते हैं।",
    });

  const { lesson: pooja } = await (
    await page.request.post("/api/lessons", {
      data: {
        topic: "Science voices",
        tutor: "pooja",
        language: "Hindi",
        bookId: "science-maharashtra-9",
        chapterIndex: 0,
      },
    })
  ).json();
  await page.goto("/live-class/" + pooja.id);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__spoken.at(-1)?.voice))
    .toBe("Microsoft Kalpana");
});

for (const scenario of [
  "no Indian voice",
  "empty voice list",
  "delayed voice list",
]) {
  test(`read-aloud remains available with ${scenario} and can be replayed after a playback error`, async ({
    page,
    request,
  }) => {
    await page.addInitScript((scenario) => {
      const listeners = new Set();
      const state = (window.__speechRegression = {
        spoken: [],
        failNext: false,
        ready: false,
        waiting: false,
        resumes: 0,
      });
      const voices =
        scenario === "no Indian voice"
          ? [{ name: "British male", lang: "en-GB", voiceURI: "british" }]
          : [{ name: "Microsoft Ravi", lang: "en-IN", voiceURI: "ravi" }];
      state.release = () => {
        state.ready = true;
        listeners.forEach((f) => f());
      };
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () =>
            scenario === "empty voice list" ||
            (scenario === "delayed voice list" && !state.ready)
              ? []
              : voices,
          addEventListener(_type, listener) {
            state.waiting = true;
            listeners.add(listener);
          },
          removeEventListener(_type, listener) {
            listeners.delete(listener);
          },
          cancel() {},
          pause() {},
          resume() {
            state.resumes++;
          },
          speak(u) {
            state.spoken.push({
              voice: u.voice?.name || "browser default",
              lang: u.lang,
              text: u.text,
            });
            if (state.failNext) {
              state.failNext = false;
              u.onerror?.({ error: "not-allowed" });
            } else {
              u.onstart?.();
              u.onend?.();
            }
          },
        },
      });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    }, scenario);
    await login(page, request, `${scenario.replaceAll(" ", "-")}@example.test`);
    const { lesson } = await (
      await page.request.post("/api/lessons", {
        data: {
          topic: "Audible teaching",
          tutor: "dev",
          language: "English",
          bookId: "mathematics-2-maharashtra-9",
          chapterIndex: 6,
        },
      })
    ).json();
    await page.goto("/live-class/" + lesson.id);
    await page.getByRole("button", { name: "Begin lesson" }).click();
    if (scenario === "delayed voice list") {
      await expect
        .poll(() => page.evaluate(() => window.__speechRegression.waiting))
        .toBe(true);
      await page.evaluate(() => window.__speechRegression.release());
    }
    const expectedVoice =
      scenario === "no Indian voice"
        ? "British male"
        : scenario === "empty voice list"
          ? "browser default"
          : "Microsoft Ravi";
    await expect
      .poll(() =>
        page.evaluate(() => window.__speechRegression.spoken.at(-1)?.voice),
      )
      .toBe(expectedVoice);
    expect(
      await page.evaluate(
        () => window.__speechRegression.spoken.at(-1).text.length,
      ),
    ).toBeGreaterThan(0);
    await expect(page.locator(".scene-mode")).toContainText("Your turn");
    await page.evaluate(() => {
      window.__speechRegression.failNext = true;
    });
    await page
      .getByRole("button", { name: "Play tutor audio", exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Audio stopped." }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Play tutor audio", exact: true })
      .click();
    await expect
      .poll(() => page.evaluate(() => window.__speechRegression.spoken.length))
      .toBe(4);
    await expect(
      page.getByRole("status").filter({ hasText: "Audio stopped." }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => window.__speechRegression.resumes),
    ).toBeGreaterThanOrEqual(3);
  });
}
