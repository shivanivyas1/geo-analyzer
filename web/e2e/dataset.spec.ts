import { expect, test } from "@playwright/test";

test("the demo opens on the Data step with numbers from the bundle", async ({ page }) => {
  await page.goto("./");
  const demo = page.getByRole("link", { name: /Try the demo/ });
  await expect(demo).toContainText("107 samples");
  await demo.click();
  await expect(page).toHaveURL(/#\/GSE10072\/data$/);
  const summary = page.getByTestId("dataset-summary");
  await expect(summary).toContainText("107 (49 normal, 58 tumor)");
  await expect(summary).toContainText("74 (33 with samples in both groups)");
  await expect(summary).toContainText("12,502");
  await expect(summary.getByRole("link", { name: "PubMed 18297132" })).toHaveAttribute(
    "href",
    "https://pubmed.ncbi.nlm.nih.gov/18297132/",
  );
});

test("a missing data bundle gives a clear message", async ({ page, context }) => {
  await context.route("**/data/GSE10072/manifest.json", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.goto("./#/GSE10072/data");
  await expect(page.getByRole("alert")).toContainText("No data bundle for GSE10072 (HTTP 404).");
});

test("the sample table filters and sorts", async ({ page }) => {
  await page.goto("./#/GSE10072/data");
  await page.getByLabel("Filter samples").fill("never tumor");
  await expect(page.getByText("Showing 16 of 107 samples")).toBeVisible();
  const table = page.getByTestId("sample-table");
  const age = table.getByRole("columnheader", { name: "Age", exact: true });
  await age.getByRole("button").click();
  await expect(age).toHaveAttribute("aria-sort", "ascending");
  const firstRow = table.locator("tbody tr").first();
  await expect(firstRow).toContainText("GSM254674");
  await expect(firstRow).toContainText("61");
  await age.getByRole("button").click();
  await expect(age).toHaveAttribute("aria-sort", "descending");
});

test("the sample filter matches words from their start: male leaves out female", async ({
  page,
}) => {
  await page.goto("./#/GSE10072/data");
  const filter = page.getByLabel("Filter samples");
  await filter.fill("male");
  await expect(page.getByText("Showing 69 of 107 samples")).toBeVisible();
  await filter.fill("IA");
  await expect(page.getByText("Showing 12 of 107 samples")).toBeVisible();
});

test("the Data step shows how probes became genes", async ({ page }) => {
  await page.goto("./#/GSE10072/data");
  const probes = page.getByTestId("probe-table");
  for (const count of ["22,283", "19,923", "7,421", "12,502"]) {
    await expect(probes).toContainText(count);
  }
  await expect(page.getByTestId("validation")).toContainText("No warnings");
});

test("the sample table marks left-out samples", async ({ page }) => {
  await page.goto("./#/GSE10072/data?out=GSM254642");
  await page.getByLabel("Filter samples").fill("GSM254642");
  await expect(page.getByTestId("sample-table").locator("tbody tr").first()).toContainText(
    "left out",
  );
});

test("a dataset with no stored comparisons still opens its steps", async ({ page, context }) => {
  await context.route("**/data/GSE10072/manifest.json", async (route) => {
    const response = await route.fetch();
    const manifest = await response.json();
    manifest.results = manifest.results.filter(
      (record: { function: string }) => record.function === "qc" || record.function === "pca",
    );
    await route.fulfill({ response, json: manifest });
  });
  await page.goto("./#/GSE10072/data");
  await expect(page.getByRole("heading", { level: 1, name: "Data" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Compare groups/ })
    .click();
  await expect(page.getByRole("main")).toContainText(
    "No sample field splits these samples into two groups of at least 3.",
  );
});
