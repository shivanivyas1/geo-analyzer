import { expect, type Page, test } from "@playwright/test";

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

/** The page position of a point inside a dot of the sample map, read from its canvas. The dots
 *  are 95% opaque, so a dot's own pixels have an alpha of about 242. Only where dots overlap can
 *  it reach 255, and whether it does depends on the browser's rounding (Linux WebKit's never
 *  does), so the search goes by a dot's own pixels. */
async function aDot(page: Page): Promise<{ x: number; y: number }> {
  const plot = page.getByTestId("pca-scatter");
  await plot.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = await plot.boundingBox();
  const dot = await plot.evaluate((element) => {
    const colors = [
      [0xb8, 0x5c, 0x00],
      [0x00, 0x8a, 0x7a],
    ];
    for (const canvas of element.querySelectorAll("canvas")) {
      const context = canvas.getContext("2d");
      if (!context) continue;
      const { width, height } = canvas;
      const pixels = context.getImageData(0, 0, width, height).data;
      const scale = width / canvas.getBoundingClientRect().width;
      const inDot = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= width || y >= height) return false;
        const i = (y * width + x) * 4;
        return (
          pixels[i + 3] >= 230 &&
          colors.some(
            ([r, g, b]) =>
              Math.abs(pixels[i] - r) < 3 &&
              Math.abs(pixels[i + 1] - g) < 3 &&
              Math.abs(pixels[i + 2] - b) < 3,
          )
        );
      };
      // A point with the dot's color 2 px away on every side, so a click there hits the dot.
      const d = Math.round(2 * scale);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (
            inDot(x, y) &&
            inDot(x - d, y) &&
            inDot(x + d, y) &&
            inDot(x, y - d) &&
            inDot(x, y + d)
          )
            return { x: x / scale, y: y / scale };
        }
      }
    }
    return null;
  });
  if (!box || !dot) throw new Error("no dot found");
  return { x: box.x + dot.x, y: box.y + dot.y };
}

test("selecting a dot shows the sample and can leave it out", async ({ page }) => {
  await page.goto("./#/GSE10072/sample-map");
  const plot = page.getByTestId("pca-scatter");
  await expect(plot).toHaveAttribute("data-samples", "107");
  const dot = await aDot(page);
  await page.mouse.click(dot.x, dot.y);
  const card = page.getByRole("region", { name: "Selected sample" });
  await expect(card).toContainText(/GSM\d+/);
  const id = await card.getAttribute("data-sample");
  await card.getByRole("button", { name: `Leave out ${id}` }).click();
  await expect(page).toHaveURL(new RegExp(`out=${id}`));
  await expect(plot).toHaveAttribute("data-samples", "106", { timeout: 90_000 });
  await expect(page.getByTestId("left-out-note")).toContainText(String(id));
});
