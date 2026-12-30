import { test, expect } from "@playwright/test";

import { login } from "./helpers.mjs";

test("sign in, teach, persist notes and conversation, resume and complete a class", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, request, "classroom@example.test");
  await page.goto("/subjects/mathematics-2-maharashtra-9/chapters/6");
  await page.screenshot({
    path: "test-results/home-desktop.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Learn with teacher", exact: true })
    .click();
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause class", exact: true }).click();
  await page.getByRole("button", { name: "Resume class", exact: true }).click();
  await page.getByRole("button", { name: "Mute tutor", exact: true }).click();
  await page.getByRole("button", { name: "Next scene", exact: true }).click();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.getByText("That’s right!", { exact: false })).toBeVisible();
  await page
    .getByRole("button", { name: "Open notes, conversation and AI tools" })
    .click();
  await page
    .getByLabel("Write a sticky note")
    .fill("Remember: x comes before y.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.locator(".sticky")).toContainText("x comes before y");
  await page.screenshot({
    path: "test-results/classroom-desktop.png",
    fullPage: true,
  });
  await page.getByLabel("Type your doubt").fill("Explain quadrants");
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByRole("heading", { name: "Understanding quadrants" }),
  ).toBeVisible();
  const lessonUrl = page.url();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Understanding quadrants" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Open notes, conversation and AI tools" })
    .click();
  await expect(page.locator(".sticky")).toContainText("x comes before y");
  await page.getByRole("button", { name: "Conversation", exact: true }).click();
  await expect(page.locator(".conversation")).toContainText(
    "Explain quadrants",
  );
  await page.getByRole("button", { name: "Leave lesson" }).click();
  await page.getByRole("button", { name: "Save and leave" }).click();
  await page.goto(lessonUrl);
  await page.getByRole("button", { name: "Leave lesson" }).click();
  await page.getByRole("button", { name: "Mark complete and finish" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await expect(page.getByText("20", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("generate and grade a quiz, save results, and navigate on mobile", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, request, "mobile@example.test");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/home-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Practice", exact: true })
    .click();
  await page.getByRole("link", { name: "Study tools", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Study Tools", exact: true }),
  ).toBeVisible();
  await page.goto("/tools?tool=quiz");
  await page.getByLabel("Topic or chapter").fill("Coordinate Geometry");
  await page.getByRole("button", { name: /Create Quiz/i }).click();
  await expect(page).toHaveURL(/\/resources\//);
  const questions = page.getByRole("group");
  await questions.nth(0).getByRole("radio").nth(0).check();
  await questions.nth(1).getByRole("radio").nth(1).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(
    page.getByRole("heading", { name: "You scored 2 / 2" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "You scored 2 / 2" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Submit answers" }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Notebook", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Coordinate Geometry" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("read the supplied textbook, switch chapters, and create a resource with page citations", async ({
  page,
  request,
}) => {
  await login(page, request, "textbook@example.test");
  await page.goto("/learn/books/science-maharashtra-9");
  await expect(
    page.getByRole("heading", { name: "Science and Technology" }).last(),
  ).toBeVisible();
  await expect(
    page.getByText("Maharashtra State Board · 228 PDF pages"),
  ).toBeVisible();
  await expect(
    page.getByTitle("Science and Technology PDF reader"),
  ).toHaveAttribute("src", /page=11$/);
  await page
    .getByRole("button", { name: "3. Current Electricity", exact: true })
    .click();
  await expect(
    page.getByTitle("Science and Technology PDF reader"),
  ).toHaveAttribute("src", /page=40$/);
  const pdf = await page.request.get(
    "/api/books/science-maharashtra-9/document",
    { headers: { Range: "bytes=0-7" } },
  );
  expect(pdf.status()).toBe(206);
  expect((await pdf.body()).toString()).toMatch(/^%PDF/);
  await page.getByRole("button", { name: "Create reading notes" }).click();
  await expect(
    page.getByText("References only this textbook chapter.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create Summarizer" }).click();
  await expect(page).toHaveURL(/\/resources\//);
  await expect(page.locator(".notice")).toContainText("Current Electricity");
  await page.getByRole("link", { name: "Read chapter", exact: true }).click();
  await expect(
    page.getByTitle("Science and Technology PDF reader"),
  ).toHaveAttribute("src", /page=40$/);
});
