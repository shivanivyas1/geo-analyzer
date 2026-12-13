import { expect, type Locator, type Page, type Route, test } from "@playwright/test";

const slow = async (route: Route) => {
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  await route.continue().catch(() => {}); // the page may already be closed
};

test("Python calculates the value distribution of all 107 samples", async ({ page }) => {
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByTestId("sample-quartiles-chart")).toHaveAttribute("data-samples", "107", {
    timeout: 60_000,
  });
  await expect(page.getByText("Calculated by Python in your browser")).toBeVisible();
  await expect(page.getByText("What am I looking at?")).toBeVisible();
  await expect(page.getByTestId("python-status")).toHaveText("Python ready");
});

test("the start screen and the Data step appear within 2 s while Python and the matrix are slow", async ({
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", slow);
  await context.route("**/expression.f32", slow);
  const views: [string, (page: Page) => Locator][] = [
    ["./", (page) => page.getByRole("heading", { level: 1, name: "GEO Analyzer" })],
    ["./#/GSE10072/data", (page) => page.getByTestId("dataset-summary").getByText("12,502")],
  ];
  for (const [path, firstView] of views) {
    const page = await context.newPage(); // a fresh load each time
    const started = Date.now();
    await page.goto(path, { waitUntil: "commit" });
    await expect(firstView(page)).toBeVisible();
    expect(Date.now() - started).toBeLessThan(2_000);
  }
});

test("a corrupted matrix download gives a clear error instead of a chart", async ({
  page,
  context,
}) => {
  await context.route("**/expression.f32", (route) =>
    route.fulfill({ status: 200, body: Buffer.alloc(100) }),
  );
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByRole("alert")).toContainText("expression.f32", { timeout: 60_000 });
  await expect(page.getByTestId("sample-quartiles-chart")).toHaveCount(0);
});

test("without Python, the Quality step explains why its chart is missing", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByRole("alert")).toContainText("Python couldn't load", { timeout: 30_000 });
});

test("if SciPy can't be downloaded, the Quality step says so in plain words", async ({
  page,
  context,
}) => {
  await context.route("**/scipy-*.whl", (route) => route.abort());
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByRole("alert")).toContainText("Couldn't download NumPy and SciPy", {
    timeout: 60_000,
  });
});

test("if the Quality step's code can't be downloaded, the page says so and other steps still work", async ({
  page,
  context,
}) => {
  // A tab left open across a deploy asks for code files that the new deploy no longer has.
  await context.route("**/assets/QualityStep-*.js", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.goto("./#/GSE10072/data");
  const steps = page.getByRole("navigation", { name: "Steps" });
  await steps.getByRole("link", { name: /Quality/ }).click();
  await expect(page.getByRole("alert")).toContainText("This step couldn't load");
  await expect(page.getByRole("button", { name: "Reload the page" })).toBeVisible();
  await steps.getByRole("link", { name: /Data/ }).click();
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");
});
