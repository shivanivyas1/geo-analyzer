import { expect, test } from "@playwright/test";

test("Python loads in the background and the badge reaches 'ready'", async ({ page }, testInfo) => {
  const started = Date.now();
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("python-status")).toHaveText("Python ready", { timeout: 60_000 });
  testInfo.annotations.push({ type: "python-ready-ms", description: String(Date.now() - started) });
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
  await expect(page.getByTestId("python-status")).toHaveText("Python ready", { timeout: 60_000 });
  expect(aborted).toBe(1);
});
