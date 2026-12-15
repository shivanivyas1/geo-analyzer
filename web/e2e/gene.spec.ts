import { expect, test } from "@playwright/test";

const SPP1 = "./#/GSE10072/compare?gene=6696";

test("searching a symbol opens the gene panel, numbers at once and the plot once Python is ready", async ({
  page,
}) => {
  await page.goto("./#/GSE10072/data");
  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.fill("spp1");
  await expect(page.getByRole("option", { name: /^SPP1\b/ })).toBeVisible();
  await search.press("Enter");
  const dialog = page.getByRole("dialog", { name: "SPP1" });
  await expect(dialog).toContainText("+4.36");
  await expect(dialog).toContainText("2.79 × 10⁻³⁴");
  await expect(dialog).toContainText("209875_s_at");
  await expect(dialog.getByRole("link", { name: "NCBI Gene" })).toHaveAttribute(
    "href",
    "https://www.ncbi.nlm.nih.gov/gene/6696",
  );
  await expect(dialog.getByTestId("gene-plot")).toHaveAttribute("data-values", "107", {
    timeout: 60_000,
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/gene=/);
});

test("an Entrez ID works too, and a link reopens the panel", async ({ page }) => {
  await page.goto("./#/GSE10072/data");
  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.fill("7157");
  await expect(page.getByRole("option", { name: /^TP53\b/ })).toBeVisible();
  await search.press("Enter");
  await expect(page.getByRole("dialog", { name: "TP53" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("dialog", { name: "TP53" })).toBeVisible();
});

test("the arrow keys move through the matches and Enter opens the highlighted one", async ({
  page,
}) => {
  await page.goto("./#/GSE10072/data");
  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.fill("tp53");
  const options = page.getByRole("option");
  await expect(options.first()).toHaveAttribute("aria-selected", "true");
  const second = ((await options.nth(1).textContent()) ?? "").split(" ")[0];
  await search.press("ArrowDown");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page.getByRole("dialog", { name: second, exact: true })).toBeVisible();
});

test("on the Data step the gene panel opens at once", async ({ page }) => {
  await page.goto("./#/GSE10072/data");
  await expect(page.getByTestId("dataset-summary")).toContainText("12,502");
  // From here on every code file takes 1.5 s to arrive.
  await page.route("**/assets/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  const search = page.getByRole("combobox", { name: "Search genes" });
  await search.focus();
  await page.waitForTimeout(2_000);
  await search.fill("TP53");
  await expect(page.getByRole("option", { name: /^TP53\b/ })).toBeVisible();
  await search.press("Enter");
  await expect(page.getByRole("dialog", { name: "TP53" })).toBeVisible({ timeout: 800 });
});

test("a link to a gene that isn't in the dataset says so", async ({ page }) => {
  await page.goto("./#/GSE10072/compare?gene=999999");
  await expect(page.getByRole("dialog")).toContainText(
    "No gene with Entrez ID 999999 in this dataset.",
  );
});

test("once Python is ready, a gene's plot arrives within a second", async ({ page }, testInfo) => {
  await page.goto(SPP1);
  const plot = page.getByRole("dialog").getByTestId("gene-plot");
  // The first gene also loads the expression matrix into Python.
  await expect(plot).toHaveAttribute("data-values", "107", { timeout: 60_000 });
  await page.keyboard.press("Escape");
  // Ready means idle. The self-check starts once Python has the data, which can be just after
  // the first gene's plot, and a gene asked for meanwhile waits for it.
  await expect(page.getByTestId("python-status")).toHaveText("✓ Browser matches pipeline", {
    timeout: 90_000,
  });
  const started = Date.now();
  await page.evaluate(() => {
    window.location.hash = "#/GSE10072/compare?gene=7157";
  });
  await expect(page.getByRole("dialog", { name: "TP53" }).getByTestId("gene-plot")).toHaveAttribute(
    "data-values",
    "107",
  );
  const elapsed = Date.now() - started;
  testInfo.annotations.push({ type: "gene-ms", description: String(elapsed) });
  expect(elapsed).toBeLessThan(1_000);
});

test("the gene panel follows a comparison of one's own", async ({ page }) => {
  await page.goto("./#/GSE10072/compare?trait=sex&b=male&a=female&gene=7157");
  const dialog = page.getByRole("dialog", { name: "TP53" });
  // Python is still loading, so the panel says what it waits for.
  await expect(dialog).toContainText("Python is recalculating sex: male vs female");
  // TP53's log2 fold change, male vs female (0.0293 in CPython).
  await expect(dialog).toContainText("+0.03", { timeout: 90_000 });
  await expect(dialog.getByRole("heading", { name: "sex: male vs female" })).toBeVisible();
  await expect(dialog).not.toContainText("recalculating");
});

test("without Python the panel keeps its numbers and explains the missing plot", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto(SPP1);
  const dialog = page.getByRole("dialog", { name: "SPP1" });
  await expect(dialog).toContainText("+4.36");
  await expect(dialog.getByRole("alert")).toContainText("Python couldn't load", {
    timeout: 30_000,
  });
});

test("without Python, a comparison with a sample left out says what can't be calculated", async ({
  page,
  context,
}) => {
  await context.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
  await page.goto("./#/GSE10072/compare?out=GSM254642&gene=6696");
  const dialog = page.getByRole("dialog", { name: "SPP1" });
  await expect(dialog.getByRole("alert").filter({ hasText: "can't be calculated" })).toContainText(
    "Python couldn't load, so tissue: tumor vs normal can't be calculated with 1 sample left out.",
    { timeout: 30_000 },
  );
  // Nothing in the panel is stored, so it doesn't claim stored numbers.
  await expect(dialog).not.toContainText("The numbers above come from the stored results");
});

test("a damaged matrix download gives a clear error instead of a plot", async ({
  page,
  context,
}) => {
  await context.route("**/expression.f32", (route) =>
    route.fulfill({ status: 200, body: Buffer.alloc(100) }),
  );
  await page.goto(SPP1);
  const dialog = page.getByRole("dialog", { name: "SPP1" });
  await expect(dialog.getByRole("alert")).toContainText("expression.f32", { timeout: 60_000 });
  await expect(dialog.getByTestId("gene-plot")).toHaveCount(0);
});

test("if SciPy can't be downloaded, the panel says so in plain words", async ({
  page,
  context,
}) => {
  await context.route("**/scipy-*.whl", (route) => route.abort());
  await page.goto(SPP1);
  await expect(page.getByRole("dialog", { name: "SPP1" }).getByRole("alert")).toContainText(
    "Couldn't download NumPy and SciPy",
    { timeout: 60_000 },
  );
});

test("closing one gene's panel just as another gene is linked leaves the new panel open", async ({
  page,
}) => {
  await page.goto(SPP1);
  await expect(page.getByRole("dialog", { name: "SPP1" })).toBeVisible();
  // The close event comes a moment after the dialog closes; by then the link names TP53.
  await page.evaluate(() => {
    document.querySelector("dialog")?.close();
    window.location.hash = "#/GSE10072/compare?gene=7157";
  });
  await expect(page.getByRole("dialog", { name: "TP53" })).toBeVisible();
  await expect(page).toHaveURL(/gene=7157/);
});

test("with the moderated t-test, the panel's numbers follow it and its plot still comes", async ({
  page,
}) => {
  await page.goto(`${SPP1}&method=moderated`);
  const dialog = page.getByRole("dialog", { name: "SPP1" });
  // FDR and p from the moderated t-test; Welch's FDR is 2.79 × 10⁻³⁴.
  await expect(dialog).toContainText("5.15 × 10⁻³⁷", { timeout: 90_000 });
  await expect(dialog).toContainText("4.53 × 10⁻⁴⁰");
  await expect(dialog).not.toContainText("2.79 × 10⁻³⁴");
  await expect(dialog.getByTestId("gene-plot")).toHaveAttribute("data-values", "107", {
    timeout: 90_000,
  });
});
