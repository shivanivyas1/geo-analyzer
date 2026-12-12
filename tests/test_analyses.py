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
