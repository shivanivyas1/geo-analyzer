import { expect, type Page, test } from "@playwright/test";

const h1 = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

test("the step list moves between steps, and Back and Forward work", async ({ page }) => {
  await page.goto("./#/GSE10072/data");
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Quality/ })
    .click();
  await expect(page).toHaveURL(/#\/GSE10072\/quality$/);
  await expect(h1(page, "Quality")).toBeFocused();
  await expect(page.getByText("Can we trust these samples?")).toBeVisible();
  await page.goBack();
  await expect(h1(page, "Data")).toBeVisible();
  await page.goForward();
  await expect(h1(page, "Quality")).toBeVisible();
});

test("a shared link opens its step directly", async ({ page }) => {
  await page.goto("./#/GSE10072/sample-map");
  await expect(h1(page, "Sample map")).toBeVisible();
  await expect(page.getByRole("link", { name: /Sample map/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("a mistyped link shows 'Page not found' with a way back", async ({ page }) => {
  for (const hash of ["#/GSE10072/qualty", "#/GSE99999/data"]) {
    await page.goto(`./${hash}`);
    await expect(h1(page, "Page not found")).toBeVisible();
  }
  await page.getByRole("link", { name: "Go to the start page" }).click();
  await expect(h1(page, "GEO Analyzer")).toBeVisible();
});

test("on a phone the step list folds into a menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./#/GSE10072/data");
  const quality = page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Quality/ });
  await expect(quality).toBeHidden();
  await page.getByRole("button", { name: "Step 1 of 6: Data" }).click();
  await quality.click();
  await expect(page).toHaveURL(/#\/GSE10072\/quality$/);
});

test("settings in the link carry across steps", async ({ page }) => {
  await page.goto("./#/GSE10072/sample-map?x=3");
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Compare groups/ })
    .click();
  await expect(page).toHaveURL(/#\/GSE10072\/compare\?x=3$/);
});

test("the dataset link in the top bar keeps the settings", async ({ page }) => {
  await page.goto("./#/GSE10072/compare?c=tumor-vs-normal-paired&fc=1.5");
  await page
    .getByRole("banner")
    .getByRole("link", { name: /GSE10072/ })
    .click();
  await expect(page).toHaveURL(/#\/GSE10072\/data\?c=tumor-vs-normal-paired&fc=1\.5$/);
});
