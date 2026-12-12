"""Acceptance tests on the real GSE10072 download (run with: pytest --run-network).

Expected numbers come from the study's own description on GEO (58 tumor and 49 non-tumor
tissues from 20 never, 26 former and 28 current smokers) and from the PRD (section 4.1).
"""

import pytest

from geo_analyzer.fetch import fetch_series
from geo_analyzer.prepare import prepare_dataset


@pytest.fixture(scope="module")
def gse10072(tmp_path_factory):
    raw_dir = tmp_path_factory.mktemp("raw")
    fetch_series("GSE10072", raw_dir)
    return prepare_dataset("GSE10072", raw_dir)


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
