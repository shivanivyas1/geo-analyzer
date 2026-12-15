import { expect, test } from "@playwright/test";
import { routeGeo } from "./geo";

test("opening a series shows the progress, then the step", async ({ page, context }) => {
  const geo = await routeGeo(context);
  await page.goto("./#/GSE900001/quality");
  await expect(page.getByTestId("opening")).toContainText("Opening GSE900001");
  await expect(page.getByTestId("sample-quartiles-chart")).toHaveAttribute(
    "data-samples",
    "8",
    { timeout: 60_000 },
  );
  expect(geo.matrixRequests()).toBe(1);
});

test("each unsupported series gets its message", async ({ page, context }) => {
  await routeGeo(context);
  const cases = {
    GSE900002:
      "GSE900002 is from Mus musculus. Only human series are supported, because the pathway gene sets are human.",
    GSE900005:
      "GSE900005 has a separate file for each platform (GPL570, GPL96). Series with several platforms aren't supported yet.",
    GSE900006:
      "Platform GPL900099 has no NCBI annotation file, so its probes can't be matched to genes. It isn't supported yet.",
    GSE900007: "GEO has no series GSE900007. Check the number.",
  };
  for (const [accession, message] of Object.entries(cases)) {
    await page.goto(`./#/${accession}/data`);
    await expect(page.getByTestId("opening-error")).toContainText(message, { timeout: 60_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  }
});

test("a failed download can be tried again", async ({ page, context }) => {
  await routeGeo(context, { abortFirstMatrix: true });
  await page.goto("./#/GSE900001/data");
  const error = page.getByTestId("opening-error");
  await expect(error).toContainText("Couldn't download GSE900001_series_matrix.txt.gz from NCBI", {
    timeout: 60_000,
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("dataset-summary")).toBeVisible({ timeout: 60_000 });
});

test("switching between a series and the demo keeps each one's numbers", async ({
  page,
  context,
}) => {
  const geo = await routeGeo(context);
  await page.goto("./#/GSE900001/quality");
  const chart = page.getByTestId("sample-quartiles-chart");
  await expect(chart).toHaveAttribute("data-samples", "8", { timeout: 60_000 });
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");
  await page.goto("./#/GSE900001/quality");
  await expect(chart).toHaveAttribute("data-samples", "8");
  expect(geo.matrixRequests()).toBe(1);
});
