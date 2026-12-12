# M3: Python Analysis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every analysis the six steps need (quality, sample map, group comparison, pathways) as tested Python that gives the same numbers at build time and in the browser, with the demo's results precomputed into the bundle.

**Architecture:** The statistics live in pure numpy/scipy functions (arrays in, arrays out), checked against SciPy, statsmodels and scikit-learn. A thin layer, `analyses.py`, turns a bundle plus JSON arguments into columnar JSON. The browser worker and the `export` command both call it, so a precomputed result and a live result are the same bytes. CI reruns every precomputed result under Pyodide and requires agreement within 1e-6. Nothing changes on screen; M4 draws these results.

**Tech Stack:** Python ≥ 3.12 and Pyodide 314.0.8 (Python 3.14.2, NumPy 2.4.6, SciPy 1.18.0); pytest with statsmodels and scikit-learn as references; Node with the `pyodide` npm package for the CI check; MSigDB Hallmark gene sets 2026.2.Hs.

**Spec:** `PRD.md` (v3), sections 6, 7, 10, 11 and 13. Decision log: `docs/analysis_decisions.md`.

## Global Constraints

- Runs on CPython ≥ 3.12 and in Pyodide 314.0.8 (Python 3.14.2, NumPy 2.4.6, SciPy 1.18.0).
- Core modules import only numpy, scipy, pandas and the standard library. `browser`, `analyses` and every module they import never import pandas: the worker doesn't load it. Functions take bytes, text or arrays, never URLs, and start no threads or subprocesses.
- JavaScript never computes statistics.
- Methods, from PRD §7:
  - **Quality:** Pearson correlation between samples. A sample is flagged when its median correlation to the others is more than 3 scaled MADs below the median across samples. Flags are advice; samples are never removed automatically.
  - **Sample map:** PCA on all genes, centered per gene, not scaled; PCs 1–10. PCs 1–5 are tested against each trait (Kruskal–Wallis for categories, Spearman for numbers), BH-adjusted.
  - **Compare:**
    - log2FC = mean(B) − mean(A) on log2 values; paired, it is the mean of the within-patient differences. Group A is the reference.
    - Welch's t (the default), or a paired t on complete pairs only. Paired only when samples match one-to-one by patient.
    - BH FDR across all tested genes.
    - A gene with fewer than 3 values in a group, or zero variance in both groups, is "not tested".
    - Default cutoffs: FDR < 0.05 and |log2FC| ≥ 1.
  - **Pathways:** a one-sided hypergeometric test of the changed genes against a background of all tested genes. Sets of 10–500 genes; BH across sets; MSigDB Hallmark, matched by Entrez ID.
- **Reference checks in tests:** SciPy (t-tests), statsmodels (BH), scikit-learn (PCA). This plan adds Fisher's exact test for the hypergeometric p-values.
- **Results format:**
  - JSON, one array per column, rows in bundle order (`genes.json`, `samples.json`).
  - A precomputed file is byte-identical to what the worker returns for the same arguments.
  - Nothing written holds a timestamp.
- **Browser and pipeline agree within 1e-6:** relative, with 1e-12 absolute near zero.
- **Decision log:** every default goes into `docs/analysis_decisions.md` with its reason. Numbers there are copied from the pipeline's output, never typed in.
- **Budgets (PRD §10):**
  - Demo data ≤ 8 MB compressed.
  - Python ready ≤ 10 s on a first visit.
  - A recalculation ≤ 3 s. M5 enforces this; this plan reports the timings.
- **Working practice:**
  - Python commands run in `.venv` (`source .venv/bin/activate`).
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  - Each push waits for the owner's go-ahead.
- **Writing style:** the owner wants docs and messages short and plain.

## Review Focus

1. **Missing values.** Later datasets have them; GSE10072 has none. t-tests count values gene by gene. Correlation and PCA use only genes with a value in every included sample. Tests: Tasks 1, 2 and 3.
2. **Too few samples.** If exclusions or a subset leave a group with fewer than 3 samples, or fewer than 3 pairs, the user gets a message that names the group. Never a crash or a table of blanks. Tests: Task 5.
3. **Pairing that isn't one-to-one.** A patient with two samples in one group is refused, and the message names the patient. Test: Task 5.
4. **Untested genes.** Genes that can't be tested reach the app as `null`, never NaN: the JSON encoder refuses NaN, so the call would fail. Test: Task 7.
5. **CPython and Pyodide drifting apart** (SVD signs, summation order, library versions). The data, not the solver, fixes each PC's sign (Task 3), and CI checks every precomputed result under Pyodide (Task 9).

## Choices this plan makes (owner: please check)

- **Gene sets:** MSigDB Hallmark 2026.2.Hs, committed as `data/genesets/h.all.v2026.2.Hs.entrez.gmt`.
  - It is 43,213 bytes, SHA-256 `a26578a72aed3171fffce4d2cda8672c41783f4deb7a3743f16b3f5af82b355e`.
  - It holds 50 sets of 32–200 genes, all identified by Entrez ID.
  - **Precondition for Task 4:** the owner has confirmed that the MSigDB license allows bundling it (PRD §14).
- **`pathways`** returns the up, down and all-changed tables in one call, so the Pathways step can switch direction instantly. The PRD proposed a `direction` argument instead.
- **`gene()`** waits for M4, which designs the gene panel.
- **The manifest** lists precomputed results apart from input files, so the worker downloads only what Python reads.
- **Precision:** results keep full float64 precision. Rounding would shrink the files by about 40%, but a gene near a cutoff could then fall on one side in the table and on the other in Pathways.
- **Size check:** `check-dist` measures `data/` gzipped, as GitHub Pages sends it. I checked that `genes.json` and `expression.f32` both arrive with `Content-Encoding: gzip`. Measured uncompressed, the three comparison tables push `data/` past 8 MB.
- **SciPy in the worker:** it loads with NumPy, before the badge says "ready". It adds about 14 MB on a first visit. If the 10 s budget breaks, the owner decides on the alternative: load SciPy just after "ready".

**Before Task 1:** create branch `m3-python-analysis` from `main` and commit this plan (`docs: M3 plan`).

---

### Task 1: Two-group statistics

**Files:**
- Create: `src/geo_analyzer/stats.py`, `tests/test_stats.py`
- Modify: `pyproject.toml`, `requirements.txt`

**Interfaces:**
- Produces (`geo_analyzer.stats`):

```python
@dataclass(frozen=True)
class TwoGroupTest:  # one value per gene
    log2fc: np.ndarray  # mean_b - mean_a; paired: mean of the B - A differences
    mean_a: np.ndarray
    mean_b: np.ndarray
    t: np.ndarray  # NaN when not tested; positive when B is higher
    p: np.ndarray  # two-sided; NaN when not tested
    n_a: np.ndarray  # values used; paired: complete pairs (n_a == n_b)
    n_b: np.ndarray


def welch_t(a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP) -> TwoGroupTest: ...
def paired_t(a: np.ndarray, b: np.ndarray, min_n: int = MIN_SAMPLES_PER_GROUP) -> TwoGroupTest: ...
def bh_fdr(p: np.ndarray) -> np.ndarray: ...  # NaN stays NaN; BH over the other values
```

  `a` and `b` are genes × samples, with NaN for a missing value. In `paired_t`, column i of `a` and column i of `b` come from the same patient.

- [ ] **Step 1: Add the dependencies.**
  - In `pyproject.toml`, add `scipy>=1.18` to `dependencies` and fix that comment's pointer to "PRD section 4".
  - Add `statsmodels>=0.14` and `scikit-learn>=1.5` to the `dev` extra.
  - Then:

```bash
uv pip compile pyproject.toml --extra dev -o requirements.txt
pip install -r requirements.txt -e .
python -c "import scipy, statsmodels, sklearn"
```

  Expected: `requirements.txt` pins scipy, statsmodels and scikit-learn, and the import exits 0.

- [ ] **Step 2: Write the failing tests** in `tests/test_stats.py`:

