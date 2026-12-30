import { test, expect } from "@playwright/test";
import { login, createLesson } from "./helpers.mjs";

test("visual follow-ups display actual textbook images, keep diagrams after reload and fit mobile", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, request, "visuals-browser@example.test");
  const lesson = await createLesson(page);
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane" }),
  ).toBeVisible();
  await page
    .getByLabel("Type your doubt")
    .fill(
      "theoretical definitions used between weird so can you please provide some images and some diagrams and Real world examples so I can understand better",
    );
  await page.getByRole("button", { name: "Send question" }).click();
  await expect(
    page.getByRole("img", { name: /A point on a classroom map/ }),
  ).toBeVisible();
  await page
    .locator(".scene-utilities .source-citations button")
    .first()
    .click();
  const image = page.locator(".textbook-image img");
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((i) => i.complete && i.naturalWidth > 0))
    .toBe(true);
  await page.screenshot({
    path: "test-results/teaching-visuals-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Close textbook sources" }).click();
  await page.reload();
  await expect(
    page.getByRole("img", { name: /A point on a classroom map/ }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .locator(".scene-utilities .source-citations button")
    .first()
    .click();
  await image.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "test-results/teaching-visuals-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Open PDF page", exact: true })
    .click();
  await expect(page.getByTitle("Textbook source page")).toBeVisible();
  await page.getByRole("button", { name: "Close textbook sources" }).click();
  await page.route("**/pages/*/image?*", (r) =>
    r.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"error":"Unavailable"}',
    }),
  );
  await page.reload();
  await page
    .locator(".scene-utilities .source-citations button")
    .first()
    .click();
  await expect(
    page.getByRole("button", { name: "Image unavailable · Open PDF page" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
