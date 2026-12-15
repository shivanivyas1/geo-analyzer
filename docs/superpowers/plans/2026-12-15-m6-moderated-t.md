# M6 Moderated t Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add limma's moderated t-test as a second test in Compare, with Welch's t-test as the default, checked against limma on GSE10072.

**Architecture:** A new Python module re-implements limma's empirical Bayes step; `analyses` takes a `method` argument; the web app carries `method=moderated` in the link and asks Python for every moderated result, since none are stored.

**Tech Stack:** Python (NumPy, SciPy), React 19 + TypeScript, Vitest, Playwright, R/limma for the reference only.

**Spec:** docs/superpowers/specs/2026-12-15-m6-moderated-t-design.md

## Global Constraints

- Welch's t-test stays the default; stored results stay byte-identical (no `method` or `prior` key in Welch output).
- JavaScript never computes a statistic.
- Not tested: fewer than 3 values in a group (paired: fewer than 3 complete pairs).
- The PRD check: r ≥ 0.999 with limma for t and log2FC, and the same top 100 genes, on GSE10072.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A link with `method=moderated` and nothing else: the default comparison must be recalculated, not shown from the stored Welch file.
- `method=moderated` with Python down: the message names the moderated test, and the stored-comparison buttons go back to Welch.
- A gene with no variation in either group: tested (finite t) under the moderated test, "not tested" under Welch.
- Downloads: moderated files must not take the stored comparison's file names.
- The gene panel: its numbers follow the method, its plot is shared between methods.

---

### Task 1: The moderated t in Python

**Files:**
- Create: `src/geo_analyzer/moderated.py`
- Modify: `src/geo_analyzer/stats.py` (`TwoGroupTest` gets `prior_df: float | None = None`, `prior_var: float | None = None`)
- Test: `tests/test_moderated.py`

**Interfaces:**
- Produces: `moderated_t(a, b, min_n=3) -> TwoGroupTest`, `moderated_paired_t(a, b, min_n=3) -> TwoGroupTest`, `squeeze_var(var, df) -> tuple[np.ndarray, float, float]` (posterior variances, prior df, prior variance), `fit_f_dist(x, df1) -> tuple[float, float]` (scale, df2), `trigamma_inverse(x: float) -> float`, `logmdigamma(x)`.

- [ ] **Step 1: Write the failing tests**
  - `test_trigamma_inverse_undoes_trigamma`: for y in (0.01, 0.5, 1, 3, 10, 1e3), `trigamma_inverse(polygamma(1, y))` ≈ y, rtol 1e-7; x > 1e7 gives 1/√x; x < 1e-6 gives 1/x.
  - `test_fit_f_dist_recovers_a_known_prior`: 20,000 genes, σ² = d0·s0²/χ²(d0) with d0 = 4, s0² = 0.05, s² = σ²·χ²(6)/6; estimates within 15% of d0 and 5% of s0².
  - `test_fit_f_dist_gives_infinite_df_when_variances_agree`: s² = 0.05·χ²(6)/6 alone gives df2 = inf and scale = mean(s²).
  - `test_moderated_t_matches_a_least_squares_fit`: for 50 genes, 4 vs 5 samples, the pooled variance and stdev.unscaled from `numpy.linalg.lstsq` on `~group`, squeezed with `squeeze_var`, give the same t (rtol 1e-10), and p = 2·t.sf(|t|, 7 + d0).
  - `test_paired_moderated_t_matches_patient_plus_group`: 6 pairs; the `~patient + group` fit by least squares, squeezed, gives the same t and p as `moderated_paired_t` (rtol 1e-8).
  - `test_zero_prior_df_gives_the_pooled_t`: with fewer than 3 genes, prior df is 0 and t is Student's t (SciPy `ttest_ind(equal_var=True)`).
  - `test_a_flat_gene_is_tested`: a gene equal in every sample gets t = 0 and p = 1; a gene flat at different levels per group gets a finite t.
  - `test_too_few_values_are_not_tested`: a group with 2 values gives NaN t and p, and the gene doesn't enter the prior.
- [ ] **Step 2: Run them to see them fail** — `pytest tests/test_moderated.py -q`; Expected: ImportError.
- [ ] **Step 3: Implement** following limma 4.1.4: `fitFDist` without covariate (drop non-finite x and df1 ≤ 1e-15; floor at 1e-5·median, median 0 → 1; moment estimates; evar ≤ 0 → df2 = inf, scale = mean(x)); `squeezeVar` legacy path (fewer than 3 genes → no squeezing); `trigammaInverse` (Newton from 0.5 + 1/x, stop when max(−dif/y) < 1e-8, 50 iterations); the prior from the tested genes only; df_total = min(df + d0, Σdf).
- [ ] **Step 4: Run them to see them pass**, then the whole suite: `pytest -q`.
- [ ] **Step 5: Commit** `feat(stats): limma's moderated t-test, unpaired and paired`.

### Task 2: `method` in the analyses

