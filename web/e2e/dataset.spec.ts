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
