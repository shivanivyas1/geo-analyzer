import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const REPORT = "./#/GSE10072/report";

test("the report sums up the analysis with its methods and citations", async ({ page }) => {
  await page.goto(REPORT);
  const report = page.getByTestId("report");
  await expect(report).toContainText("559");
  await expect(report.getByTestId("methods")).toContainText("Welch's t-test");
  await expect(report).toContainText("Landi et al. 2008");
  await expect(report).toContainText("Liberzon et al. 2015");
  await expect(report.getByTestId("volcano")).toBeVisible();
});

test("each download holds its table", async ({ page }) => {
  await page.goto(REPORT);
  await expect(page.getByTestId("report")).toContainText("559");
  const downloads: [string, string, string][] = [
    ["Samples (CSV)", "GSE10072_samples.csv", "sample_id,patient_id,tissue,"],
    [
      "Quality (CSV)",
      "GSE10072_quality.csv",
      "sample_id,min,q1,median,q3,max,median_correlation,flagged",
    ],
    ["Trait tests (CSV)", "GSE10072_trait_tests.csv", "trait,pc,test,statistic,p,fdr\ntissue,1,"],
    ["All genes (CSV)", "GSE10072_tumor-vs-normal_fdr0.05_2fold_genes.csv", "gene_id,gene_symbol,"],
    [
      "Gene sets (CSV)",
      "GSE10072_tumor-vs-normal_fdr0.05_2fold_gene_sets.csv",
      "direction,gene_set,size,changed,",
    ],
    ["Settings (JSON)", "GSE10072_tumor-vs-normal_fdr0.05_2fold_settings.json", "{"],
  ];
  for (const [button, filename, start] of downloads) {
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: button }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(filename);
    const text = await readFile(await download.path(), "utf8");
    expect(text.startsWith(start), `${filename} starts with ${start}`).toBe(true);
    if (filename.endsWith(".json")) expect(JSON.parse(text).cutoffs.fdr).toBe(0.05);
  }
});

test("a link with the moderated t-test opens a report that names it", async ({ page }) => {
  await page.goto(`${REPORT}?method=moderated`);
  const methods = page.getByTestId("methods");
  await expect(methods).toContainText(
    "compared with a moderated t-test as in limma (empirical Bayes; Smyth 2004), shrinking each gene's variance toward a prior estimated from all tested genes (3.65 prior degrees of freedom);",
    { timeout: 90_000 },
  );
  await expect(methods).toContainText("The comparison and its gene sets were recalculated");
  for (const [button, filename] of [
    ["All genes (CSV)", "GSE10072_tumor-vs-normal-moderated_fdr0.05_2fold_genes.csv"],
    ["Settings (JSON)", "GSE10072_tumor-vs-normal-moderated_fdr0.05_2fold_settings.json"],
  ]) {
    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: button }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(filename);
    if (filename.endsWith(".json")) {
      const settings = JSON.parse(await readFile(await download.path(), "utf8"));
      expect(settings.comparison.method).toBe("moderated");
    }
  }
});

test("the report follows the Compare settings", async ({ page }) => {
  await page.goto(`${REPORT}?fc=1.5`);
  await expect(page.getByTestId("report")).toContainText("1,490");
  const methods = page.getByTestId("methods");
  await expect(methods).toContainText("1.5-fold");
  await expect(methods).toContainText("recalculated in the browser", { timeout: 60_000 });
});

test("the report lists left-out samples and uses the recalculated results", async ({ page }) => {
  await page.goto(`${REPORT}?out=GSM254642`);
  const report = page.getByTestId("report");
  await expect(report).toContainText("549", { timeout: 90_000 });
  const did = report.locator("section", {
    has: page.getByRole("heading", { name: "What I did" }),
  });
  await expect(did).toContainText("Left out");
  await expect(did).toContainText("GSM254642");
  const methods = page.getByTestId("methods");
  await expect(methods).toContainText("GSM254642");
  await expect(methods).toContainText(
    "The comparison and its gene sets were recalculated in the browser",
    { timeout: 60_000 },
  );
});

test("printing hides the app around the report", async ({ page }) => {
  await page.goto(REPORT);
  await expect(page.getByTestId("methods")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Steps" })).toBeHidden();
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Samples (CSV)" })).toBeHidden();
  await expect(page.getByTestId("methods")).toBeVisible();
  await expect(page.getByTestId("volcano")).toBeVisible();
});

test("a gene-set file that can't load says so instead of loading forever", async ({
  page,
  context,
}) => {
  await context.route("**/data/GSE10072/pathways.tumor-vs-normal.json", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.goto(REPORT);
  const report = page.getByTestId("report");
  await expect(report).toContainText("559");
  await expect(report).toContainText(
    "Couldn't load the gene sets: Couldn't load pathways.tumor-vs-normal.json (HTTP 404).",
  );
  await expect(report).not.toContainText("Loading the gene sets");
  await expect(page.getByRole("button", { name: "Gene sets (CSV)" })).toBeDisabled();
});

test("a download waits for its table: without Python, other cutoffs have no gene sets to save", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto(`${REPORT}?fc=1.5`);
  await expect(page.getByTestId("report")).toContainText("Python couldn't load", {
    timeout: 30_000,
  });
  await expect(page.getByRole("button", { name: "Gene sets (CSV)" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "All genes (CSV)" })).toBeEnabled();
});

test("without Python, a report with a sample left out says why it's empty and offers the stored comparisons", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto(`${REPORT}?out=GSM254642`);
  await expect(page.getByRole("alert")).toContainText(
    "Python couldn't load, so tissue: tumor vs normal can't be calculated with 1 sample left out for this report.",
    { timeout: 30_000 },
  );
  await expect(page.getByRole("button", { name: "All genes (CSV)" })).toBeDisabled();
  await page.getByRole("button", { name: "tissue: tumor vs normal", exact: true }).click();
  const report = page.getByTestId("report");
  await expect(report).toContainText("559");
  await expect(report).not.toContainText("Left out");
});