```python
import warnings

import numpy as np
import pytest
from scipy import stats
from statsmodels.stats.multitest import multipletests

from geo_analyzer.stats import bh_fdr, paired_t, welch_t


def test_welch_matches_scipy():
    rng = np.random.default_rng(1)
    a, b = rng.normal(8, 1, (200, 7)), rng.normal(8.5, 2, (200, 11))
    result = welch_t(a, b)
    ref = stats.ttest_ind(b, a, axis=1, equal_var=False)
    np.testing.assert_allclose(result.t, ref.statistic, rtol=1e-10)
    np.testing.assert_allclose(result.p, ref.pvalue, rtol=1e-10)
    np.testing.assert_allclose(result.log2fc, b.mean(axis=1) - a.mean(axis=1), rtol=1e-12)


def test_paired_matches_scipy():
    rng = np.random.default_rng(2)
    a = rng.normal(8, 1, (200, 9))
    b = a + rng.normal(0.3, 0.5, (200, 9))
    result = paired_t(a, b)
    ref = stats.ttest_rel(b, a, axis=1)
    np.testing.assert_allclose(result.t, ref.statistic, rtol=1e-10)
    np.testing.assert_allclose(result.p, ref.pvalue, rtol=1e-10)
    np.testing.assert_allclose(result.log2fc, (b - a).mean(axis=1), rtol=1e-12)
    assert (result.n_a == 9).all() and (result.n_b == 9).all()


def test_higher_in_group_b_gives_positive_log2fc_and_t():
    result = welch_t(np.array([[1.0, 2.0, 3.0]]), np.array([[4.0, 5.0, 6.0]]))
    assert result.log2fc[0] == 3.0
    assert result.t[0] == pytest.approx(3 / np.sqrt(2 / 3))


def test_fewer_than_three_values_in_a_group_means_not_tested():
    a = np.array([[1.0, 2.0, np.nan], [1.0, 2.0, 3.0]])
    b = np.array([[4.0, 5.0, 6.0], [4.0, 5.0, 6.0]])
    result = welch_t(a, b)
    assert np.isnan(result.t[0]) and np.isnan(result.p[0])
    assert not np.isnan(result.p[1])
    assert result.n_a.tolist() == [2, 3]


def test_no_variance_in_either_group_means_not_tested():
    a = np.array([[5.0, 5.0, 5.0], [5.0, 5.0, 5.0]])
    b = np.array([[5.0, 5.0, 5.0], [6.0, 7.0, 8.0]])
    result = welch_t(a, b)
    assert np.isnan(result.p[0])  # both groups constant
    assert not np.isnan(result.p[1])  # one group varies: Welch's test still works


def test_missing_values_are_left_out_gene_by_gene():
    rng = np.random.default_rng(3)
    a, b = rng.normal(8, 1, (5, 6)), rng.normal(9, 1, (5, 6))
    a[0, 2] = np.nan
    result = welch_t(a, b)
    ref = stats.ttest_ind(b[0], a[0, [0, 1, 3, 4, 5]], equal_var=False)
    assert result.p[0] == pytest.approx(ref.pvalue, rel=1e-10)
    assert result.n_a.tolist() == [5, 6, 6, 6, 6]


def test_paired_uses_only_pairs_with_both_values():
    result = paired_t(np.array([[1.0, 2.0, 3.0, np.nan]]), np.array([[2.0, 4.0, 6.0, 8.0]]))
    assert result.n_a[0] == 3
    assert (result.log2fc[0], result.mean_a[0], result.mean_b[0]) == (2.0, 2.0, 4.0)


def test_untested_genes_raise_no_warnings():
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        welch_t(np.array([[np.nan] * 3, [5.0] * 3]), np.array([[1.0, 2.0, 3.0], [5.0] * 3]))
        paired_t(np.array([[np.nan] * 3]), np.array([[1.0, 2.0, 3.0]]))
        bh_fdr(np.array([np.nan, np.nan]))


def test_bh_matches_statsmodels():
    p = np.random.default_rng(4).uniform(size=500) ** 3
    np.testing.assert_allclose(bh_fdr(p), multipletests(p, method="fdr_bh")[1], rtol=1e-12)


def test_bh_leaves_untested_genes_out():
    fdr = bh_fdr(np.array([0.01, np.nan, 0.04, 0.03]))
    np.testing.assert_allclose(fdr, [0.03, np.nan, 0.04, 0.04])
```

- [ ] **Step 3: Run them.** `pytest tests/test_stats.py -q`. Expected: FAIL, `ModuleNotFoundError: No module named 'geo_analyzer.stats'`.

- [ ] **Step 4: Implement `stats.py`.**
  - Count, mean and variance (ddof=1) per gene over non-missing values, with masks and `np.errstate`, so untested genes raise no warnings.
  - **Welch:**
    - se² = var_a/n_a + var_b/n_b, and t = (mean_b − mean_a)/se.
    - Welch–Satterthwaite df; p = 2·`scipy.stats.t.sf(|t|, df)`.
  - **Paired:**
    - d = b − a over the pairs where both values exist; t = mean(d)/(sd(d)/√n), with df = n − 1.
    - `mean_a` and `mean_b` cover the same pairs.
  - **Not tested:** n_a or n_b < `min_n`, or se = 0 (paired: sd(d) = 0).
  - **`bh_fdr`:** over the non-NaN p-values, sort them and take p·m/rank. Then take a running minimum from the largest rank down, and cap at 1.

- [ ] **Step 5: Run.** `pytest tests/test_stats.py -q`, then `pytest -q && ruff format . && ruff check .`. Expected: 10 passed, then the whole suite passes and lint is clean.

- [ ] **Step 6: Commit:** `feat(stats): Welch and paired t-tests and Benjamini–Hochberg, checked against SciPy and statsmodels`.

---

### Task 2: Quality: sample correlations and outlier flags

**Files:**
- Modify: `src/geo_analyzer/qc.py`, `src/geo_analyzer/config.py` (`OUTLIER_MADS = 3.0`), `tests/test_qc.py`

**Interfaces:**
- Produces (`geo_analyzer.qc`):

```python
def sample_correlations(matrix: np.ndarray) -> np.ndarray:
    ...
    # samples x samples Pearson r, over the genes with a value in every sample


def median_correlations(correlations: np.ndarray) -> np.ndarray:
    ...
    # each sample's median r to the other samples


def flag_outliers(values: np.ndarray, n_mads: float = OUTLIER_MADS) -> tuple[np.ndarray, float]:
    ...
    # (flags, cutoff): flagged when value < median - n_mads x scaled MAD
```

