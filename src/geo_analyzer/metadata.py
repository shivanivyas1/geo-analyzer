"""Turn each study's raw GEO sample descriptions into one standard table.

Every GEO study describes its samples differently ("Cigarette Smoking Status: Never Smoked"
in one, "smoking: never" in another). Each cohort therefore gets one small mapping
function here that produces the same standard columns:

    patient_id, tissue (tumor|normal), smoking (never|former|current), sex, age, stage,
    cohort, title

Mappings are strict on purpose: a value we have not seen before raises an error instead
of being guessed, because a silently mislabeled sample corrupts every downstream result.
"""

from __future__ import annotations

from collections.abc import Callable

import pandas as pd

GSE10072_TISSUE_FROM_SOURCE = {
    "Adenocarcinoma of the Lung": "tumor",
    "Normal Lung Tissue": "normal",
}
GSE10072_TISSUE_FROM_TITLE = {"Lung Tumor": "tumor", "Normal Lung": "normal"}
GSE10072_SMOKING = {
    "Current Smoker": "current",
    "Former Smoker": "former",
    "Never Smoked": "never",
}
SEX = {"Female": "female", "Male": "male"}


def harmonize_metadata(accession: str, raw_samples: pd.DataFrame) -> pd.DataFrame:
    """Map a study's raw sample table (from ``parse_series_matrix``) to the standard columns."""
    try:
        harmonizer = HARMONIZERS[accession]
    except KeyError:
        raise ValueError(
            f"No metadata mapping is defined for {accession} yet. Add a harmonize_* "
            "function for it in geo_analyzer/metadata.py and register it in HARMONIZERS."
        ) from None
    return harmonizer(raw_samples)


def harmonize_gse10072(raw: pd.DataFrame) -> pd.DataFrame:
    """Standard metadata for GSE10072 (Landi et al. 2008, lung adenocarcinoma and smoking).

    * tissue comes from the source name and is cross-checked against the sample title
      ("Lung Tumor_GT00006" / "Normal Lung_GT00006");
    * patient_id is the part of the title after the last underscore ("GT00006"), which is
      what links a patient's tumor and normal samples.
    """
    _require_columns(
        raw,
        [
            "title",
            "source_name_ch1",
            "Gender",
            "Age at Diagnosis",
            "Cigarette Smoking Status",
            "Stage",
        ],
    )
    title = raw["title"].astype(str).str.strip()
    tissue_label, patient_id = _split_title(title)

    tissue = _map_values(
        raw["source_name_ch1"], GSE10072_TISSUE_FROM_SOURCE, "tissue (source name)"
    )
    tissue_from_title = _map_values(tissue_label, GSE10072_TISSUE_FROM_TITLE, "tissue (title)")
    disagree = tissue.index[tissue != tissue_from_title]
    if len(disagree):
        raise ValueError(
            f"Sample title and source name disagree about tissue for: {list(disagree)}"
        )

    age = pd.to_numeric(raw["Age at Diagnosis"], errors="coerce")
    if age.isna().any():
        raise ValueError(f"Age is missing or not a number for: {list(raw.index[age.isna()])}")

    metadata = pd.DataFrame(index=raw.index)
    metadata["patient_id"] = patient_id
    metadata["tissue"] = tissue
    metadata["smoking"] = _map_values(
        raw["Cigarette Smoking Status"], GSE10072_SMOKING, "smoking status"
    )
    metadata["sex"] = _map_values(raw["Gender"], SEX, "sex")
    metadata["age"] = age
    metadata["stage"] = raw["Stage"].astype(str).str.strip()
    metadata["cohort"] = "GSE10072"
    metadata["title"] = title
    return metadata


HARMONIZERS: dict[str, Callable[[pd.DataFrame], pd.DataFrame]] = {
    "GSE10072": harmonize_gse10072,
}


# ------------------------------------------------------------------------ helpers


def _require_columns(raw: pd.DataFrame, columns: list[str]) -> None:
    missing = [column for column in columns if column not in raw.columns]
    if missing:
        raise ValueError(f"Sample table is missing expected column(s): {missing}")


def _split_title(title: pd.Series) -> tuple[pd.Series, pd.Series]:
    """Split "Lung Tumor_GT00006" into ("Lung Tumor", "GT00006")."""
    parts = title.str.rsplit("_", n=1, expand=True)
    if parts.shape[1] != 2 or parts.isna().any().any():
        bad = (
            list(title.index)
            if parts.shape[1] != 2
            else list(title.index[parts.isna().any(axis=1)])
        )
        raise ValueError(
            f"Unexpected sample title format for {bad}: expected '<tissue>_<patient id>'."
        )
    return parts[0].str.strip(), parts[1].str.strip()


def _map_values(values: pd.Series, mapping: dict[str, str], field: str) -> pd.Series:
    """Translate labels with ``mapping``; any label not in the mapping is an error."""
    cleaned = values.astype(str).str.strip()
    unknown = sorted(set(cleaned) - set(mapping))
    if unknown:
        raise ValueError(
            f"Unexpected {field} value(s): {unknown}. Add them to the mapping in "
            "geo_analyzer/metadata.py; values are never guessed."
        )
    return cleaned.map(mapping)
