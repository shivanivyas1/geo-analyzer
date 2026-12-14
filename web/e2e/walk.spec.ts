import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";

/** Moves on with the step list, as a reader would, so the link's settings come along. */
const openStep = (page: Page, name: RegExp) =>
  page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name }).click();

test("a reader walks all six steps of the demo", async ({ page }) => {
  test.slow(); // Python recalculates the sample map, the comparison and the gene sets on the way.

  await page.goto("./");
  await page.getByRole("link", { name: /Try the demo/ }).click();
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");

  await openStep(page, /Quality/);
  await expect(page.getByTestId("outlier-table")).toContainText("GSM254642");
  // The reader leaves out the sample the quality check flags; every later step follows.
  await page.getByRole("checkbox", { name: "Leave out GSM254642" }).check();
  await expect(page.getByTestId("left-out-note")).toContainText("GSM254642");

  await openStep(page, /Sample map/);
  await expect(page.getByTestId("pca-scatter")).toHaveAttribute("data-samples", "106", {
    timeout: 90_000,
  });

  // The counts without GSM254642 come from geo_analyzer in CPython.
  await openStep(page, /Compare/);
  const summary = page.getByTestId("change-summary");
  await expect(summary).toContainText("549 of 12,502", { timeout: 90_000 });
  await page.getByTestId("fold-cutoff").selectOption({ label: "1.5-fold" });
  await expect(summary).toContainText("1,474");

  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.fill("SPP1");
  await expect(page.getByRole("option", { name: /^SPP1\b/ })).toBeVisible();
  await search.press("Enter");
  const panel = page.getByRole("dialog", { name: "SPP1" });
  await expect(panel).toContainText("+4.37");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();

  await openStep(page, /Pathways/);
  const sets = page.getByTestId("pathways-summary");
  await expect(sets).toContainText("1,474 changed genes", { timeout: 60_000 });
  await expect(sets).toContainText("28 of 50");
  const toggle = page
    .getByTestId("gene-set-table")
    .locator("tbody tr")
    .first()
    .getByRole("button", { name: /genes$/ });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  await openStep(page, /Report/);
  const report = page.getByTestId("report");
  await expect(report).toContainText("1,474");
  const did = report.locator("section", {
    has: page.getByRole("heading", { name: "What I did" }),
  });
  await expect(did).toContainText("Left out");
  await expect(did).toContainText("GSM254642");
  await expect(page.getByTestId("python-status")).toHaveText("✓ Browser matches pipeline", {
    timeout: 60_000,
  });
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Settings (JSON)" }).click();
  const settings = JSON.parse(await readFile(await (await downloading).path(), "utf8"));
  expect(settings.cutoffs.fold).toBe(1.5);
  expect(settings.comparison.excluded).toEqual(["GSM254642"]);
});
