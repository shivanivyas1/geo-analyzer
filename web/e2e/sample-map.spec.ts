import { expect, test } from "@playwright/test";

test("the sample map plots PC1 against PC2 colored by tissue", async ({ page }) => {
  await page.goto("./#/GSE10072/sample-map");
  const plot = page.getByTestId("pca-scatter");
  await expect(plot).toHaveAttribute("data-x", "1");
  await expect(plot).toHaveAttribute("data-y", "2");
  await expect(plot).toHaveAttribute("data-trait", "tissue");
  const legend = page.getByTestId("pca-legend");
  await expect(legend).toContainText("normal");
  await expect(legend).toContainText("tumor");
  await expect(
    page.getByTestId("association-table").getByRole("row", { name: /tissue/i }),
  ).toContainText("1.69 × 10⁻¹⁷");
});

test("picking axes and a trait updates the plot and the link", async ({ page }) => {
  await page.goto("./#/GSE10072/sample-map");
  await page.getByLabel("Horizontal axis").selectOption({ label: "PC3" });
  await expect(page).toHaveURL(/x=3/);
  await page.getByLabel("Color by").selectOption("age");
  const legend = page.getByTestId("pca-legend");
  await expect(legend).toContainText("45");
  await expect(legend).toContainText("81");
  await page.reload();
  await expect(page.getByTestId("pca-scatter")).toHaveAttribute("data-x", "3");
  await expect(page.getByTestId("pca-scatter")).toHaveAttribute("data-trait", "age");
});

test("the trait table fits a laptop screen and its legend fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await page.goto("./#/GSE10072/sample-map");
  const table = page.getByTestId("association-table");
  await expect(table.getByRole("columnheader", { name: "PC5" })).toBeVisible();
  // Fits means nothing to scroll sideways. A viewport ratio of 1 would also fail on WebKit,
  // whose clip rounds the table's fractional left edge and shaves a fraction of a pixel.
  const overflow = await table.evaluate((element) => {
    const scroller = element.closest(".overflow-x-auto") as HTMLElement;
    return scroller.scrollWidth - scroller.clientWidth;
  });
  expect(overflow).toBe(0);
  const smoking = await table.getByRole("row", { name: /^Smoking/ }).boundingBox();
  const age = await table.getByRole("row", { name: /^Age/ }).boundingBox();
  expect(smoking?.height).toBe(age?.height);

  await page.setViewportSize({ width: 390, height: 844 });
  const legend = await page.getByText("FDRs below 0.05 are in bold.").boundingBox();
  expect((legend?.x ?? 0) + (legend?.width ?? Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(390);
});
