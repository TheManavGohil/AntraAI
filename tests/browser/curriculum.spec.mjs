import { test, expect } from "@playwright/test";
import { login } from "./helpers.mjs";

test("Maharashtra Class 9 profile, additional subjects and mobile source reader stay scoped", async ({
  page,
  request,
}) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, request, "curriculum-browser@example.test");
  await page.goto("/profile/account");
  await expect(page.getByLabel("Board", { exact: true })).toHaveValue(
    "Maharashtra State Board",
  );
  expect(
    await page
      .getByLabel("Class", { exact: true })
      .locator("option")
      .allTextContents(),
  ).toEqual(["Class 9"]);
  await page.getByLabel("Explanation language").selectOption("Marathi");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toContainText("Profile updated");
  await page.goto("/learn/books");
  await expect(
    page.getByRole("heading", { name: "Additional subjects" }),
  ).toBeVisible();
  await page.goto("/learn/books/defence-maharashtra-9");
  await expect(page.getByTitle("Defence Studies PDF reader")).toHaveAttribute(
    "src",
    /page=12$/,
  );
  await page.getByRole("button", { name: "Live class", exact: true }).click();
  await expect(page).toHaveURL(/live-class/);
  await page.getByRole("button", { name: "Begin lesson" }).click();
  await expect(page.locator(".source-citations")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".source-citations button").first().click();
  await expect(page.getByTitle("Textbook source page")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Close textbook sources" }).click();
  expect(errors).toEqual([]);
});
