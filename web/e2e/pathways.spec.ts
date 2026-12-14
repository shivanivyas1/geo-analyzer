import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const PATHWAYS = "./#/GSE10072/pathways";

test("Pathways opens with the stored results", async ({ page }) => {
  await page.goto(PATHWAYS);
  const summary = page.getByTestId("pathways-summary");
  await expect(summary).toContainText("559");
  await expect(summary).toContainText("12,502");
  await expect(summary).toContainText("24 of 50");
  const table = page.getByTestId("gene-set-table");
  await expect(table.locator("tbody tr").first()).toContainText(
    "EPITHELIAL MESENCHYMAL TRANSITION",
  );
  await page.getByRole("link", { name: "Change these on the Compare step" }).click();
  await expect(page).toHaveURL(/#\/GSE10072\/compare$/);
});

test("higher in tumor lists E2F targets first, and its genes open the gene panel", async ({
  page,
}) => {
  await page.goto(PATHWAYS);
  await page.getByTestId("direction-select").selectOption({ label: "higher in tumor" });
  const table = page.getByTestId("gene-set-table");
  const first = table.locator("tbody tr").first();
  await expect(first).toContainText("E2F TARGETS");
  await expect(page).toHaveURL(/dir=up/);
  await first.getByRole("button", { name: "Show 26 genes" }).click();
  await table.getByRole("button", { name: "CDK1", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "CDK1" })).toBeVisible();
});

test("the gene sets download as CSV", async ({ page }) => {
  await page.goto(PATHWAYS);
  await expect(page.getByTestId("pathways-summary")).toContainText("559");
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download gene sets (CSV)" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("GSE10072_tumor-vs-normal_fdr0.05_2fold_gene_sets.csv");
  const lines = (await readFile(await download.path(), "utf8")).trimEnd().split("\n");
  expect(lines[0]).toBe("direction,gene_set,size,changed,expected,fold_enrichment,p,fdr,genes");
  // 50 sets in each of the three directions.
  expect(lines).toHaveLength(151);
});

test("other cutoffs are recalculated by Python", async ({ page }) => {
  await page.goto(`${PATHWAYS}?fc=1.5`);
  await expect(page.getByTestId("pathways-summary")).toContainText("1,490", { timeout: 60_000 });
});

test("Pathways follows a comparison of one's own", async ({ page }) => {
  await page.goto(`${PATHWAYS}?trait=sex&b=male&a=female`);
  await expect(page.getByRole("main")).toContainText("in sex: male vs female, at FDR below");
  const summary = page.getByTestId("pathways-summary");
  await expect(summary).toContainText("6 changed genes", { timeout: 90_000 });
  await expect(summary).toContainText("0 of 50");
});

test("without Python, other cutoffs explain what's missing and offer the stored ones", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto(`${PATHWAYS}?fc=1.5`);
  await expect(page.getByRole("alert")).toContainText("Python couldn't load", {
    timeout: 30_000,
  });
  await page.getByRole("button", { name: "Use the stored cutoffs (FDR < 0.05, 2-fold)" }).click();
  await expect(page.getByTestId("pathways-summary")).toContainText("559");
});

test("without Python, a comparison that isn't stored offers the stored ones", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto(`${PATHWAYS}?trait=sex&b=male&a=female&out=GSM254642`);
  await expect(page.getByRole("alert")).toContainText(
    "Python couldn't load, so the gene sets for sex: male vs female can't be tested with 1 sample left out.",
    { timeout: 30_000 },
  );
  await page.getByRole("button", { name: "tissue: tumor vs normal", exact: true }).click();
  await expect(page.getByTestId("pathways-summary")).toContainText("559");
});

test("on a phone the step fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATHWAYS);
  await expect(page.getByTestId("gene-set-table")).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
});
