import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { GENE_INFO_URL, routeGeo } from "./geo";

// Each test loads Python and pandas in the browser, which Linux WebKit in CI does slowly.
test.slow(true, "Python and pandas load in the browser");

const FIXTURES = new URL("../../tests/fixtures/", import.meta.url);
const TABLE = readFileSync(new URL("own_table.csv", FIXTURES));
const SHEET = readFileSync(new URL("own_samples.csv", FIXTURES));
const LONG = { timeout: 120_000 };

async function openFiles(page: Page, table: Buffer = TABLE): Promise<void> {
  await page.goto("./#/");
  await page
    .getByLabel("Expression table")
    .setInputFiles({ name: "own.csv", mimeType: "text/csv", buffer: table });
  await page
    .getByLabel("Sample sheet")
    .setInputFiles({ name: "samples.csv", mimeType: "text/csv", buffer: SHEET });
  await page.getByRole("button", { name: "Open files" }).click();
}

test("own files open in every step, and no request carries them", async ({
  page,
  context,
  baseURL,
}) => {
  await routeGeo(context);
  const requests: { url: string; method: string; body: string | null }[] = [];
  context.on("request", (request) =>
    requests.push({ url: request.url(), method: request.method(), body: request.postData() }),
  );

  await openFiles(page);
  await expect(page.getByTestId("opening")).toContainText("Opening your files");
  await expect(page.getByTestId("own-files")).toContainText("own.csv", LONG);
  await expect(page.getByTestId("own-files")).toContainText("samples.csv");
  await expect(page.getByTestId("dataset-summary")).toContainText("Gene symbols");
  await expect(page.getByTestId("probe-table")).toContainText(
    "Homo_sapiens.gene_info.gz of 17 Dec 2026",
  );

  await page.goto("./#/file/compare");
  await expect(page.getByRole("main")).toContainText("tumor vs normal", LONG);
  await expect(page.getByTestId("volcano")).toHaveAttribute("data-points", "27", LONG);
  await page.goto("./#/file/report");
  await expect(page.getByRole("main")).toContainText(
    "Both were read in the browser and sent nowhere.",
    LONG,
  );

  // The files never leave: no request has a body, and each goes to the site, the Python CDN
  // or NCBI's gene list. The gene list's request is seen, so the worker's requests are too.
  const site = new URL(baseURL as string).origin;
  const allowed = (url: URL) =>
    url.origin === site ||
    url.origin === "https://cdn.jsdelivr.net" ||
    url.href === GENE_INFO_URL ||
    url.protocol === "data:" ||
    url.protocol === "blob:";
  for (const request of requests) {
    expect(request.body, request.url).toBeNull();
    expect(request.method, request.url).toBe("GET");
    expect(allowed(new URL(request.url)), request.url).toBe(true);
  }
  expect(requests.map((request) => request.url)).toContain(GENE_INFO_URL);
});

test("a table of read counts gets its message", async ({ page, context }) => {
  await routeGeo(context);
  const counts = TABLE.toString()
    .split("\n")
    .map((line, index) =>
      index === 0 || line === ""
        ? line
        : line.replace(/,([\d.]+)/g, (_, value) => `,${Math.round(2 ** Number(value))}`),
    )
    .join("\n");
  await openFiles(page, Buffer.from(counts));
  await expect(page.getByTestId("opening-error")).toContainText(
    "own.csv looks like RNA-seq read counts",
    LONG,
  );
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
});

test("a link to own files says they aren't kept", async ({ page }) => {
  await page.goto("./#/file/data");
  await expect(page.getByTestId("opening-error")).toContainText(
    "This dataset came from files on your computer, which this page doesn't keep. Open them again on the start page.",
  );
  await page.getByRole("link", { name: "Open your files again" }).click();
  await expect(page.getByRole("button", { name: "Open files" })).toBeVisible();
});
