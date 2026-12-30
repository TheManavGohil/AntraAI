import { test, expect } from "@playwright/test";
import { login, createLesson, installAudioMeter } from "./helpers.mjs";

test("fitted scenes pause drawing with audio, offer a reflection experiment, restore review position and grade attempts", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installAudioMeter(page);
  await login(page, request, "scene-player@example.test");
  const { lesson } = await (
    await page.request.post("/api/lessons", {
      data: {
        topic: "Reflection of Light",
        tutor: "pooja",
        language: "English",
        bookId: "science-maharashtra-9",
        chapterIndex: 10,
      },
    })
  ).json();
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeGreaterThan(0.1);
  await page
    .getByRole("button", { name: "Pause teaching", exact: true })
    .click();
  const before = await page
    .locator(".scene-diagram path[pathLength]")
    .first()
    .getAttribute("stroke-dashoffset");
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.context.state))
    .toBe("suspended");
  await page.waitForTimeout(250);
  expect(
    await page
      .locator(".scene-diagram path[pathLength]")
      .first()
      .getAttribute("stroke-dashoffset"),
  ).toBe(before);
  await page
    .getByRole("button", { name: "Play teaching", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeGreaterThan(0.1);
  await page.getByLabel("Angle of incidence", { exact: true }).fill("60");
  await expect(page.locator(".scene-diagram")).toContainText("r = 60°");
  const dimensions = await page
    .locator(".whiteboard")
    .evaluate((el) => ({
      height: el.clientHeight,
      scroll: el.scrollHeight,
      width: el.clientWidth,
      scrollWidth: el.scrollWidth,
    }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.height + 2);
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width + 2);
  await page.screenshot({
    path: "test-results/scene-player-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next scene", exact: true }).click();
  await expect(page.locator(".scene-count")).toHaveText("Scene 2 of 2");
  await page
    .getByRole("button", { name: "Previous scene", exact: true })
    .click();
  await expect(page.locator(".scene-mode")).toContainText("Reviewing");
  await expect
    .poll(async () => {
      const r = await page.request.get(`/api/lessons/${lesson.id}/teaching`);
      return (await r.json()).progress?.review_scene_id;
    })
    .toBe("scene-1");
  await page.reload();
  await expect(page.locator(".scene-count")).toHaveText("Scene 1 of 2");
  await expect(
    page.getByRole("button", { name: "Resume teaching", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Resume teaching", exact: true })
    .click();
  await expect(page.locator(".scene-count")).toHaveText("Scene 2 of 2");
  await page.getByRole("button", { name: "2", exact: true }).click();
  await expect(page.locator(".scene-feedback")).toContainText("first number");
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.locator(".scene-feedback")).toContainText("That’s right");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "test-results/scene-player-mobile.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    page.getByRole("button", { name: "Previous scene", exact: true }),
  ).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "3", exact: true }),
  ).toBeInViewport();
  await page.reload();
  await expect(page.locator(".scene-feedback")).toContainText("That’s right");
  expect(errors).toEqual([]);
});

test("preferences persist and mobile diagrams have explicit views rather than a scrolling board", async ({
  page,
  request,
}) => {
  await login(page, request, "scene-preferences@example.test");
  const lesson = await createLesson(page);
  await page.goto(`/live-class/${lesson.id}`);
  await page.getByRole("button", { name: "Class controls" }).click();
  await page.getByLabel("Teaching pace").selectOption("calm");
  await page.getByLabel("Example interests").fill("Cricket and cooking");
  await page.getByLabel("Show diagrams without drawing animation").check();
  await page.getByRole("button", { name: "Save teaching preferences" }).click();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await page.getByRole("button", { name: "Mute tutor", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Diagram", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Explanation", exact: true }).click();
  await expect(
    page.getByText("Follow the highlighted diagram.", { exact: true }),
  ).toBeInViewport();
  await page.reload();
  await page.getByRole("button", { name: "Class controls" }).click();
  await expect(page.getByLabel("Teaching pace")).toHaveValue("calm");
  await expect(page.getByLabel("Example interests")).toHaveValue(
    "Cricket and cooking",
  );
  await expect(
    page.getByLabel("Show diagrams without drawing animation"),
  ).toBeChecked();
  await page.getByRole("button", { name: "Reset preferences" }).click();
  await expect(page.getByLabel("Example interests")).toHaveValue("");
});
