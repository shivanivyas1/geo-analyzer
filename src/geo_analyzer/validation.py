"""Check a dataset before any analysis runs.

Analysis is only as good as its input. These checks catch broken files, mislabeled or
missing samples, and impossible comparisons, and say exactly what is wrong. Nothing is
dropped or fixed silently: problems are *errors* (analysis must stop) or *warnings*
(analysis may continue, but the issue is reported).
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass, field

import pandas as pd

from geo_analyzer.config import MIN_SAMPLES_PER_GROUP

MSG_NON_NUMERIC = "Expression matrix contains non-numeric values. Please check the input file."
MSG_METADATA_SAMPLES_MISSING = "Some metadata samples do not exist in the expression matrix."
MSG_NO_GROUP_COLUMN = (
    "No group column was detected. Please select the column containing experimental groups."
)
MSG_TOO_FEW_GROUPS = "Differential expression requires at least two groups."


@dataclass
class ValidationReport:
    """Errors stop the analysis; warnings are shown but do not; info holds useful counts."""

    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    info: dict[str, object] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return not self.errors

    def merge(self, other: ValidationReport) -> ValidationReport:
        return ValidationReport(
            errors=self.errors + other.errors,
            warnings=self.warnings + other.warnings,
            info={**self.info, **other.info},
        )


class ValidationError(Exception):
    """Raised when a dataset has validation errors; ``.report`` lists them."""

    def __init__(self, report: ValidationReport):
        super().__init__("\n".join(report.errors))
        self.report = report


def validate_expression(expression: pd.DataFrame) -> ValidationReport:
    """Check the expression matrix (rows = probes or genes, columns = samples)."""
    report = ValidationReport()
    if expression.empty:
        report.errors.append("The expression matrix is empty: no probes/genes or no samples found.")
        return report
    report.info["n_rows"] = int(expression.shape[0])
    report.info["n_samples"] = int(expression.shape[1])

    ids = expression.index.to_series()
    if ids.isna().any() or (ids.astype(str).str.strip() == "").any():
        report.errors.append("Some rows have no probe/gene identifier.")
    duplicated_ids = expression.index[expression.index.duplicated()].unique()
    if len(duplicated_ids):
        report.errors.append(f"Duplicate probe/gene IDs: {_preview(duplicated_ids)}")
    duplicated_samples = expression.columns[expression.columns.duplicated()].unique()
    if len(duplicated_samples):
        report.errors.append(f"Duplicate sample names: {_preview(duplicated_samples)}")

    non_numeric = [
        str(column)
        for column, dtype in expression.dtypes.items()
        if not pd.api.types.is_numeric_dtype(dtype)
    ]
    if non_numeric:
        report.errors.append(f"{MSG_NON_NUMERIC} Columns: {_preview(non_numeric)}")
        return report

    n_missing = int(expression.isna().sum().sum())
    report.info["missing_values"] = n_missing
    if n_missing:
        report.warnings.append(f"Missing values detected: {n_missing}")
    return report


def validate_sample_matching(expression: pd.DataFrame, metadata: pd.DataFrame) -> ValidationReport:
    """Every expression sample needs metadata, and every metadata sample needs expression."""
    report = ValidationReport()
    duplicated = metadata.index[metadata.index.duplicated()].unique()
    if len(duplicated):
        report.errors.append(f"Duplicate sample IDs in metadata: {_preview(duplicated)}")

    in_metadata, in_expression = set(metadata.index), set(expression.columns)
    absent_from_expression = sorted(in_metadata - in_expression)
    if absent_from_expression:
        report.errors.append(f"{MSG_METADATA_SAMPLES_MISSING} {_preview(absent_from_expression)}")
    without_metadata = sorted(in_expression - in_metadata)
    if without_metadata:
        report.errors.append(
            f"Some expression samples have no metadata: {_preview(without_metadata)}"
        )
    return report


def validate_groups(metadata: pd.DataFrame, group_column: str) -> ValidationReport:
    """Check the column that defines the groups to compare (e.g. ``tissue``)."""
    report = ValidationReport()
    if group_column not in metadata.columns:
        report.errors.append(f"{MSG_NO_GROUP_COLUMN} (looked for '{group_column}')")
        return report

    labels = metadata[group_column]
    empty = labels.isna() | (labels.astype(str).str.strip() == "")
    if empty.any():
        report.errors.append(
            f"Some samples have an empty group label in '{group_column}': "
            f"{_preview(metadata.index[empty])}"
        )
    sizes = labels[~empty].value_counts()
    report.info["group_sizes"] = {str(group): int(count) for group, count in sizes.items()}
    if len(sizes) < 2:
        report.errors.append(MSG_TOO_FEW_GROUPS)
    return report


def validate_comparison(
    metadata: pd.DataFrame,
    group_column: str,
    group_a: str,
    group_b: str,
    *,
    min_per_group: int = MIN_SAMPLES_PER_GROUP,
    paired_by: str | None = None,
) -> ValidationReport:
    """Check that group_a vs group_b can be compared (optionally as matched pairs)."""
    report = validate_groups(metadata, group_column)
    if not report.ok:
        return report

    sizes = report.info["group_sizes"]
    for group in (group_a, group_b):
        if group not in sizes:
            report.errors.append(
                f"Group '{group}' was not found in column '{group_column}'. "
                f"Available groups: {sorted(sizes)}"
            )
        elif sizes[group] < min_per_group:
            report.errors.append(
                f"Group '{group}' has {sizes[group]} sample(s); "
                f"at least {min_per_group} are needed."
            )

    if paired_by is not None and report.ok:
        if paired_by not in metadata.columns:
            report.errors.append(f"Pairing column '{paired_by}' was not found in the metadata.")
            return report
        try:
            pairs = find_complete_pairs(metadata, group_column, group_a, group_b, paired_by)
        except ValueError as error:
            report.errors.append(str(error))
        else:
            report.info["complete_pairs"] = len(pairs)
    return report


def find_complete_pairs(
    metadata: pd.DataFrame, group_column: str, group_a: str, group_b: str, paired_by: str
) -> pd.DataFrame:
    """List the units (e.g. patients) that have exactly one sample in each group.

    Returns columns ``[paired_by, "sample_a", "sample_b"]``, sorted by ``paired_by``.
    A unit with two samples in the same group cannot be paired unambiguously, so it is
    an error rather than a silent choice.
    """
    subset = metadata[metadata[group_column].isin([group_a, group_b])]
    subset = subset[subset[paired_by].notna()]
    counts = subset.groupby([paired_by, group_column]).size().unstack(fill_value=0)
    counts = counts.reindex(columns=[group_a, group_b], fill_value=0)
    ambiguous = counts.index[(counts > 1).any(axis=1)]
    if len(ambiguous):
        raise ValueError(
            f"Cannot pair samples: these '{paired_by}' values have more than one sample in "
            f"the same group: {_preview(ambiguous)}"
        )

    wide = subset.reset_index(names="sample_id").pivot(
        index=paired_by, columns=group_column, values="sample_id"
    )
    wide = wide.reindex(columns=[group_a, group_b]).dropna()
    wide.columns = ["sample_a", "sample_b"]
    return wide.sort_index().reset_index()


def _preview(items: Iterable[object], limit: int = 5) -> str:
    """Show the first few offending items, e.g. "a, b, c ... (12 total)"."""
    items = [str(item) for item in items]
    shown = ", ".join(items[:limit])
    return shown if len(items) <= limit else f"{shown} ... ({len(items)} total)"
