import { test, expect } from "@playwright/test";
import { login, createLesson, installAudioMeter } from "./helpers.mjs";

test("saved teacher speech reaches real browser audio output, stops on mute, and replays", async ({
  page,
  request,
}) => {
  await installAudioMeter(page);
  await login(page, request, "audio-output@example.test");
  const lesson = await createLesson(page);
  await page.goto("/live-class/" + lesson.id);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.context?.state))
    .toBe("running");
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeGreaterThan(0.1);
  await page.getByRole("button", { name: "Mute tutor", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeLessThan(0.001);
  await page
    .getByRole("button", { name: "Play tutor audio", exact: true })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeGreaterThan(0.1);
  const turn = await (
    await page.request.get("/api/lessons/" + lesson.id)
  ).json();
  expect(turn.turns.filter((t) => t.role === "assistant")).toHaveLength(1);
});