- [ ] **Step 1: Add these tests** to `tests/test_qc.py` (merge the imports with the file's own):

```python
import numpy as np
import pytest

from geo_analyzer.qc import flag_outliers, median_correlations, sample_correlations


def test_correlations_are_pearson_between_samples():
    m = np.random.default_rng(5).normal(size=(50, 4))
    np.testing.assert_allclose(sample_correlations(m), np.corrcoef(m, rowvar=False), rtol=1e-12)


def test_genes_missing_in_any_sample_are_left_out_of_correlations():
    m = np.random.default_rng(6).normal(size=(50, 4))
    m[0, 1] = np.nan
    expected = np.corrcoef(m[1:], rowvar=False)
    np.testing.assert_allclose(sample_correlations(m), expected, rtol=1e-12)


def test_median_correlation_leaves_out_the_sample_itself():
    corr = np.array([[1.0, 0.9, 0.8], [0.9, 1.0, 0.7], [0.8, 0.7, 1.0]])
    np.testing.assert_allclose(median_correlations(corr), [0.85, 0.8, 0.75])


def test_a_sample_far_below_the_others_is_flagged():
    flags, cutoff = flag_outliers(np.array([0.95, 0.96, 0.94, 0.95, 0.97, 0.80]))
    assert flags.tolist() == [False, False, False, False, False, True]
    # median 0.95; MAD 0.01, scaled by 1.4826 to match a standard deviation for normal data
    assert cutoff == pytest.approx(0.95 - 3 * 1.482602218505602 * 0.01)


def test_identical_samples_raise_no_flags():
    flags, cutoff = flag_outliers(np.full(5, 0.95))
    assert not flags.any()
    assert cutoff == pytest.approx(0.95)
```

- [ ] **Step 2: Run.** `pytest tests/test_qc.py -q`. Expected: FAIL, `ImportError: cannot import name 'flag_outliers'`.
- [ ] **Step 3: Implement.**
  - Drop genes with any missing value, then use `np.corrcoef(..., rowvar=False)`.
  - Use `scipy.stats.median_abs_deviation(values, scale="normal")` for the scaled MAD.
  - A value is flagged only when it is strictly below the cutoff.
  - Update the module docstring.
- [ ] **Step 4: Run.** `pytest -q && ruff format . && ruff check .`. Expected: all pass; lint clean.
- [ ] **Step 5: Commit:** `feat(qc): sample correlations and outlier flags`.

---

### Task 3: Sample map: PCA and PC–trait tests

**Files:**
- Create: `src/geo_analyzer/pca.py`, `tests/test_pca.py`
- Modify: `src/geo_analyzer/config.py` (`PCA_COMPONENTS = 10`, `PCA_TRAIT_PCS = 5`)

**Interfaces:**
- Consumes: `bh_fdr` (Task 1).
- Produces (`geo_analyzer.pca`):

```python
@dataclass(frozen=True)
class Pca:
    scores: np.ndarray  # samples x k
    variance_explained: np.ndarray  # k fractions of the total variance


def pca(matrix: np.ndarray, n_components: int = PCA_COMPONENTS) -> Pca: ...
def trait_associations(
    scores: np.ndarray, traits: Mapping[str, Sequence], n_pcs: int = PCA_TRAIT_PCS
) -> dict[str, list]: ...  # columns: trait, pc (1-based), test, statistic, p, fdr
```

- **`pca` rules:**
  - Use the genes with a value in every sample, and center each gene.
  - Take the SVD (`np.linalg.svd`, `full_matrices=False`) of the samples × genes matrix.
  - k = min(n_components, n_samples − 1, n_genes).
  - `variance_explained` = s² / Σ s², summed over all singular values.
  - **Sign:** in each component, the gene with the largest absolute loading is positive.
- **`trait_associations` rules:**
  - A trait is numeric when every non-missing value is an int or a float (not a bool), and then it gets `"spearman"`. Otherwise it gets `"kruskal"` (Kruskal–Wallis).
  - Samples with a missing value are left out of that trait's tests. Traits with fewer than 2 distinct values are skipped.
  - Rows go trait by trait, in the given order, with PCs ascending.
  - A test SciPy can't compute gets NaN for its p-value. `fdr` = `bh_fdr` over all rows.

- [ ] **Step 1: Write the failing tests** in `tests/test_pca.py`:

```python
import numpy as np
import pytest
from scipy import stats
from sklearn.decomposition import PCA

from geo_analyzer.pca import pca, trait_associations
from geo_analyzer.stats import bh_fdr


def test_pca_matches_scikit_learn():
    m = np.random.default_rng(7).normal(size=(300, 12))
    m[:50, :6] += 2.0  # 50 genes higher in half of the samples
    result = pca(m, n_components=5)
    ref = PCA(n_components=5, svd_solver="full").fit(m.T)
    ref_scores = ref.transform(m.T)
    np.testing.assert_allclose(result.variance_explained, ref.explained_variance_ratio_, rtol=1e-10)
    signs = np.sign((result.scores * ref_scores).sum(axis=0))
    np.testing.assert_allclose(result.scores, ref_scores * signs, atol=1e-10)


def test_the_data_not_the_solver_sets_each_component_sign():
    m = np.random.default_rng(8).normal(0, 0.1, (20, 6))
    m[0, 0] = 10.0  # gene 0 dominates PC1, through sample 0
    assert pca(m).scores[0, 0] > 0
    assert pca(-m).scores[0, 0] < 0


def test_components_are_capped_by_samples_and_genes():
    rng = np.random.default_rng(9)
    assert pca(rng.normal(size=(100, 6))).scores.shape == (6, 5)  # samples - 1
    assert pca(rng.normal(size=(3, 6))).scores.shape == (6, 3)  # genes


def test_genes_with_missing_values_are_left_out_of_pca():
    m = np.random.default_rng(10).normal(size=(40, 8))
    m[0, 3] = np.nan
    np.testing.assert_allclose(pca(m, 3).scores, pca(m[1:], 3).scores)


def test_text_traits_use_kruskal_wallis_and_number_traits_spearman():
    scores = np.random.default_rng(11).normal(size=(8, 2))
    traits = {"tissue": ["tumor", "normal"] * 4, "age": [50, 61, 47, 70, 66, 58, 49, 73]}
    table = trait_associations(scores, traits, n_pcs=2)
    assert table["trait"] == ["tissue", "tissue", "age", "age"]
    assert table["pc"] == [1, 2, 1, 2]
    assert table["test"] == ["kruskal", "kruskal", "spearman", "spearman"]
    tumor = np.array(traits["tissue"]) == "tumor"
    kruskal = stats.kruskal(scores[tumor, 0], scores[~tumor, 0])
    assert table["p"][0] == pytest.approx(kruskal.pvalue)
    assert table["p"][2] == pytest.approx(stats.spearmanr(scores[:, 0], traits["age"]).pvalue)
    np.testing.assert_allclose(table["fdr"], bh_fdr(np.array(table["p"])))


def test_missing_trait_values_are_left_out_and_one_value_traits_skipped():
    scores = np.random.default_rng(12).normal(size=(6, 1))
    traits = {"stage": ["IA", "IB", None, "IA", "IB", "IA"], "cohort": ["GSE10072"] * 6}
    table = trait_associations(scores, traits, n_pcs=1)
    assert table["trait"] == ["stage"]
    kept = scores[[0, 1, 3, 4, 5], 0]
    stage = np.array(["IA", "IB", "IA", "IB", "IA"])
    expected = stats.kruskal(kept[stage == "IA"], kept[stage == "IB"]).pvalue
    assert table["p"][0] == pytest.approx(expected)
```

- [ ] **Step 2: Run.** `pytest tests/test_pca.py -q`. Expected: FAIL, `ModuleNotFoundError: No module named 'geo_analyzer.pca'`.
- [ ] **Step 3: Implement `pca.py`.** It follows the rules above. Suppress SciPy's constant-input warnings with `warnings.catch_warnings()`; such a test gets NaN.
- [ ] **Step 4: Run.** `pytest -q && ruff format . && ruff check .`. Expected: all pass; lint clean.
- [ ] **Step 5: Commit:** `feat(pca): sample map with variance explained and PC–trait tests, checked against scikit-learn`.

---

### Task 4: Pathways: Hallmark gene sets and over-representation

**Precondition:** the owner has confirmed the MSigDB license allows bundling the Hallmark file. If it doesn't, stop: this task changes to Reactome (PRD §7).

**Files:**
- Create: `data/genesets/h.all.v2026.2.Hs.entrez.gmt`, `src/geo_analyzer/genesets.py`, `src/geo_analyzer/pathways.py`, `tests/test_pathways.py`
- Modify: `src/geo_analyzer/config.py`, `README.md`

**Interfaces:**
- Consumes: `bh_fdr` (Task 1).
- Produces:

```python
# geo_analyzer.genesets
def parse_gmt(text: str) -> dict[str, list[str]]:
    ...
    # set name -> Entrez IDs in file order; the second column (a URL) is ignored


# geo_analyzer.pathways
def over_representation(
    changed: Collection[str],
    background: Sequence[str],
    gene_sets: Mapping[str, Sequence[str]],
    min_size: int = GENE_SET_MIN,
    max_size: int = GENE_SET_MAX,
) -> dict[str, list]:
    ...
    # columns: name, size, overlap, expected, fold_enrichment, p, fdr, genes; sorted by p, then name
```

- **Config:**
  - `HALLMARK_GMT = Path("data/genesets/h.all.v2026.2.Hs.entrez.gmt")`. It is relative to the repository, like `DEFAULT_DATA_DIR`.
  - `HALLMARK`, a dict with these entries:
    - `name`: "MSigDB Hallmark"
    - `version`: "2026.2.Hs"
    - `url`: the download URL below
    - `sha256`: the checksum above
    - `license`: "CC BY 4.0"
    - `citation`: "Liberzon et al. 2015, Cell Systems, PMID 26771021"
  - `GENE_SET_MIN = 10`, `GENE_SET_MAX = 500`, `DEFAULT_FDR = 0.05`, `DEFAULT_LOG2FC = 1.0`.
- **`over_representation` rules:**
  - Per set: n = the set's genes that are in the background (that is the `size` column), M = the background size, N = the number of changed genes.
  - p = P(X ≥ k) for X ~ Hypergeometric(M, n, N), computed as `scipy.stats.hypergeom.sf(k - 1, M, n, N)`.
  - Sets with n outside [min_size, max_size] are left out.
  - `expected` = N·n/M and `fold_enrichment` = k/expected (NaN when expected is 0).
  - `genes` lists the changed genes in the set, in the set's file order.
  - Raises `ValueError("Every changed gene must be in the background.")` if one isn't.
- **`parse_gmt` errors** (exact):
  - `Gene set line {n} has no genes.`
  - `Gene set {name} appears twice.`
  - `Gene set {name} has a gene ID that is not a number: {id}.`

- [ ] **Step 1: Get the file.**

```bash
mkdir -p data/genesets
curl -fsS -o data/genesets/h.all.v2026.2.Hs.entrez.gmt \
  https://data.broadinstitute.org/gsea-msigdb/msigdb/release/2026.2.Hs/h.all.v2026.2.Hs.entrez.gmt
shasum -a 256 data/genesets/h.all.v2026.2.Hs.entrez.gmt
```

  Expected: `a26578a72aed3171fffce4d2cda8672c41783f4deb7a3743f16b3f5af82b355e`.

- [ ] **Step 2: Write the failing tests** in `tests/test_pathways.py`:

```python
import hashlib
import re
from pathlib import Path

import numpy as np
import pytest
from scipy import stats

from geo_analyzer.config import HALLMARK, HALLMARK_GMT
from geo_analyzer.genesets import parse_gmt
from geo_analyzer.pathways import over_representation
from geo_analyzer.stats import bh_fdr

REPO = Path(__file__).parents[1]


def test_gmt_lines_give_names_and_gene_ids_without_the_url_column():
    text = "SET_A\thttps://example.org/a\t1\t2\t3\nSET_B\t\t4\t5\n"
    assert parse_gmt(text) == {"SET_A": ["1", "2", "3"], "SET_B": ["4", "5"]}


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("SET_A\turl\n", "Gene set line 1 has no genes."),
        ("SET_A\turl\t1\nSET_A\turl\t2\n", "Gene set SET_A appears twice."),
        ("SET_A\turl\t1\tTP53\n", "Gene set SET_A has a gene ID that is not a number: TP53."),
    ],
)
def test_malformed_gmt_is_refused(text, message):
    with pytest.raises(ValueError, match=re.escape(message)):
        parse_gmt(text)


def test_the_committed_hallmark_file_is_the_one_downloaded():
    data = (REPO / HALLMARK_GMT).read_bytes()
    assert hashlib.sha256(data).hexdigest() == HALLMARK["sha256"]
    sizes = [len(genes) for genes in parse_gmt(data.decode()).values()]
    assert (len(sizes), min(sizes), max(sizes)) == (50, 32, 200)


def test_a_worked_example():
    background = [str(i) for i in range(1, 21)]
    table = over_representation({"1", "2", "3", "11"}, background, {"S": background[:10]})
    assert (table["size"], table["overlap"], table["expected"]) == ([10], [3], [2.0])
    # P(X >= 3) for X ~ Hypergeometric(M=20, n=10, N=4) = (120*10 + 210) / 4845
    assert table["p"][0] == pytest.approx(1410 / 4845)
    assert table["genes"] == [["1", "2", "3"]]


def test_p_values_match_fishers_exact_test():
    rng = np.random.default_rng(13)
    background = [str(i) for i in range(1000)]
    sets = {
        f"S{j}": rng.choice(background, size=int(rng.integers(10, 80)), replace=False).tolist()
        for j in range(20)
    }
    changed = set(rng.choice(background, size=100, replace=False).tolist())
    table = over_representation(changed, background, sets)
    for k, n, p in zip(table["overlap"], table["size"], table["p"], strict=True):
        ref = stats.fisher_exact([[k, n - k], [100 - k, 900 - n + k]], alternative="greater")
        assert p == pytest.approx(ref.pvalue, rel=1e-9)
    np.testing.assert_allclose(table["fdr"], bh_fdr(np.array(table["p"])))


def test_size_counts_background_genes_and_the_limits_apply():
    background = [str(i) for i in range(1, 601)]
    sets = {
        "NINE": background[:9],
        "TEN": background[:10],
        "TEN_PLUS_TWO_OUTSIDE": background[:10] + ["9001", "9002"],
        "TOO_BIG": background[:501],
    }
    table = over_representation(set(), background, sets)
    assert table["name"] == ["TEN", "TEN_PLUS_TWO_OUTSIDE"]
    assert (table["size"], table["p"]) == ([10, 10], [1.0, 1.0])
```

- [ ] **Step 3: Run.** `pytest tests/test_pathways.py -q`. Expected: FAIL, `ImportError` (`HALLMARK` is not in config yet).
- [ ] **Step 4: Implement** the config entries, `genesets.py` and `pathways.py`, following the rules above.
- [ ] **Step 5: Credit the data in `README.md`.**
  - Under "Data and citation", add: "Pathway analysis uses the MSigDB Hallmark gene sets, version 2026.2.Hs (Liberzon et al. 2015, Cell Systems, PMID 26771021), under the CC BY 4.0 license. The file is in `data/genesets/`."
  - In "Project layout", change the `data/` line to say that `data/genesets/` is committed.
- [ ] **Step 6: Run.** `pytest -q && ruff format . && ruff check .`. Expected: all pass; lint clean.
- [ ] **Step 7: Commit** the GMT file too: `feat(pathways): Hallmark gene sets and over-representation, checked against Fisher's exact test`.

---

### Task 5: Choosing each analysis's samples

**Files:**
- Create: `src/geo_analyzer/selection.py`, `tests/test_selection.py`

**Interfaces:**
- Produces (`geo_analyzer.selection`):

```python
def included_samples(
    samples: Mapping[str, Sequence],
    excluded: Sequence[str] = (),
    min_n: int = MIN_SAMPLES_PER_GROUP,
) -> np.ndarray: ...  # column indices kept, in bundle order


def comparison_groups(
    samples: Mapping[str, Sequence],
    trait: str,
    group_a: str,
    group_b: str,
    subset: Mapping[str, str] | None = None,
    paired: bool = False,
    excluded: Sequence[str] = (),
    min_n: int = MIN_SAMPLES_PER_GROUP,
) -> tuple[np.ndarray, np.ndarray]:
    ...
    # column indices of A and B in bundle order; paired: A[i] and B[i] are one patient, patients sorted
```

- **Checks, in this order.** The messages are exact, because the app shows them.
  1. `Unknown sample: {id}.`
  2. `Unknown trait: {trait}.`, for the trait and for any subset trait.
  3. `Can't compare by {trait}: it holds numbers, not groups.`
  4. `Choose two different groups.`
  5. `No samples have {trait} = {value}.`: the value is absent from the whole dataset.
  6. `Only {n} samples have {trait} = {value}; at least {min_n} are needed.`: checked after the subset and the exclusions.
  7. When paired:
     - `Can't pair the samples: patient {pid} has {k} samples with {trait} = {value}.`
     - `Only {n} patients have a sample in both groups; at least {min_n} pairs are needed.`
- **`included_samples` check:** `Only {n} samples are left after the exclusions; at least {min_n} are needed.`

- [ ] **Step 1: Write the failing tests** in `tests/test_selection.py`:

```python
import re

import pytest

from geo_analyzer.selection import comparison_groups, included_samples

SAMPLES = {
    "sample_id": ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"],
    "patient_id": ["p1", "p1", "p2", "p2", "p3", "p3", "p4", "p5"],
    "tissue": ["tumor", "normal", "tumor", "normal", "tumor", "normal", "tumor", "normal"],
    "smoking": ["current", "current", "never", "never", "current", "current", "never", "never"],
    "age": [60, 60, 52, 52, 71, 71, 66, 58],
}


def groups(**kwargs):
    a, b = comparison_groups(SAMPLES, **kwargs)
    return a.tolist(), b.tolist()


def test_each_group_holds_the_samples_with_its_value():
    assert groups(trait="tissue", group_a="normal", group_b="tumor") == ([1, 3, 5, 7], [0, 2, 4, 6])


def test_excluded_samples_are_left_out():
    a, _ = groups(trait="tissue", group_a="normal", group_b="tumor", excluded=["s8"])
    assert a == [1, 3, 5]


def test_a_subset_limits_both_groups():
    kwargs = {"trait": "smoking", "group_a": "never", "group_b": "current"}
    assert groups(**kwargs, subset={"tissue": "tumor"}, min_n=2) == ([2, 6], [0, 4])


def test_a_group_left_with_too_few_samples_is_refused():
    message = "Only 2 samples have tissue = normal; at least 3 are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        groups(trait="tissue", group_a="normal", group_b="tumor", excluded=["s6", "s8"])


def test_pairs_are_matched_by_patient():
    paired = groups(trait="tissue", group_a="normal", group_b="tumor", paired=True)
    assert paired == ([1, 3, 5], [0, 2, 4])  # p1, p2, p3; p4 and p5 have no partner


def test_pairing_refuses_a_patient_with_two_samples_in_one_group():
    samples = {**SAMPLES, "patient_id": ["p1", "p1", "p2", "p2", "p3", "p3", "p4", "p3"]}
    message = "Can't pair the samples: patient p3 has 2 samples with tissue = normal."
    with pytest.raises(ValueError, match=re.escape(message)):
        comparison_groups(samples, "tissue", "normal", "tumor", paired=True)


def test_pairing_needs_three_complete_pairs():
    message = "Only 2 patients have a sample in both groups; at least 3 pairs are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        groups(trait="tissue", group_a="normal", group_b="tumor", paired=True, excluded=["s1"])


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"group_a": "tumor", "group_b": "tumor"}, "Choose two different groups."),
        ({"group_a": "normal", "group_b": "blood"}, "No samples have tissue = blood."),
        (
            {"trait": "age", "group_a": "60", "group_b": "52"},
            "Can't compare by age: it holds numbers, not groups.",
        ),
        ({"trait": "stage", "group_a": "IA", "group_b": "IB"}, "Unknown trait: stage."),
        ({"subset": {"stage": "IA"}}, "Unknown trait: stage."),
        ({"excluded": ["s99"]}, "Unknown sample: s99."),
    ],
)
def test_impossible_requests_are_refused_with_a_reason(kwargs, message):
    request = {"trait": "tissue", "group_a": "normal", "group_b": "tumor", **kwargs}
    with pytest.raises(ValueError, match=re.escape(message)):
        comparison_groups(SAMPLES, **request)


def test_quality_and_sample_map_need_three_samples():
    assert included_samples(SAMPLES, ["s1"]).tolist() == [1, 2, 3, 4, 5, 6, 7]
    message = "Only 2 samples are left after the exclusions; at least 3 are needed."
    with pytest.raises(ValueError, match=re.escape(message)):
        included_samples(SAMPLES, ["s1", "s2", "s3", "s4", "s5", "s6"])
```

- [ ] **Step 2: Run.** `pytest tests/test_selection.py -q`. Expected: FAIL, `ModuleNotFoundError: No module named 'geo_analyzer.selection'`.
- [ ] **Step 3: Implement `selection.py`.** It uses the checks above, in that order.
- [ ] **Step 4: Run.** `pytest -q && ruff format . && ruff check .`. Expected: all pass; lint clean (`ruff format` wraps the long parametrize line).
- [ ] **Step 5: Commit:** `feat(compare): choose each group's samples, with pairs matched by patient`.

---

### Task 6: Bundle format 2: gene sets and traits

**Files:**
- Modify (Python): `src/geo_analyzer/bundle.py`, `src/geo_analyzer/export.py`, `src/geo_analyzer/config.py` (`TRAITS = ("tissue", "smoking", "sex", "age", "stage")`), `src/geo_analyzer/__main__.py`
- Modify (tests): `tests/conftest.py`, `tests/test_bundle.py`, `tests/test_export.py`, `tests/test_cli.py`
- Modify (web): `web/src/data/bundle.ts`, `web/src/data/bundle.test.ts`

**Interfaces:**
- Consumes: `parse_gmt`, `HALLMARK_GMT`, `HALLMARK` (Task 4).
- Produces:
  - **`bundle.py`:**
    - `BUNDLE_FORMAT_VERSION = 2` and `GENE_SETS_FILE = "gene_sets.json"`, stored as `{"name": [...], "gene_ids": [[...], ...]}`.
    - `Bundle` gains `gene_sets: dict[str, list[str]]` (name → Entrez IDs, in file order).
    - `read_bundle` fills it. When the two lists differ in length, it raises the usual mismatch error.
  - **`export_bundle(processed_dir: Path, out_dir: Path, gene_sets_file: Path = HALLMARK_GMT) -> dict`:**
    - It writes `gene_sets.json` and lists it in `manifest["files"]`.
    - The manifest gains `"traits"` (the `TRAITS` present in the samples, in that order) and `"gene_sets": {**HALLMARK, "file": <file name>}`. `software` gains `"scipy"`.
    - It refuses a file whose SHA-256 is not `HALLMARK["sha256"]`, with: `ValueError(f"{path} is not the Hallmark {version} file (checksum mismatch).")`.
  - **CLI:** `export --gene-sets PATH`, defaulting to `HALLMARK_GMT`.
  - **Web:** `BUNDLE_FORMAT_VERSION = 2`, and `format_version: 2` in `Manifest`.
  - **`tests/conftest.py`:** `REPO = Path(__file__).parents[1]`, plus a fixture `export_mini` returning `export(processed, out) -> dict`, which calls `export_bundle(processed, out, gene_sets_file=REPO / HALLMARK_GMT)`. `mini_bundle_dir` uses it.

- [ ] **Step 1: Update the tests first.**
  - **`tests/test_export.py`, `test_manifest_describes_the_dataset_and_checksums_each_file`:**
    - expect `format_version == 2`;
    - expect files `{"expression.f32", "genes.json", "samples.json", "gene_sets.json"}`;
    - expect software `{"geo_analyzer", "numpy", "pandas", "python", "scipy"}`;
    - add `assert manifest["traits"] == ["tissue", "smoking", "sex", "age", "stage"]` and `assert manifest["gene_sets"]["version"] == "2026.2.Hs"`.
  - **`tests/test_export.py`, `test_exporting_twice_gives_identical_files`:** export again through `export_mini`.
  - **`tests/test_export.py`, new tests:**

```python
def test_gene_sets_are_stored_column_by_column(mini_bundle_dir):
    gene_sets = json.loads((mini_bundle_dir / "gene_sets.json").read_text())
    assert list(gene_sets) == ["name", "gene_ids"]
    assert len(gene_sets["name"]) == 50
    assert gene_sets["name"][0] == "HALLMARK_ADIPOGENESIS"
    assert gene_sets["gene_ids"][0][:2] == ["19", "11194"]


def test_export_refuses_gene_sets_that_are_not_the_hallmark_file(mini_bundle_dir, tmp_path):
    other = tmp_path / "other.gmt"
    other.write_text("SET_A\turl\t1\t2\n")
    with pytest.raises(ValueError, match="checksum mismatch"):
        export_bundle(tmp_path / "processed" / "GSE10072", tmp_path / "out", gene_sets_file=other)
```

  - **`tests/test_bundle.py`:**
    - In `test_a_newer_bundle_format_is_refused`, use format 3 and `match="format 3"`.
    - Add:

```python
def test_reading_a_bundle_gives_back_its_gene_sets(files):
    gene_sets = read_bundle(files).gene_sets
    assert len(gene_sets) == 50
    assert gene_sets["HALLMARK_ADIPOGENESIS"][:2] == ["19", "11194"]
```

  - **`tests/test_cli.py`:** define `REPO = Path(__file__).parents[1]` at the top. The export test passes `"--gene-sets", str(REPO / HALLMARK_GMT)`.
  - **`web/src/data/bundle.test.ts`:** the fixture manifest uses `format_version: 2`; the "newer format" test uses 3 and expects "uses format 3; this version reads format 2".

- [ ] **Step 2: Run.** `pytest tests/test_export.py tests/test_bundle.py -q` and `cd web && npm test`. Expected: the updated and new tests FAIL (format 1, no `gene_sets.json`).
- [ ] **Step 3: Implement** the Interfaces above.
- [ ] **Step 4: Run everything.**

```bash
pytest -q && ruff format . && ruff check .
scripts/build_web_assets.sh
cd web && npm run lint && npm run typecheck && npm test && npm run e2e -- --project=chromium --project=webkit
```

  Expected: all pass, and Playwright reports 28 passed (14 per browser). The rebuilt bundle is format 2.

- [ ] **Step 5: Commit:** `feat(bundle): format 2 carries the Hallmark gene sets and the list of traits`.

---

### Task 7: The worker's analysis functions

**Files:**
- Create: `src/geo_analyzer/analyses.py`, `tests/test_analyses.py`
- Modify: `src/geo_analyzer/browser.py`, `tests/test_browser.py`, `tests/conftest.py`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces (`geo_analyzer.analyses`):

```python
FUNCTIONS: dict[str, Callable[..., dict]]


# "sample_quartiles", "qc", "pca", "compare", "pathways", "versions"; each takes the bundle first
def run(bundle: Bundle, name: str, kwargs: Mapping[str, object] | None = None) -> str:
    ...
    # compact JSON (separators=(",", ":"), allow_nan=False); NaN becomes null.
    # Unknown name: ValueError("Unknown function: {name}")
```

- **What each function returns.** Keys are exact, and float lists hold `null` where a value is NaN.
  - **`qc(excluded=[])`:**
    - per included sample: `sample_id`, `min`, `q1`, `median`, `q3`, `max`, `median_correlation`, `outlier` (bool);
    - `outlier_cutoff` (one number);
    - `correlation`: one list per included sample.
  - **`pca(excluded=[])`:**
    - `sample_id`;
    - `scores`: one list per PC, over `sample_id`;
    - `variance_explained`;
    - `associations`: Task 3's columns, over `manifest["traits"]`.
  - **`compare(trait, group_a, group_b, subset=None, paired=False, excluded=[])`:**
    - `samples_a` and `samples_b`: the sample IDs used, in pair order when paired;
    - per gene, in `genes.json` order: `log2fc`, `mean_a`, `mean_b`, `t`, `p`, `fdr`, `n_a`, `n_b`.
  - **`pathways(comparison, fdr=DEFAULT_FDR, log2fc=DEFAULT_LOG2FC)`:**
    - `comparison` holds `compare`'s arguments.
    - `background` is the count of tested genes.
    - Changed genes are tested, have FDR < `fdr`, and have |log2FC| ≥ `log2fc`. They are "up" or "down" by the sign of log2FC.
    - Returns `background`, `changed: {"up", "down", "all"}` (counts), and `up`, `down` and `all`, each with Task 4's columns.
  - **`versions()`:** `python`, `numpy`, `scipy`, `geo_analyzer`.
  - **`sample_quartiles()`:** unchanged; it keeps M2's Quality chart working until M4 switches it to `qc`.
- **`browser.call(name, kwargs_json)`:** first the existing "No dataset loaded yet." check, then `run(_current, name, json.loads(kwargs_json))`.

- [ ] **Step 1: Add the toy bundle** to `tests/conftest.py`:

```python
@pytest.fixture
def toy_bundle() -> Bundle:
    """6 patients, each with a tumor and a normal sample; 40 genes. Genes 1-10 are 2 log2
    units higher in tumors; gene 40 is the same everywhere, so it can't be tested."""
    rng = np.random.default_rng(42)
    matrix = rng.normal(8.0, 0.3, (40, 12))
    matrix[:10, 0::2] += 2.0  # even columns are the tumors
    matrix[39] = 5.0
    samples = {
        "sample_id": [f"s{i}" for i in range(1, 13)],
        "patient_id": [f"p{i // 2 + 1}" for i in range(12)],
        "tissue": ["tumor", "normal"] * 6,
        "smoking": ["current"] * 6 + ["never"] * 6,
        "age": [50 + 2 * (i // 2) for i in range(12)],
    }
    genes = {
        "gene_id": [str(i) for i in range(1, 41)],
        "gene_symbol": [f"G{i}" for i in range(1, 41)],
    }
    gene_sets = {
        "SET_UP": [str(i) for i in range(1, 13)],  # genes 1-10 plus two unchanged ones
        "SET_OTHER": [str(i) for i in range(20, 36)],
    }
    manifest = {
        "accession": "TOY",
        "n_genes": 40,
        "n_samples": 12,
        "traits": ["tissue", "smoking", "age"],
    }
    return Bundle(
        manifest=manifest, matrix=matrix, samples=samples, genes=genes, gene_sets=gene_sets
    )
```

- [ ] **Step 2: Write the failing tests** in `tests/test_analyses.py`:

```python
import json

import numpy as np

from geo_analyzer.analyses import run
from geo_analyzer.stats import bh_fdr

TUMOR_VS_NORMAL = {"trait": "tissue", "group_a": "normal", "group_b": "tumor"}


def call(bundle, name, **kwargs):
    return json.loads(run(bundle, name, kwargs))


def test_compare_gives_one_row_per_gene_with_tumor_higher_positive(toy_bundle):
    result = call(toy_bundle, "compare", **TUMOR_VS_NORMAL)
    assert result["samples_a"] == ["s2", "s4", "s6", "s8", "s10", "s12"]
    assert len(result["log2fc"]) == 40
    assert min(result["log2fc"][:10]) > 1.5
    tested = [i for i, p in enumerate(result["p"]) if p is not None]
    expected = bh_fdr(np.array([result["p"][i] for i in tested]))
    np.testing.assert_allclose([result["fdr"][i] for i in tested], expected)


def test_genes_that_cannot_be_tested_come_back_as_null(toy_bundle):
    text = run(toy_bundle, "compare", TUMOR_VS_NORMAL)
    result = json.loads(text)
    assert (result["t"][39], result["p"][39], result["fdr"][39]) == (None, None, None)
    assert "NaN" not in text


def test_paired_compare_lines_up_each_patient(toy_bundle):
    result = call(toy_bundle, "compare", **TUMOR_VS_NORMAL, paired=True)
    assert result["samples_a"] == ["s2", "s4", "s6", "s8", "s10", "s12"]
    assert result["samples_b"] == ["s1", "s3", "s5", "s7", "s9", "s11"]
    assert result["n_a"] == [6] * 40


def test_qc_covers_only_the_included_samples(toy_bundle):
    result = call(toy_bundle, "qc", excluded=["s1"])
    assert len(result["sample_id"]) == 11 and "s1" not in result["sample_id"]
    assert [len(result["correlation"]), len(result["correlation"][0])] == [11, 11]
    assert len(result["outlier"]) == 11


def test_pca_links_the_first_component_to_tissue(toy_bundle):
    result = call(toy_bundle, "pca")
    assert len(result["scores"][0]) == 12
    table = result["associations"]
    row = list(zip(table["trait"], table["pc"], strict=True)).index(("tissue", 1))
    assert table["p"][row] < 0.01


def test_pathways_finds_the_set_holding_the_changed_genes(toy_bundle):
    result = call(toy_bundle, "pathways", comparison=TUMOR_VS_NORMAL)
    assert result["changed"] == {"up": 10, "down": 0, "all": 10}
    assert result["background"] == 39
    assert (result["up"]["name"][0], result["up"]["overlap"][0]) == ("SET_UP", 10)


def test_pathways_with_no_changed_genes_gives_p_of_one(toy_bundle):
    result = call(toy_bundle, "pathways", comparison=TUMOR_VS_NORMAL, log2fc=5.0)
    assert result["changed"]["all"] == 0
    assert set(result["all"]["p"]) == {1.0}


def test_versions_name_each_package(toy_bundle):
    assert set(call(toy_bundle, "versions")) == {"python", "numpy", "scipy", "geo_analyzer"}
```

  Add this to `tests/test_browser.py`:

```python
def test_call_runs_an_analysis_on_the_loaded_dataset(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    kwargs = {"trait": "tissue", "group_a": "normal", "group_b": "tumor"}
    result = json.loads(browser.call("compare", json.dumps(kwargs)))
    assert result["samples_a"] == ["GSM0000002", "GSM0000004", "GSM0000006"]
    assert len(result["log2fc"]) == 3
```

- [ ] **Step 3: Run.** `pytest tests/test_analyses.py tests/test_browser.py -q`. Expected: FAIL, `ModuleNotFoundError: No module named 'geo_analyzer.analyses'`.
- [ ] **Step 4: Implement.**
  - `analyses.py` is wiring only: selection (Task 5), then a core function (Tasks 1–4), then lists via `.tolist()`, and NaN becomes `None`. No numpy scalars reach `json.dumps`.
  - `browser.py` delegates to `run`, and its docstring now mentions SciPy.
- [ ] **Step 5: Run.** `pytest -q && ruff format . && ruff check .`. Expected: all pass, including `test_the_browser_module_loads_without_pandas`; lint clean.
- [ ] **Step 6: Commit:** `feat(browser): quality, sample map, comparison, pathways and versions for the web app`.

---

### Task 8: Precomputed results in the bundle

**Files:**
- Modify (Python): `src/geo_analyzer/config.py`, `src/geo_analyzer/export.py`, `src/geo_analyzer/__main__.py`
- Modify (tests): `tests/conftest.py`, `tests/test_export.py`, `tests/test_cli.py`, `tests/test_real_data.py`
- Modify (web): `web/scripts/check-dist.mjs`

**Interfaces:**
- Consumes: `run` (Task 7), `read_bundle` (Task 6).
- Produces:
  - **Config:**

```python
PRECOMPUTED_COMPARISONS = {  # the first is the default comparison
    "GSE10072": {
        "tumor-vs-normal": {
            "trait": "tissue",
            "group_a": "normal",
            "group_b": "tumor",
            "subset": None,
            "paired": False,
            "excluded": [],
        },
        "tumor-vs-normal-paired": {
            "trait": "tissue",
            "group_a": "normal",
            "group_b": "tumor",
            "subset": None,
            "paired": True,
            "excluded": [],
        },
        "current-vs-never-tumors": {
            "trait": "smoking",
            "group_a": "never",
            "group_b": "current",
            "subset": {"tissue": "tumor"},
            "paired": False,
            "excluded": [],
        },
    },
}
```

  - **`export_bundle(processed_dir, out_dir, gene_sets_file=HALLMARK_GMT, comparisons: Mapping[str, Mapping] | None = None) -> dict`:**
    - `None` means `PRECOMPUTED_COMPARISONS.get(accession, {})`.
    - Results are computed with `run` on the bundle as `read_bundle` returns it, so they come from the same float32 values the browser gets.
    - Files, in this order: `qc.json` and `pca.json`, each with id `"default"` and kwargs `{"excluded": []}`. Then, for each comparison: `compare.<id>.json` (the comparison's kwargs) and `pathways.<id>.json` (kwargs `{"comparison": <those>, "fdr": 0.05, "log2fc": 1.0}`).
    - `manifest["results"]` gets one entry per file: `{"id", "function", "kwargs", "file", "bytes", "sha256"}`.
    - `manifest["default_comparison"]` is the first comparison's id, or `None`.
    - `manifest["files"]` keeps the inputs only, because those are all the worker downloads.
  - **`describe_results(out_dir: Path, manifest: dict) -> list[str]`** gives one line per result, for the CLI:
    - `quality: {n} possible outliers` (adding ` ({ids})` when n > 0);
    - `{id}: {tested:,} genes tested, {changed:,} changed ({up:,} up, {down:,} down); {sig} of {sets} gene sets at FDR < 0.05`.
  - **`check-dist.mjs`:**
    - It counts `data/` gzipped: `gzipSync` like the app budget.
    - Its comment says GitHub Pages sends both `.json` and `.f32` gzipped (checked 2026-12-12).
    - It prints `Data: N bytes gzipped (budget 8,000,000 bytes)`.

- [ ] **Step 1: Write the failing tests.**
  - **`tests/conftest.py`:** add a fixture `mini_comparisons` returning `{"tumor-vs-normal": PRECOMPUTED_COMPARISONS["GSE10072"]["tumor-vs-normal"]}`, because the mini data has only 2 complete pairs. `export_mini` takes it and passes `comparisons=mini_comparisons`.
  - **`tests/test_export.py`** (imports `run` from `geo_analyzer.analyses` and `read_bundle` from `geo_analyzer.bundle`):

```python
def test_each_precomputed_result_is_what_the_worker_returns(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    files = {path.name: path.read_bytes() for path in mini_bundle_dir.iterdir()}
    bundle = read_bundle(files)
    assert [result["file"] for result in manifest["results"]] == [
        "qc.json",
        "pca.json",
        "compare.tumor-vs-normal.json",
        "pathways.tumor-vs-normal.json",
    ]
    for result in manifest["results"]:
        data = files[result["file"]]
        assert data.decode() == run(bundle, result["function"], result["kwargs"])
        assert (result["bytes"], result["sha256"]) == (len(data), hashlib.sha256(data).hexdigest())


def test_the_worker_downloads_only_the_inputs(mini_bundle_dir):
    manifest = json.loads((mini_bundle_dir / "manifest.json").read_text())
    assert set(manifest["files"]) == {
        "expression.f32",
        "samples.json",
        "genes.json",
        "gene_sets.json",
    }
    assert manifest["default_comparison"] == "tumor-vs-normal"
```

  - **`tests/test_cli.py`:** the export test takes the `monkeypatch` and `mini_comparisons` fixtures. It calls `monkeypatch.setitem(PRECOMPUTED_COMPARISONS, "GSE10072", mini_comparisons)`, then asserts that the output contains `quality:`, `tumor-vs-normal:` and `genes tested`.
  - **`tests/test_real_data.py`:** define `REPO = Path(__file__).parents[1]`, and add a module fixture `gse10072_bundle` that writes the prepared data and exports it with `gene_sets_file=REPO / HALLMARK_GMT`. The counts come from PRD §8. Then:

```python
@pytest.mark.network
def test_gse10072_bundle_has_the_three_demo_comparisons(gse10072_bundle):
    results = {
        (r["function"], r["id"]): json.loads((gse10072_bundle / r["file"]).read_text())
        for r in json.loads((gse10072_bundle / "manifest.json").read_text())["results"]
    }
    tvn = results["compare", "tumor-vs-normal"]
    assert (len(tvn["samples_a"]), len(tvn["samples_b"])) == (49, 58)
    assert len(results["compare", "tumor-vs-normal-paired"]["samples_a"]) == 33
    cvn = results["compare", "current-vs-never-tumors"]
    assert (len(cvn["samples_a"]), len(cvn["samples_b"])) == (16, 24)
    assert len(results["pathways", "tumor-vs-normal"]["all"]["name"]) == 50
```

- [ ] **Step 2: Run.** `pytest tests/test_export.py tests/test_cli.py -q`. Expected: FAIL (`KeyError: 'results'`, and the CLI output lacks the summary).
- [ ] **Step 3: Implement** the config entry, `export_bundle`, `describe_results`, the CLI lines and `check-dist.mjs`.
- [ ] **Step 4: Run everything, on the real data too.**

```bash
pytest -q && ruff format . && ruff check .
pytest --run-network tests/test_real_data.py -q
scripts/build_web_assets.sh
cd web && npm run build
```

  Expected:
  - pytest passes, and the network tests pass.
  - The build script prints a quality line and one line per comparison. **Copy those lines into the ledger:** Task 10 quotes them.
  - `npm run build` prints a data size under 8,000,000 bytes gzipped. Record it.

- [ ] **Step 5: Commit:** `feat(export): the demo bundle carries precomputed quality, sample map, comparisons and pathways`.

---

### Task 9: Python in the browser: SciPy in the worker, and a Pyodide run in CI

**Files:**
- Create: `src/geo_analyzer/agreement.py`, `tests/test_agreement.py`, `web/scripts/pyodide-check.mjs`
- Modify: `web/src/python/worker.ts`, `web/package.json`, `.github/workflows/ci.yml`, `README.md`

**Interfaces:**
- Consumes: `browser.load_bundle` and `browser.call` (Task 7); `manifest["results"]` (Task 8).
- Produces:
  - **`geo_analyzer.agreement`:**

```python
def differences(
    live_json: str, stored_json: str, rel_tol: float = 1e-6, abs_tol: float = 1e-12
) -> list[str]: ...
```

    - Returns `[]` when the two agree: numbers within `math.isclose(rel_tol, abs_tol)`, bools compared as bools, and everything else equal.
    - Otherwise it returns at most 20 messages:
      - `"{path}: {live!r} vs {stored!r}"`
      - `"{path}: {n} items vs {m}"`
      - `"{path}: keys {sorted} vs {sorted}"`
    - Paths look like `log2fc[17]` or `up.name[2]`.
  - **`npm run check:pyodide`**, which runs `node scripts/pyodide-check.mjs public`:
    1. Load Pyodide from the npm package. Its packages come from the CDN once, then stay cached in `node_modules/pyodide`.
    2. `loadPackage(["numpy", "scipy"])`, then install `public/py/geo_analyzer.whl` the way `worker.ts` does (`unpackArchive` into purelib).
    3. Write `manifest.json` and every file in `manifest.files` into `/bundle/GSE10072`, then `browser.load_bundle`.
    4. For each `manifest.results` entry, time `browser.call(function, JSON.stringify(kwargs))` and compare it with the stored file through `agreement.differences`.
    5. Print `✓ <file> (<ms> ms)`, or `✗ <file>` followed by its differences. Exit 1 if anything differs.
  - **`worker.ts`:**
    - `loadPackage(["numpy", "scipy"])`, with progress text "Loading NumPy and SciPy…";
    - the ready detail adds `SciPy {version}`;
    - the header comment mentions SciPy.
  - **CI, `web` job:** add `npm run check:pyodide` after `npm test`.

- [ ] **Step 1: Write the failing tests** in `tests/test_agreement.py`:

```python
import json

from geo_analyzer.agreement import differences


def test_identical_results_agree():
    text = '{"a":[1.5,null,"x",true],"b":{"c":2}}'
    assert differences(text, text) == []


def test_numbers_within_one_millionth_agree():
    assert differences('{"p":[1.0000005,1e-13]}', '{"p":[1.0,0.0]}') == []


def test_numbers_further_apart_are_listed():
    assert differences('{"p":[1.00001]}', '{"p":[1.0]}') == ["p[0]: 1.00001 vs 1.0"]


def test_null_where_a_number_was_stored_is_listed():
    assert differences('{"t":[null]}', '{"t":[2.0]}') == ["t[0]: None vs 2.0"]


def test_shape_differences_are_listed():
    found = differences('{"a":[1],"b":{"c":1}}', '{"a":[1,2],"b":{"d":1}}')
    assert found == ["a: 1 items vs 2", "b: keys ['c'] vs ['d']"]


def test_at_most_twenty_differences_are_listed():
    live, stored = json.dumps({"x": [1.0] * 50}), json.dumps({"x": [2.0] * 50})
    assert len(differences(live, stored)) == 20
```

- [ ] **Step 2: Run.** `pytest tests/test_agreement.py -q`. Expected: FAIL, `ModuleNotFoundError`.
- [ ] **Step 3: Implement `agreement.py`.** Run `pytest -q && ruff format . && ruff check .`. Expected: all pass.
- [ ] **Step 4: Write `pyodide-check.mjs` and the `check:pyodide` script.** Rebuild with `scripts/build_web_assets.sh` so the wheel holds `agreement.py`.
- [ ] **Step 5: Watch the check fail on a wrong number.**

```bash
cd web
rm -rf "$TMPDIR/check-red" && cp -R public "$TMPDIR/check-red"
python3 - "$TMPDIR/check-red/data/GSE10072/compare.tumor-vs-normal.json" <<'EOF'
import json, sys
path = sys.argv[1]
result = json.load(open(path))
result["log2fc"][0] += 0.001
open(path, "w").write(json.dumps(result, separators=(",", ":")))
EOF
node scripts/pyodide-check.mjs "$TMPDIR/check-red"; echo "exit=$?"
```

  Expected: `✗ compare.tumor-vs-normal.json` with a `log2fc[0]: … vs …` line, ✓ for the other results, and `exit=1`.

- [ ] **Step 6: Run the real check.** `npm run check:pyodide`. Expected: ✓ for all 8 results and exit 0.
  - Record every timing in the ledger.
  - A `compare` or `pathways` call over 3,000 ms is a note for M5, not a failure here.
- [ ] **Step 7: Update the worker.** Then run:

```bash
npm run lint && npm run typecheck && npm test
npm run e2e -- --project=chromium --project=webkit --reporter=json > "$TMPDIR/e2e.json"
```

  Expected: lint and types clean; 28 passed. Read `python-ready-ms` from the JSON for each browser and record it against the 10 s budget.

- [ ] **Step 8: Update CI and the README.**
  - In CI, add `npm run check:pyodide` to the `web` job.
  - Under the README's "Web app" commands, add: `npm run check:pyodide   # Pyodide recomputes the demo's results; they must match the pipeline's`.
- [ ] **Step 9: Commit:** `feat(web): the worker loads SciPy, and CI checks Pyodide's results against the pipeline's`.

---

### Task 10: Decision log, status and PRD

**Files:**
- Modify: `docs/analysis_decisions.md`, `README.md`, `PRD.md`

- [ ] **Step 1: Add D10–D16 to `docs/analysis_decisions.md`.**
  - Use the file's format: Decision, Alternatives, Why, Effect. Keep each entry short.
  - Effect numbers come only from the export lines recorded in Task 8 and the timings from Task 9.
  - Mention in the intro that numbers also come from the `export` command's output.

| Entry | Decision | Why (the gist) | Alternatives |
|---|---|---|---|
| D10 | Welch's t by default; paired t on complete pairs only; log2FC = B − A; "not tested" rules | Welch doesn't assume equal variances (tumors vary more). Pairing removes patient-to-patient differences, but only 33 of 74 patients have both samples | Student's t; Mann–Whitney; limma's moderated t (M6) |
| D11 | Benjamini–Hochberg across tested genes | It controls the share of false positives among the genes called changed. It is standard for expression studies | Bonferroni (too strict for 12,502 tests); Storey's q-value (an extra tuning choice) |
| D12 | Flag samples by median correlation, 3 scaled MADs; flags are advice | A sample unlike the rest (degraded RNA, a label swap) correlates less with everyone. The median and MAD aren't pulled by the outliers themselves | PCA distance; clustering; automatic removal (hides decisions) |
| D13 | PCA on all genes, centered, not scaled; the data fixes the sign | Every gene is on the same log2 scale, so scaling would inflate noise. A fixed sign means the browser and the pipeline draw the same map | Scaling genes; only the most variable genes |
| D14 | PCs 1–5 against traits: Kruskal–Wallis for categories, Spearman for numbers; BH | Neither test assumes normally distributed scores. It shows which traits drive the main differences | ANOVA or Pearson (assume normality) |
| D15 | Over-representation on Hallmark: background = tested genes; 10–500 genes; FDR < 0.05 and abs(log2FC) ≥ 1 | Simple to explain. A tested-gene background avoids inflated enrichment. 50 curated, low-redundancy sets give clear results | GSEA (later); GO (thousands of overlapping sets); Reactome |
| D16 | Precomputed results are the worker's exact output, at full precision | Precomputed and live results can't disagree. A gene near a cutoff falls on the same side in the table and in Pathways | Rounded numbers (smaller files) |

- [ ] **Step 2: Update `README.md` and `PRD.md`.**
  - README status: "Milestone 3 (Python analysis) done. Next: Milestone 4, the six steps on the demo; the visual style is chosen with you first."
  - PRD, M3 row: "M3 ✓ … | Done <date>", in the format of M1 and M2.
  - PRD §6: `pathways(comparison, fdr, log2fc)` returns up, down and all; `gene()` comes in M4.
  - PRD §7 Pathways and §14: the gene sets are MSigDB Hallmark 2026.2.Hs, CC BY 4.0, committed in `data/genesets/`; the license item is resolved.
- [ ] **Step 3: Check that the numbers match their source.** Every number in D10–D16's Effect lines must appear in the ledger's export lines or timings. Then run `pytest -q && ruff format . && ruff check .`. Expected: all pass.
- [ ] **Step 4: Commit:** `docs: M3 analysis decisions and status`.

---

### Task 11: Ship (after the final review; the owner's go-ahead for each push)

- [ ] **Step 1: Push the branch.** `git push -u origin m3-python-analysis`, then `gh run watch`. Expected:
  - `test` passes on 3.12 and 3.14;
  - `web` passes: lint, types, Vitest, `check:pyodide`, build and Playwright in three browsers. Record the CI's check timings and data size.
- [ ] **Step 2: Merge and deploy.** Fast-forward `main` to the branch and push `main`. Expected: CI passes again, and `deploy` publishes the site.
- [ ] **Step 3: Check the live site.**

```bash
cd web && E2E_BASE_URL=https://shivanivyas1.github.io/geo-analyzer/ npx playwright test --project=chromium --reporter=json > "$TMPDIR/live.json"
```

  Expected: 14 passed.
  - Report `python-ready-ms` against the 10 s first-visit budget.
  - If it's over, report it with the option of loading SciPy after "ready". The owner decides; it is M5's to build.
