import json
from dataclasses import replace

import numpy as np
import pytest
from scipy import stats as scipy_stats

from geo_analyzer import analyses
from geo_analyzer.analyses import run
from geo_analyzer.bundle import read_bundle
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


# --- What the Compare step's figures need (decision D17) ---

NORMAL_THEN_TUMOR = [1, 3, 5, 7, 9, 11, 0, 2, 4, 6, 8, 10]  # toy columns: group A, then group B


def changed_toy(toy_bundle, change):
    """The toy bundle with ``change(matrix)`` applied to a copy of its matrix."""
    matrix = toy_bundle.matrix.copy()
    change(matrix)
    return replace(toy_bundle, matrix=matrix)


def test_compare_counts_the_tested_genes(toy_bundle):
    assert call(toy_bundle, "compare", **TUMOR_VS_NORMAL)["tested"] == 39


def test_mean_all_is_each_genes_mean_over_the_compared_samples(toy_bundle):
    result = call(toy_bundle, "compare", **TUMOR_VS_NORMAL)
    np.testing.assert_allclose(result["mean_all"], toy_bundle.matrix.mean(axis=1))
    current = call(toy_bundle, "compare", **TUMOR_VS_NORMAL, subset={"smoking": "current"})
    np.testing.assert_allclose(current["mean_all"], toy_bundle.matrix[:, :6].mean(axis=1))


def test_mean_all_ignores_missing_values(toy_bundle):
    bundle = changed_toy(toy_bundle, lambda m: m.__setitem__((0, 0), np.nan))
    result = call(bundle, "compare", **TUMOR_VS_NORMAL)
    assert result["mean_all"][0] == pytest.approx(np.nanmean(bundle.matrix[0]))


def test_p_histogram_puts_the_tested_p_values_in_20_bins(toy_bundle):
    result = call(toy_bundle, "compare", **TUMOR_VS_NORMAL)
    tested_p = [p for p in result["p"] if p is not None]
    histogram = result["p_histogram"]
    assert histogram["counts"] == np.histogram(tested_p, bins=20, range=(0, 1))[0].tolist()
    assert sum(histogram["counts"]) == 39
    np.testing.assert_allclose(histogram["edges"], np.linspace(0, 1, 21))


def test_top_genes_hold_the_smallest_p_values_higher_in_b_first(toy_bundle, monkeypatch):
    monkeypatch.setattr(analyses, "HEATMAP_GENES", 6)

    def lower_in_tumors(matrix):
        matrix[20:23, 0::2] -= 3.0

    bundle = changed_toy(toy_bundle, lower_in_tumors)
    result = call(bundle, "compare", **TUMOR_VS_NORMAL)
    p, lfc = result["p"], result["log2fc"]
    tested = [i for i, value in enumerate(p) if value is not None]
    first6 = sorted(tested, key=lambda i: (p[i], i))[:6]
    top = result["top_genes"]
    assert {lfc[i] > 0 for i in top["gene_index"]} == {True, False}  # both directions
    assert top["gene_index"] == [i for i in first6 if lfc[i] > 0] + [
        i for i in first6 if lfc[i] <= 0
    ]
    for gene, row in zip(top["gene_index"], top["z"], strict=True):
        values = bundle.matrix[gene, NORMAL_THEN_TUMOR]
        assert row == pytest.approx(scipy_stats.zscore(values, ddof=1))


def test_top_gene_z_scores_skip_missing_values(toy_bundle):
    bundle = changed_toy(toy_bundle, lambda m: m.__setitem__((0, 1), np.nan))
    top = call(bundle, "compare", **TUMOR_VS_NORMAL)["top_genes"]
    row = top["z"][top["gene_index"].index(0)]
    assert row[0] is None  # column 1 (s2) is the first sample of group A
    values = bundle.matrix[0, NORMAL_THEN_TUMOR]
    expected = scipy_stats.zscore(values, ddof=1, nan_policy="omit")
    assert row[1:] == pytest.approx(expected[1:].tolist())


def test_untested_genes_are_listed_with_the_reason(toy_bundle):
    unpaired = call(toy_bundle, "compare", **TUMOR_VS_NORMAL)
    assert unpaired["not_tested"] == {
        "gene_index": [39],
        "reason": ["no variation in either group"],
    }
    paired = call(toy_bundle, "compare", **TUMOR_VS_NORMAL, paired=True)
    assert paired["not_tested"]["reason"] == ["the paired differences don't vary"]


def test_a_group_with_too_few_values_is_named(toy_bundle):
    bundle = changed_toy(toy_bundle, lambda m: m.__setitem__((0, [1, 3, 5, 7]), np.nan))
    for paired, reason in [
        (False, "fewer than 3 values in normal"),
        (True, "fewer than 3 complete pairs"),
    ]:
        not_tested = call(bundle, "compare", **TUMOR_VS_NORMAL, paired=paired)["not_tested"]
        assert not_tested["reason"][not_tested["gene_index"].index(0)] == reason


# --- The moderated t-test (decision D20) ---

MODERATED = {**TUMOR_VS_NORMAL, "method": "moderated"}


