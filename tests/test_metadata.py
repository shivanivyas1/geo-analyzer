import pytest

from geo_analyzer.geo_parse import parse_series_matrix
from geo_analyzer.metadata import harmonize_gse10072, harmonize_metadata


@pytest.fixture
def raw_samples(mini_matrix_text):
    return parse_series_matrix(mini_matrix_text).samples


def test_gse10072_samples_get_standard_columns(raw_samples):
    metadata = harmonize_gse10072(raw_samples)

    row = metadata.loc["GSM0000002"]
    assert row["patient_id"] == "GT00001"
    assert row["tissue"] == "normal"
    assert row["smoking"] == "current"
    assert row["sex"] == "female"
    assert row["age"] == 65
    assert row["stage"] == "IA"
    assert row["cohort"] == "GSE10072"


def test_gse10072_tissue_and_smoking_counts_match_the_fixture(raw_samples):
    metadata = harmonize_gse10072(raw_samples)

    assert metadata["tissue"].value_counts().to_dict() == {"tumor": 3, "normal": 3}
    assert sorted(metadata["smoking"].unique()) == ["current", "former", "never"]
    assert metadata["patient_id"].nunique() == 4


def test_unknown_smoking_label_is_an_error_not_a_guess(raw_samples):
    raw_samples.loc["GSM0000001", "Cigarette Smoking Status"] = "Occasional Smoker"

    with pytest.raises(ValueError, match="Occasional Smoker"):
        harmonize_gse10072(raw_samples)


def test_title_and_source_must_agree_on_tissue(raw_samples):
    raw_samples.loc["GSM0000001", "title"] = "Normal Lung_GT00001"  # source says tumor

    with pytest.raises(ValueError, match="GSM0000001"):
        harmonize_gse10072(raw_samples)


def test_title_without_patient_id_is_an_error(raw_samples):
    raw_samples.loc["GSM0000003", "title"] = "Lung Tumor"

    with pytest.raises(ValueError, match="title"):
        harmonize_gse10072(raw_samples)


def test_missing_characteristic_column_is_an_error(raw_samples):
    raw_samples = raw_samples.drop(columns=["Gender"])

    with pytest.raises(ValueError, match="Gender"):
        harmonize_gse10072(raw_samples)


def test_dispatch_by_accession_uses_the_matching_mapping(raw_samples):
    metadata = harmonize_metadata("GSE10072", raw_samples)

    assert metadata.loc["GSM0000005", "tissue"] == "tumor"


def test_dispatch_for_unmapped_accession_explains_what_to_do(raw_samples):
    with pytest.raises(ValueError, match="GSE99999"):
        harmonize_metadata("GSE99999", raw_samples)
