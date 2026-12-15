import { expect, test } from "@playwright/test";
import { routeGeo } from "./geo";

// Each test loads Python and pandas in the browser, which Linux WebKit in CI does slowly.
test.slow(true, "Python and pandas load in the browser");

test("opening a series shows the progress, then the step", async ({ page, context }) => {
  const geo = await routeGeo(context);
  await page.goto("./#/GSE900001/quality");
  await expect(page.getByTestId("opening")).toContainText("Opening GSE900001");
  await expect(page.getByTestId("sample-quartiles-chart")).toHaveAttribute("data-samples", "8", {
    timeout: 120_000,
  });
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
    await expect(page.getByTestId("opening-error")).toContainText(message, { timeout: 120_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  }
});

test("a failed download can be tried again", async ({ page, context }) => {
  await routeGeo(context, { abortFirstMatrix: true });
  await page.goto("./#/GSE900001/data");
  const error = page.getByTestId("opening-error");
  await expect(error).toContainText("Couldn't download GSE900001_series_matrix.txt.gz from NCBI", {
    timeout: 120_000,
  });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("dataset-summary")).toBeVisible({ timeout: 120_000 });
});

test("switching between a series and the demo keeps each one's numbers", async ({
  page,
  context,
}) => {
  const geo = await routeGeo(context);
  await page.goto("./#/GSE900001/quality");
  const chart = page.getByTestId("sample-quartiles-chart");
  await expect(chart).toHaveAttribute("data-samples", "8", { timeout: 120_000 });
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");
  await page.goto("./#/GSE900001/quality");
  await expect(chart).toHaveAttribute("data-samples", "8");
  expect(geo.matrixRequests()).toBe(1);
});

test("a downloaded series' steps work on its own fields", async ({ page, context }) => {
  await routeGeo(context);
  await page.goto("./#/GSE900001/data");
  await expect(page.getByTestId("dataset-summary")).toContainText(
    "Linked by the field subject: 4 patients, 4 with samples in both default groups.",
    { timeout: 120_000 },
  );
  await expect(page.getByTestId("sample-fields")).toContainText("Smoking Status");
  await expect(
    page.getByTestId("sample-table").getByRole("columnheader", { name: "Title" }),
  ).toBeVisible();

  await page.goto("./#/GSE900001/compare?trait=Smoking+Status&b=current&a=never");
  await expect(page.getByRole("main")).toContainText("current vs never", { timeout: 120_000 });
  await page.reload();
  await expect(page.getByRole("main")).toContainText("current vs never", { timeout: 120_000 });

  await page.goto("./#/GSE900001/report");
  await expect(page.getByRole("main")).toContainText(
    "A made-up lung series for tests. PubMed 12345678",
    { timeout: 120_000 },
  );
  await expect(page.getByRole("main")).toContainText("8 samples.");
});

test("a series with nothing to compare says so", async ({ page, context }) => {
  await routeGeo(context);
  await page.goto("./#/GSE900009/compare");
  await expect(page.getByRole("alert")).toContainText(
    "No sample field splits these samples into two groups of at least 3.",
    { timeout: 120_000 },
  );
});