@pytest.mark.parametrize("paired", [False, True])
def test_moderated_compare_reports_its_prior(toy_bundle, paired):
    welch = call(toy_bundle, "compare", **TUMOR_VS_NORMAL, paired=paired)
    moderated = call(toy_bundle, "compare", **MODERATED, paired=paired)
    assert moderated["prior"]["df"] == pytest.approx(1.26, abs=0.01)
    assert moderated["prior"]["variance"] > 0
    assert moderated["log2fc"] == welch["log2fc"]
    assert moderated["t"][0] != pytest.approx(welch["t"][0])


def test_welch_compare_has_no_prior(toy_bundle):
    """So the stored results, all Welch's, stay as they were."""
    assert "prior" not in call(toy_bundle, "compare", **TUMOR_VS_NORMAL)
    assert "prior" not in call(toy_bundle, "compare", **TUMOR_VS_NORMAL, method="welch")


@pytest.mark.parametrize("paired", [False, True])
def test_moderated_compare_tests_genes_that_dont_vary(toy_bundle, paired):
    result = call(toy_bundle, "compare", **MODERATED, paired=paired)
    assert (result["t"][39], result["p"][39]) == (0.0, 1.0)
    assert result["tested"] == 40
    assert result["not_tested"] == {"gene_index": [], "reason": []}


def test_pathways_and_gene_take_the_method(toy_bundle):
    sets = call(toy_bundle, "pathways", comparison=MODERATED)
    assert sets["background"] == 40  # gene 40 is tested too
    gene = call(toy_bundle, "gene", gene_id="1", comparison=MODERATED)
    assert gene == call(toy_bundle, "gene", gene_id="1", comparison=TUMOR_VS_NORMAL)


def test_an_unknown_method_is_refused(toy_bundle):
    with pytest.raises(ValueError, match="Unknown test method: student"):
        call(toy_bundle, "compare", **TUMOR_VS_NORMAL, method="student")


# --- One gene's values per group, for the gene panel (decision D18) ---

QUARTILE_KEYS = ("min", "q1", "median", "q3", "max")


def test_gene_gives_each_groups_values_and_quartiles(toy_bundle):
    result = call(toy_bundle, "gene", gene_id="1", comparison=TUMOR_VS_NORMAL)
    normal, tumor = result["groups"]
    assert (result["gene_id"], result["paired"]) == ("1", False)
    assert normal["name"] == "normal"
    assert normal["sample_id"] == [f"s{i}" for i in range(2, 13, 2)]
    assert normal["values"] == toy_bundle.matrix[0, 1::2].tolist()
    expected = np.percentile(normal["values"], [0, 25, 50, 75, 100])
    assert [normal[key] for key in QUARTILE_KEYS] == pytest.approx(expected.tolist())
    assert tumor["name"] == "tumor"
    assert tumor["values"] == toy_bundle.matrix[0, 0::2].tolist()


def test_gene_follows_the_pairs(toy_bundle):
    paired = {**TUMOR_VS_NORMAL, "paired": True}
    result = call(toy_bundle, "gene", gene_id="1", comparison=paired)
    stats = call(toy_bundle, "compare", **paired)
    assert result["paired"] is True
    assert result["groups"][0]["sample_id"] == stats["samples_a"]
    assert result["groups"][1]["sample_id"] == stats["samples_b"]


def test_gene_leaves_missing_values_out_of_the_quartiles(toy_bundle):
    bundle = changed_toy(toy_bundle, lambda m: m.__setitem__((0, 1), np.nan))
    normal = call(bundle, "gene", gene_id="1", comparison=TUMOR_VS_NORMAL)["groups"][0]
    assert normal["values"][0] is None
    assert normal["median"] == pytest.approx(np.nanmedian(bundle.matrix[0, 1::2]))


def test_an_unknown_gene_is_refused(toy_bundle):
    with pytest.raises(ValueError, match="No gene with Entrez ID 999 in this dataset."):
        run(toy_bundle, "gene", {"gene_id": "999", "comparison": TUMOR_VS_NORMAL})


def _bundle_and_files(folder):
    files = {path.name: path.read_bytes() for path in folder.iterdir() if path.is_file()}
    return read_bundle(files), files


def test_self_check_finds_no_differences_in_a_fresh_bundle(mini_bundle_dir):
    bundle, files = _bundle_and_files(mini_bundle_dir)
    stored = json.loads(files["compare.tumor-vs-normal.json"])
    assert call(bundle, "self_check", stored=stored) == {
        "comparison": "tumor-vs-normal",
        "genes": bundle.manifest["n_genes"],
        "differences": [],
    }


def test_self_check_lists_a_stored_value_that_differs(mini_bundle_dir):
    bundle, files = _bundle_and_files(mini_bundle_dir)
    stored = json.loads(files["compare.tumor-vs-normal.json"])
    first = next(i for i, value in enumerate(stored["log2fc"]) if value is not None)
    stored["log2fc"][first] += 0.5
    differences = call(bundle, "self_check", stored=stored)["differences"]
    assert differences[0].startswith(f"log2fc[{first}]: ")


def test_self_check_needs_a_stored_default_comparison(toy_bundle):
    with pytest.raises(ValueError, match="No stored default comparison to check."):
        call(toy_bundle, "self_check", stored={})
