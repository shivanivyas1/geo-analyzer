import { expect, test } from "@playwright/test";

test("the start screen offers the demo", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "GEO Analyzer" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Try the demo/ })).toHaveAttribute(
    "href",
    "#/GSE10072/data",
  );
  await expect(page.getByText("Coming later")).toHaveCount(2);
});
