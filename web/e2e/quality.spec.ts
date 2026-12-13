import { expect, test } from "@playwright/test";

test("Quality shows the stored results at once, even without Python", async ({ page, context }) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByTestId("sample-quartiles-chart")).toHaveAttribute("data-samples", "107");
  await expect(page.getByTestId("correlation-heatmap")).toHaveAttribute("data-samples", "107");
  const outliers = page.getByTestId("outlier-table");
  for (const text of ["GSM254642", "0.885", "GSM254697", "GSM254700"]) {
    await expect(outliers).toContainText(text);
  }
  await expect(page.getByRole("main")).toContainText("0.902");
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
