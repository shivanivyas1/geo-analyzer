import { expect, test } from "@playwright/test";

test("Python loads in the background, and its self-check finds the browser matches the pipeline", async ({
  page,
}, testInfo) => {
  const started = Date.now();
  await page.goto("./#/GSE10072/data");
  const status = page.getByTestId("python-status");
  await expect(status).not.toHaveText("Python loading…", { timeout: 60_000 });
  testInfo.annotations.push({ type: "python-ready-ms", description: String(Date.now() - started) });
  await expect(status).toHaveText("✓ Browser matches pipeline", { timeout: 60_000 });
  testInfo.annotations.push({ type: "self-check-ms", description: String(Date.now() - started) });
  await expect(status).toHaveAttribute("title", /tumor-vs-normal.*12,502 genes/);
});

test("if the browser's result differs from the stored one, the badge says so", async ({
  page,
  context,
}) => {
  await context.route("**/data/GSE10072/compare.tumor-vs-normal.json", async (route) => {
    const response = await route.fetch();
    const stored = await response.json();
    const first = stored.log2fc.findIndex((value: number | null) => value !== null);
    stored.log2fc[first] += 0.5;
    await route.fulfill({ response, json: stored });
  });
  await page.goto("./#/GSE10072/data");
  const status = page.getByTestId("python-status");
  await expect(status).toHaveText("Browser doesn't match pipeline", { timeout: 90_000 });
  await expect(status).toHaveAttribute("title", /log2fc\[\d+\]: /);
});

test("if Python can't load, the app still works and the badge says so", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");
  await expect(page.getByTestId("python-status")).toHaveText("Python unavailable", {
    timeout: 30_000,
  });
});

test("a SciPy download that fails once is tried again", async ({ page, context }) => {
  let aborted = 0;
  await context.route("**/scipy-*.whl", (route) => {
    if (aborted > 0) return route.continue();
    aborted += 1;
    return route.abort();
  });
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("python-status")).toHaveText("✓ Browser matches pipeline", {
    timeout: 90_000,
  });
  expect(aborted).toBe(1);
});
