import { test, expect } from "@playwright/test";
import { login, createLesson, installRecognition } from "./helpers.mjs";

test.beforeEach(async ({ request }) => {
  await request.post("/__test/chapters/enable");
});
test.afterEach(async ({ request }) => {
  await request.post("/__test/chapters/disable");
});

test("a complete chapter keeps its playlist and position while a doubt is answered and restored", async ({
  page,
  request,
}) => {
  await login(page, request, "chapter-browser@example.test");
  const lesson = await createLesson(page);
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(page.getByText("Topic 1 of 3", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Pause teaching", exact: true })
    .click();
  await page.getByRole("button", { name: "Next scene", exact: true }).click();
  await expect(page.getByText("Scene 2 of 6", { exact: true })).toBeVisible();
  await page
    .getByLabel("Type your doubt")
    .fill("Why does this step follow the first one?");
  await page
    .getByRole("button", { name: "Send question", exact: true })
    .click();
  await expect(
    page.getByText("Doubt explanation · Lesson paused", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Answer to your doubt" }),
  ).toContainText("Understanding quadrants");
  await expect(page.getByText("Scene 2 of 6", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Doubt explanation · Lesson paused", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Scene 2 of 6", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Resume lesson", exact: true })
    .click();
  await expect(
    page.getByText("Doubt explanation · Lesson paused", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Scene 2 of 6", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next topic", exact: true }).click();
  await expect(page.getByText("Topic 2 of 3", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible();
  await page
    .getByLabel("Explanation language", { exact: true })
    .selectOption("Hindi");
  await expect(page).not.toHaveURL(new RegExp(`/live-class/${lesson.id}$`));
  await expect(
    page.getByLabel("Explanation language", { exact: true }),
  ).toHaveValue("Hindi");
  await expect(page.getByText("Topic 2 of 3", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible();
  const original = await (
    await page.request.get(`/api/lessons/${lesson.id}`)
  ).json();
  expect(original.lesson.language).toBe("English");
});

test("subject language defaults and the classroom selector apply to Hindi, Marathi and other subjects", async ({
  page,
  request,
}) => {
  await login(page, request, "subject-default-browser@example.test");
  await page.goto("/subjects/hindi-maharashtra-9/chapters/0");
  await expect(page.getByLabel("Explanation language")).toHaveValue("Hindi");
  await page.getByLabel("Explanation language").selectOption("English");
  await page.goto("/subjects/marathi-maharashtra-9/chapters/0");
  await expect(page.getByLabel("Explanation language")).toHaveValue("Marathi");
  await page.goto("/subjects/science-maharashtra-9/chapters/0");
  await expect(page.getByLabel("Explanation language")).toHaveValue("English");
  await page.goto("/subjects/hindi-maharashtra-9/chapters/0");
  await page
    .getByRole("button", { name: "Learn with teacher", exact: true })
    .click();
  await expect(page.getByLabel("Explanation language")).toHaveValue("Hindi");
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  const id = new URL(page.url()).pathname.split("/").at(-1);
  const hindi = await (await page.request.get(`/api/lessons/${id}`)).json();
  expect(hindi.lesson.language).toBe("Hindi");
  expect(hindi.turns[0].board.sequence.scenes[0].narration).toContain("अब हम");
  await page.getByLabel("Explanation language").selectOption("English");
  await expect(page).not.toHaveURL(new RegExp(`/live-class/${id}$`));
  await expect(page.getByLabel("Explanation language")).toHaveValue("English");
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  const next = new URL(page.url()).pathname.split("/").at(-1);
  const english = await (await page.request.get(`/api/lessons/${next}`)).json();
  expect(english.turns[0].board.sequence.scenes[0].narration).toContain(
    "We can understand",
  );
});

test("mobile literary teaching uses a language visual and explicit topics without scrolling the board", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, request, "chapter-marathi-browser@example.test");
  const response = await page.request.post("/api/lessons", {
    data: {
      topic: "सर्वात्मका शिवसुंदरा",
      tutor: "meera",
      language: "Marathi",
      bookId: "marathi-maharashtra-9",
      chapterIndex: 0,
    },
  });
  const { lesson } = await response.json();
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(page.locator(".catalog-vocabulary")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible();
  const bounds = await page
    .locator(".whiteboard")
    .evaluate((el) => ({ height: el.clientHeight, scroll: el.scrollHeight }));
  expect(bounds.scroll).toBeLessThanOrEqual(bounds.height + 3);
  await expect(
    page.getByRole("button", { name: "Next scene", exact: true }),
  ).toBeInViewport();
  await expect(page.getByLabel("Type your doubt")).toBeInViewport();
  await expect(page.getByLabel("Explanation language")).toBeInViewport();
  await page.getByRole("button", { name: "Topic 1 of 1", exact: true }).click();
  await expect(
    page.getByRole("navigation", { name: "Chapter topics" }),
  ).toBeVisible();
});

test("recorded lectures have their own dashboard entry and honest unpublished state", async ({
  page,
  request,
}) => {
  await login(page, request, "recording-library-browser@example.test");
  await page
    .getByRole("link", { name: /Recorded lectures Chapter playlists/ })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "No published lectures for this selection yet",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByLabel("Explanation language").selectOption("Marathi");
  await expect(
    page.getByRole("link", { name: "Choose a chapter", exact: true }),
  ).toBeVisible();
});

test("a spoken doubt pauses the chapter and returns to the same scene", async ({
  page,
  request,
}) => {
  await installRecognition(page);
  await login(page, request, "chapter-voice-browser@example.test");
  const lesson = await createLesson(page);
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  await page
    .getByRole("button", { name: "Class controls", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Connect microphone", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Disconnect voice", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => !!window.__microphone.active))
    .toBe(true);
  await page.evaluate(() =>
    window.__microphone.say("Can you explain this step with an example?"),
  );
  await expect(
    page.getByText("Doubt explanation · Lesson paused", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Resume lesson", exact: true })
    .click();
  await expect(
    page.getByText("Doubt explanation · Lesson paused", { exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("Topic 1 of 3", { exact: true })).toBeVisible();
});

test("a failed next topic stops automatic retries", async ({
  page,
  request,
}) => {
  await login(page, request, "chapter-failure-browser@example.test");
  const lesson = await createLesson(page);
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(page.getByText("Scene 1 of 6", { exact: true })).toBeVisible({
    timeout: 15000,
  });
  let attempts = 0;
  await page.route("**/api/lessons/*/chapter/topics/*", (route) => {
    attempts++;
    return route.fulfill({
      status: 422,
      json: { error: "This topic needs revision. Choose it again to retry." },
    });
  });
  for (let i = 0; i < 5; i++)
    await page.getByRole("button", { name: "Next scene", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "This topic needs revision",
    { timeout: 12000 },
  );
  // Observe more than two automatic transition windows; no unbounded API loop.
  await page.waitForTimeout(3600);
  expect(attempts).toBe(1);
});