**Files:**
- Modify: `src/geo_analyzer/analyses.py`, `docs/analysis_decisions.md` (D20; D10's alternatives line)
- Test: `tests/test_analyses.py`

**Interfaces:**
- Consumes: Task 1's `moderated_t`, `moderated_paired_t`.
- Produces: `compare(..., method="welch")`; with `method="moderated"` the result adds `"prior": {"df": float | None, "variance": float}` (`df` is None when infinite). `pathways` takes `method` inside `comparison`; `gene` ignores it.

- [ ] **Step 1: Write the failing tests**
  - `test_moderated_compare_reports_its_prior`: `prior.df > 0`, `prior.variance > 0`, and t differs from Welch's.
  - `test_welch_compare_has_no_prior`: no `"prior"` key, so stored results don't change.
  - `test_moderated_compare_tests_the_flat_gene`: toy gene 40 is tested; `not_tested` is empty.
  - `test_pathways_and_gene_take_the_method`: both run with `method="moderated"` in `comparison`.
  - `test_an_unknown_method_is_refused`: ValueError naming the method.
- [ ] **Step 2: Run to see them fail.**
- [ ] **Step 3: Implement**; write D20 from the spec's statistics section.
- [ ] **Step 4: Run to see them pass**, then `pytest -q && ruff check . && ruff format --check .`.
- [ ] **Step 5: Commit** `feat(analyses): choose Welch's or the moderated t-test`.

### Task 3: The method in the link and the comparison

**Files:**
- Modify: `web/src/settings.ts`, `web/src/data/bundle.ts`, `web/src/data/comparison.ts`, `web/src/data/types.ts`, `web/src/steps/compare.ts`, `web/src/components/AppShell.tsx`, `web/src/components/StoredChoices.tsx`, `web/src/components/GenePanel.tsx`
- Test: `web/src/settings.test.ts`, `web/src/data/comparison.test.ts`, `web/src/steps/compare.test.ts`

**Interfaces:**
- Produces: `type Method = "welch" | "moderated"`; `Settings.method`; `CompareKwargs.method?: Method` (absent means Welch); `CompareResult.prior?: { df: number | null; variance: number }`; `comparisonLabel` adds ", moderated t-test"; `withoutMethod(kwargs)`.

- [ ] **Step 1: Write the failing tests**
  - settings: `method=moderated` parses and formats after `paired`; any other value gives Welch and isn't written.
  - comparison: with `method: "moderated"` and no groups, `stored` is null, `kwargs.method` is `"moderated"`, `slug` is `"tumor-vs-normal-moderated"`; with groups too; Welch results unchanged.
  - compare: `comparisonLabel` ends ", moderated t-test" for moderated kwargs.
- [ ] **Step 2: Run to see them fail** — `npm test`.
- [ ] **Step 3: Implement.** `pythonPlan` returns "[]" only when the method is Welch too; the stored-comparison buttons set `method: "welch"`; `GenePlot` sends `withoutMethod(kwargs)`.
- [ ] **Step 4: Run to see them pass** — `npm run lint && npm run typecheck && npm test`.
- [ ] **Step 5: Commit** `feat(web): carry the test method in the link`.

### Task 4: The menu, the prior note and the methods text

**Files:**
- Modify: `web/src/steps/CompareStep.tsx`, `web/src/steps/report.ts`, `web/src/steps/ReportStep.tsx`
- Test: `web/src/steps/report.test.ts`, `web/src/steps/compare.test.ts`

**Interfaces:**
- Consumes: Task 3's `Settings.method`, `CompareResult.prior`.
- Produces: `priorNote(prior, tested): string` in `steps/compare.ts`; `MethodsInput.prior`.

- [ ] **Step 1: Write the failing tests**
  - `priorNote`: finite df → "…adds 4.2 degrees of freedom…"; null df → the shared-variance sentence; 0 → the own-variance sentence.
  - `methodsText`: moderated unpaired names "a moderated t-test as in limma (empirical Bayes; Smyth 2004)" and the prior df; paired names the complete pairs too; Welch unchanged.
- [ ] **Step 2: Run to see them fail.**
- [ ] **Step 3: Implement.** Compare's sentence: "Test each gene with [Welch's t-test | limma's moderated t-test]." (test id `test-method`; paired: "the paired t-test"); the note under the change summary when the result has a prior.
- [ ] **Step 4: Run to see them pass**, then lint and typecheck.
- [ ] **Step 5: Commit** `feat(web): a menu for the test, and the methods text that names it`.

### Task 5: Browser tests

**Files:**
- Modify: `web/e2e/compare.spec.ts`, `web/e2e/report.spec.ts`

- [ ] **Step 1: Write the tests**
  - Picking "limma's moderated t-test" puts `method=moderated` in the link, Python recalculates, and the summary shows the moderated count for tumor vs normal (from Task 2's real-data run).
  - A link with `method=moderated` opens Report with the moderated methods text and a genes file named `GSE10072_tumor-vs-normal-moderated_…`.
- [ ] **Step 2: Build and run them** — `BASE_PATH=/geo-analyzer/ npm run build`, then Playwright on Chromium and WebKit. Expected: pass.
- [ ] **Step 3: Commit** `test(e2e): the moderated t-test in Compare and Report`.

### Task 6: The limma reference check

**Files:**
- Create: `scripts/limma_reference.R`, `tests/test_limma_reference.py`, `tests/reference/limma_gse10072.csv.gz` and `tests/reference/limma_gse10072_priors.json` (made by the R script)
- Modify: `.github/workflows/ci.yml` (the web job runs the test after building the bundle), `PRD.md` (M6 row), `README.md` (status)

- [ ] **Step 1: Write the test**: for tumor vs normal, unpaired and paired, r ≥ 0.999 for t and log2FC, the same top 100 genes by p, and prior df and variance within 1e-6 relative of limma's. It skips without the bundle and fails, naming the R script, without the reference files.
- [ ] **Step 2: Run it** — Expected: FAIL (no reference files).
- [ ] **Step 3: Run limma** — `Rscript scripts/limma_reference.R` (needs a way to run limma that the user approves).
- [ ] **Step 4: Run it** — Expected: PASS.
- [ ] **Step 5: Commit** `test: check the moderated t-test against limma on GSE10072`.
