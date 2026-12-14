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

test("leaving out a flagged sample recalculates Compare without it", async ({ page }) => {
  await page.goto("./#/GSE10072/quality");
  await page.getByRole("checkbox", { name: "Leave out GSM254642" }).check();
  await expect(page).toHaveURL(/quality\?out=GSM254642$/);
  await expect(page.getByTestId("left-out-note")).toContainText("Left out: GSM254642");
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Compare groups/ })
    .click();
  await expect(page.getByTestId("change-summary")).toContainText("549 of 12,502", {
    timeout: 90_000,
  });
});

test("after leaving out a sample, Compare is ready without waiting", async ({ page }) => {
  await page.goto("./#/GSE10072/quality");
  const status = page.getByTestId("python-status");
  await expect(status).toHaveText("✓ Browser matches pipeline", { timeout: 90_000 });
  await page.getByRole("checkbox", { name: "Leave out GSM254642" }).check();
  // Quality needs no Python, but the later steps' results start at once.
  await expect(status).toHaveText("Python working…");
  await expect(status).toHaveText("✓ Browser matches pipeline", { timeout: 90_000 });
  // From here on, any work for Python shows in the top bar as "Python working…". (Not a time
  // limit: drawing Compare alone takes most of a second, and longer on a busy CI machine.)
  await page.evaluate(() => {
    const seen = { working: false };
    Object.assign(window, { pythonSeen: seen });
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="python-status"]')?.textContent ?? "";
      if (text.includes("working")) seen.working = true;
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("link", { name: /Compare groups/ })
    .click();
  await expect(page.getByTestId("change-summary")).toContainText("549 of 12,502");
  const working = await page.evaluate(
    () => (window as unknown as { pythonSeen: { working: boolean } }).pythonSeen.working,
  );
  expect(working, "Compare asked Python again").toBe(false);
});

test("any sample can be left out from the list below the table", async ({ page }) => {
  await page.goto("./#/GSE10072/quality");
  await page.getByLabel("Leave out another sample").selectOption({ label: "GSM254626 (normal)" });
  await expect(page).toHaveURL(/out=GSM254626/);
  await expect(page.getByTestId("left-out-note")).toContainText("GSM254626");
  await expect(page.getByLabel("Leave out another sample")).not.toContainText("GSM254626");
});

test("without Python, leaving out is disabled and says why", async ({ page, context }) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/quality");
  await expect(page.getByRole("checkbox", { name: "Leave out GSM254642" })).toBeDisabled({
    timeout: 30_000,
  });
  await expect(page.getByLabel("Leave out another sample")).toBeDisabled();
  await expect(
    page.getByText("Leaving samples out needs Python, which couldn't load."),
  ).toBeVisible();
});
