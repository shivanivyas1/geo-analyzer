import { expect, type Locator, type Page, type Route, test } from "@playwright/test";

const slow = async (route: Route) => {
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  await route.continue().catch(() => {}); // the page may already be closed
};

test("the start screen offers the demo", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1, name: "GEO Analyzer" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Try the demo/ })).toHaveAttribute(
    "href",
    "#/GSE10072/data",
  );
  await expect(page.getByText("Coming later")).toHaveCount(2);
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
