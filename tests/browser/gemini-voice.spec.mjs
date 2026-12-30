import { test, expect } from "@playwright/test";
import {
  login,
  createLesson,
  installRecognition,
  installAudioMeter,
} from "./helpers.mjs";

test("microphone questions use server textbook turns, persist one answer, and release the microphone", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installRecognition(page);
  await installAudioMeter(page);
  await login(page, request, "grounded-voice@example.test");
  const lesson = await createLesson(page);
  await page.goto("/live-class/" + lesson.id);
  await page.getByRole("button", { name: "Class controls" }).click();
  await page.getByRole("button", { name: "Connect microphone" }).click();
  await expect(
    page.getByRole("button", { name: "Disconnect voice" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("heading", { name: "The Cartesian Plane" }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__audioOutput.level()))
    .toBeGreaterThan(0.1);
  await expect
    .poll(() => page.evaluate(() => !!window.__microphone.active), {
      timeout: 12000,
    })
    .toBe(true);
  await page.evaluate(() => window.__microphone.say("Explain the origin"));
  await expect(
    page.getByRole("heading", { name: "Understanding quadrants" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/lessons/" + lesson.id);
      return (await r.json()).turns.length;
    })
    .toBe(4);
  await page.getByRole("button", { name: /PDF/ }).first().click();
  await expect(page.getByTitle("Textbook source page")).toHaveAttribute(
    "src",
    /revision=[a-f0-9]{64}#page=/,
  );
  await page.getByRole("button", { name: "Close textbook sources" }).click();
  await page.getByRole("button", { name: "Resume class", exact: true }).click();
  await page.getByRole("button", { name: "Pause class", exact: true }).click();
  expect(await page.evaluate(() => window.__microphone.track.enabled)).toBe(
    false,
  );
  await page.getByRole("button", { name: "Resume class", exact: true }).click();
  expect(await page.evaluate(() => window.__microphone.track.enabled)).toBe(
    true,
  );
  await page.getByRole("button", { name: "Class controls" }).click();
  await page.getByRole("button", { name: "Disconnect voice" }).click();
  expect(await page.evaluate(() => window.__microphone.track.stopped)).toBe(
    true,
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Understanding quadrants" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Conversation history" }).click();
  await expect(page.locator(".conversation")).toContainText(
    "Explain the origin",
  );
  expect(errors).toEqual([]);
});
