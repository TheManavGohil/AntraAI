import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { login } from "./helpers.mjs";

test("core study screens and tour have accessible labels, contrast and keyboard focus", async ({
  page,
  request,
}) => {
  test.setTimeout(90000);
  const failures = [];
  async function scan(name) {
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    for (const v of result.violations)
      failures.push({
        screen: name,
        id: v.id,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      });
  }
  await page.goto("/");
  await scan("login");
  await login(page, request, "antra-a11y-regression@example.test");
  await scan("home");
  for (const [path, name, heading] of [
    ["/subjects", "subjects", "Subjects"],
    ["/subjects?subject=Mathematics", "chapter list", "Mathematics"],
    ["/subjects/science-maharashtra-9/chapters/0", "chapter", "Laws of Motion"],
    ["/notebook", "notebook", "Notebook"],
    ["/progress", "progress", "Progress"],
    ["/practice", "practice", "Practice"],
    ["/recordings", "recordings", "Recorded lectures"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    await scan(name);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/subjects/science-maharashtra-9/chapters/0");
  await expect(
    page.getByRole("button", { name: "Learn with teacher", exact: true }),
  ).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await scan("mobile chapter");
  await page.getByRole("button", { name: "Help and application tour" }).click();
  await page.getByRole("button", { name: "Replay app tour" }).click();
  await expect(
    page.getByRole("dialog", { name: "Welcome to AntraAI" }),
  ).toBeVisible();
  await scan("tour welcome");
  await page.getByRole("button", { name: "Show me around" }).click();
  await expect(
    page.getByRole("dialog", { name: "Subjects", exact: true }),
  ).toBeVisible();
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        document.querySelector("dialog[open]").contains(document.activeElement),
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/subjects");
  await expect(
    page.getByRole("heading", { name: "Subjects", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(failures, JSON.stringify(failures, null, 2)).toEqual([]);
});
