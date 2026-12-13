import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

/** Moves on with the step list, as a reader would, so the link's settings come along. */
const openStep = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name }).click();

test("a reader walks all six steps of the demo", async ({ page }) => {
  test.slow(); // Python recalculates the gene sets on the way.

  await page.goto("./");
  await page.getByRole("link", { name: /Try the demo/ }).click();
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");

  await openStep(page, /Quality/);
  await expect(page.getByTestId("outlier-table")).toContainText("GSM254642");

  await openStep(page, /Sample map/);
  await expect(page.getByTestId("pca-scatter")).toBeVisible();

  await openStep(page, /Compare/);
  const summary = page.getByTestId("change-summary");
  await expect(summary).toContainText("559");
  await page.getByTestId("fold-cutoff").selectOption({ label: "1.5-fold" });
  await expect(summary).toContainText("1,490");

  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.fill("SPP1");
  await expect(page.getByRole("option", { name: /^SPP1\b/ })).toBeVisible();
  await search.press("Enter");
  const panel = page.getByRole("dialog", { name: "SPP1" });
  await expect(panel).toContainText("+4.36");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await openStep(page, /Pathways/);
  await expect(page.getByTestId("pathways-summary")).toContainText("1,490", { timeout: 60_000 });
  const toggle = page
    .getByTestId("gene-set-table")
    .locator("tbody tr")
    .first()
    .getByRole("button", { name: /genes$/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await openStep(page, /Report/);
  await expect(page.getByTestId("report")).toContainText("1,490");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Settings (JSON)" }).click();
  const settings = JSON.parse(await readFile(await (await downloading).path(), "utf8"));
  expect(settings.cutoffs.fold).toBe(1.5);
});
