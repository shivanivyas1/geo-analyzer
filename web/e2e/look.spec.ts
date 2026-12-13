import { expect, test } from "@playwright/test";

test("the app uses its own fonts and asks no font service", async ({ page }) => {
  const urls: string[] = [];
  page.on("request", (request) => urls.push(request.url()));
  await page.goto("./");
  const h1 = page.getByRole("heading", { level: 1, name: "GEO Analyzer" });
  await expect(h1).toBeVisible();
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter((font) => font.status === "loaded")
      .map((font) => font.family.replace(/["']/g, ""));
  });
  expect(loaded).toContain("Source Serif 4");
  expect(loaded).toContain("Source Sans 3");
  expect(urls.filter((url) => /fonts\.(googleapis|gstatic)\.com/.test(url))).toEqual([]);
  expect(await h1.evaluate((element) => getComputedStyle(element).fontFamily)).toContain(
    "Source Serif 4",
  );
});
