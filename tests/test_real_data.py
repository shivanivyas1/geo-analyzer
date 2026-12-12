"""Acceptance tests on the real GSE10072 download (run with: pytest --run-network).

Expected numbers come from the study's own description on GEO (58 tumor and 49 non-tumor
tissues from 20 never, 26 former and 28 current smokers) and from the PRD (sections 4.1
and 8).
"""

import json
from pathlib import Path

import pytest

from geo_analyzer.config import HALLMARK_GMT
from geo_analyzer.export import export_bundle
from geo_analyzer.fetch import fetch_series
from geo_analyzer.prepare import prepare_dataset, write_prepared

REPO = Path(__file__).parents[1]


@pytest.fixture(scope="module")
def gse10072(tmp_path_factory):
    raw_dir = tmp_path_factory.mktemp("raw")
    fetch_series("GSE10072", raw_dir)
    return prepare_dataset("GSE10072", raw_dir)


@pytest.fixture(scope="module")
def gse10072_bundle(gse10072, tmp_path_factory):
    processed = tmp_path_factory.mktemp("processed") / "GSE10072"
    write_prepared(gse10072, processed)
    out = tmp_path_factory.mktemp("bundle")
    export_bundle(processed, out, gene_sets_file=REPO / HALLMARK_GMT)
    return out


@pytest.mark.network
def test_gse10072_has_the_published_samples_and_patients(gse10072):
    summary = gse10072.summary

    assert summary["samples"] == 107
    assert summary["tissue_counts"] == {"normal": 49, "tumor": 58}
    assert summary["patients"] == 74
    assert summary["complete_pairs"] == 33


@pytest.mark.network
def test_gse10072_patient_smoking_status_matches_the_study_description(gse10072):
    per_patient = gse10072.metadata.drop_duplicates("patient_id")["smoking"].value_counts()

    assert per_patient.to_dict() == {"current": 28, "former": 26, "never": 20}


@pytest.mark.network
def test_gse10072_values_are_already_log2(gse10072):
    assert gse10072.summary["log_scale"]["needs_log2"] is False


@pytest.mark.network
def test_gse10072_has_every_hg_u133a_probe(gse10072):
    assert gse10072.summary["annotation"]["probes_total"] == 22283
    assert gse10072.summary["platform"] == "GPL96"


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
