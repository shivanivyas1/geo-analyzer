import { expect, type Page, test } from "@playwright/test";

/** Each page and what shows once its results are in. */
const PAGES: [string, (page: Page) => Promise<void>][] = [
  ["quality", (page) => expect(page.getByTestId("outlier-table")).toBeVisible()],
  ["sample-map", (page) => expect(page.getByTestId("pca-scatter")).toBeVisible()],
  [
    "compare?trait=smoking&b=current&a=never&within=tissue%3Atumor&out=GSM254642&out=GSM254697",
    (page) => expect(page.getByTestId("change-summary")).toBeVisible({ timeout: 90_000 }),
  ],
  [
    "report?out=GSM254642&out=GSM254697",
    (page) => expect(page.getByTestId("volcano")).toBeVisible({ timeout: 60_000 }),
  ],
];

test("at phone width the new controls wrap and the page never scrolls sideways", async ({
  page,
}) => {
  test.slow(); // Python recalculates two of the pages.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, loaded] of PAGES) {
    await page.goto(`./#/GSE10072/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await loaded(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBe(0);
  }
});
