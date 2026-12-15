import { expect, test } from "@playwright/test";

// Opens real series from NCBI. Slow and needs the internet, so it runs only when asked:
// E2E_REAL_NCBI=1 npx playwright test e2e/real-ncbi.spec.ts
test.skip(!process.env.E2E_REAL_NCBI, "set E2E_REAL_NCBI=1 to download from NCBI");
test.setTimeout(300_000);

async function open(page: import("@playwright/test").Page, accession: string): Promise<number> {
  await page.goto("./#/");
  await page.getByRole("textbox", { name: "GEO series accession" }).fill(accession);
  const started = Date.now();
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByTestId("dataset-summary")).toBeVisible({ timeout: 280_000 });
  const seconds = (Date.now() - started) / 1000;
  console.log(`${accession}: Data step after ${seconds.toFixed(0)} s`);
  return seconds;
}

test("GSE32863 (Illumina) opens with its patients linked", async ({ page }) => {
  await open(page, "GSE32863");
  const summary = page.getByTestId("dataset-summary");
  await expect(summary).toContainText("116");
  await expect(summary).toContainText("Linked by the field subject");
  await page.getByRole("link", { name: /Compare groups/ }).click();
  await expect(page.getByRole("main")).toContainText("Adjacent non-tumor lung", {
    timeout: 60_000,
  });
});

test("GSE19804 (Affymetrix) opens unpaired", async ({ page }) => {
  await open(page, "GSE19804");
  const summary = page.getByTestId("dataset-summary");
  await expect(summary).toContainText("120");
  await expect(summary).toContainText("No sample field links a patient's samples");
});
