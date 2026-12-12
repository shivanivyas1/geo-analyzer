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
