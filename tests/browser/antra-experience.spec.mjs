import { test, expect } from "@playwright/test";
import { login, createLesson } from "./helpers.mjs";

async function firstLogin(page, request, email) {
  await page.goto("/");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const { code } = await (
    await request.get("/__test/otp", { params: { email } })
  ).json();
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByLabel("Preferred name")).toBeVisible();
}

test("first login saves setup and subject choices; the guide completes, stays dismissed, and replays accessibly", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await firstLogin(page, request, "antra-first-login@example.test");
  await page.getByLabel("Preferred name").fill("Maya");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Science", { exact: true }).selectOption("Hindi");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Science", exact: true }).click();
  await page
    .getByRole("button", { name: "Open my study space", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Your next little breakthrough." }),
  ).toBeVisible();
  const guide = page.getByRole("dialog", { name: "Welcome to AntraAI" });
  await expect(guide).toBeVisible();
  await guide.getByRole("button", { name: "Show me around" }).click();
  await expect(page.getByRole("dialog")).toHaveAttribute(
    "aria-describedby",
    "tour-description",
  );
  await expect(page.locator(".tour-spotlight")).toBeVisible();
  for (let i = 0; i < 3; i++)
    await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Got it", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/experience")).json()).tours.home
          .status,
    )
    .toBe("completed");
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Your next little breakthrough." }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/subjects/science-maharashtra-9/chapters/0");
  await expect(page.getByLabel("Explanation language")).toHaveValue("Hindi");
  await page.getByRole("button", { name: "Help and application tour" }).click();
  await page.getByRole("button", { name: "Replay app tour" }).click();
  await expect(
    page.getByRole("dialog", { name: "Welcome to AntraAI" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/experience")).json()).tours.home
          .status,
    )
    .toBe("skipped");
  expect(errors).toEqual([]);
});

test("mobile chapter navigation is usable, records honest availability and resumes a saved class", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, request, "antra-mobile-navigation@example.test");
  const navigation = page.getByRole("navigation", {
    name: "Mobile navigation",
  });
  await expect(navigation.getByRole("link")).toHaveCount(5);
  await page
    .locator(".subject-tile")
    .filter({ hasText: "Mathematics" })
    .click();
  await page.getByLabel("Textbook").selectOption("mathematics-2-maharashtra-9");
  await page.getByLabel("Search chapters").fill("Co-ordinate");
  await page.getByRole("link", { name: /Co-ordinate Geometry/ }).click();
  await expect(
    page.getByRole("heading", { name: "Co-ordinate Geometry", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Watch lectures", exact: true }).click();
  await expect(
    page.getByText("This chapter’s recording isn’t ready yet.", {
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Learn with teacher", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Learn with teacher", exact: true })
    .click();
  await expect(page).toHaveURL(/\/live-class\//);
  const url = page.url();
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Leave lesson", exact: true }).click();
  await page
    .getByRole("button", { name: "Save and leave", exact: true })
    .click();
  await page.goto("/");
  await page.getByRole("link", { name: "Resume lesson", exact: true }).click();
  await expect(page).toHaveURL(url);
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("classroom guide pauses teaching, Escape closes it, and note/question drafts survive reload", async ({
  page,
  request,
}) => {
  await login(page, request, "antra-classroom-guide@example.test");
  const lesson = await createLesson(page);
  const experience = await (await page.request.get("/api/experience")).json();
  await page.request.put("/api/experience/tours/classroom", {
    data: {
      revision: experience.tours.classroom.revision,
      status: "in_progress",
      step: 0,
      restart: true,
    },
  });
  let teachingRequests = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/turn")) teachingRequests++;
  });
  await page.goto(`/live-class/${lesson.id}`);
  await expect(
    page.getByRole("dialog", { name: "Welcome to AntraAI" }),
  ).toBeVisible();
  expect(teachingRequests).toBe(0);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await page.getByRole("button", { name: "Begin lesson", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Type your doubt").fill("Why do we write x first?");
  await page
    .getByRole("button", { name: "Open notes, conversation and AI tools" })
    .click();
  await page
    .getByLabel("Write a sticky note")
    .fill("Check these two coordinates again.");
  await page.reload();
  await expect(page.getByLabel("Type your doubt")).toHaveValue(
    "Why do we write x first?",
  );
  await page
    .getByRole("button", { name: "Open notes, conversation and AI tools" })
    .click();
  await expect(page.getByLabel("Write a sticky note")).toHaveValue(
    "Check these two coordinates again.",
  );
  await page.getByRole("button", { name: "Close classroom panel" }).click();
  await page.getByRole("button", { name: "Classroom tour" }).click();
  await page.getByRole("button", { name: "Show me around" }).click();
  await expect(
    page.getByRole("heading", { name: "Your chapter, one topic at a time" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Type your doubt")).toHaveValue(
    "Why do we write x first?",
  );
  await expect(
    page.getByRole("button", { name: "Play teaching", exact: true }),
  ).toBeVisible();
});

test("app locale is saved independently from subject explanation defaults", async ({
  page,
  request,
}) => {
  await firstLogin(page, request, "antra-language-setup@example.test");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("App language").selectOption("mr");
  await page.getByRole("button", { name: "पुढे", exact: true }).click();
  await page
    .getByRole("button", { name: "माझी अभ्यासाची जागा उघडा", exact: true })
    .click();
  await page.getByRole("button", { name: "आत्ता वगळा", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "विषय", exact: true }),
  ).toBeVisible();
  await page.goto("/subjects/hindi-maharashtra-9/chapters/0");
  await expect(page.getByLabel("Explanation language")).toHaveValue("Hindi");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
});

test("notebook keeps its filters when returning from a lesson and confirms note deletion", async ({
  page,
  request,
}) => {
  await login(page, request, "antra-notebook-flow@example.test");
  const lesson = await createLesson(page);
  const saved = await page.request.post("/api/bookmarks", {
    data: {
      lessonId: lesson.id,
      title: "Coordinates reminder",
      content: "Compare the two coordinates before solving.",
      kind: "remember",
    },
  });
  expect(saved.status()).toBe(201);
  await page.goto("/notebook");
  await page.getByLabel("Subject", { exact: true }).selectOption("Mathematics");
  await page.getByRole("button", { name: "Remember", exact: true }).click();
  await page.getByLabel("Search saved work").fill("reminder");
  await expect(
    page.getByRole("heading", { name: "Coordinates reminder", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to lesson", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Begin lesson", exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(
    "Mathematics",
  );
  await expect(page.getByLabel("Search saved work")).toHaveValue("reminder");
  await page
    .getByRole("button", { name: "Delete Coordinates reminder", exact: true })
    .click();
  await page.getByRole("button", { name: "Keep note", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Coordinates reminder", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete Coordinates reminder", exact: true })
    .click();
  await page.getByRole("button", { name: "Delete note", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Coordinates reminder", exact: true }),
  ).toHaveCount(0);
});
