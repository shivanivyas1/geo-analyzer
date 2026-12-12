"""Prepare expression values for analysis.

Microarray intensities are strongly right-skewed: a few probes are thousands of times
brighter than most. Statistics work much better on a log2 scale, where a difference of 1
means a two-fold change. Many GEO datasets (e.g. RMA-processed Affymetrix data such as
GSE10072) are *already* log2, so we must check before transforming. Taking the log twice
would silently ruin every result.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

QUANTILE_LEVELS = {"min": 0.0, "q25": 0.25, "median": 0.5, "q75": 0.75, "q99": 0.99, "max": 1.0}


@dataclass(frozen=True)
class LogScaleCheck:
    """Result of :func:`check_log_scale`."""

    needs_log2: bool
    quantiles: dict[str, float]
    explanation: str


def check_log_scale(expression: pd.DataFrame) -> LogScaleCheck:
    """Decide whether values still need a log2 transform.

    Uses the same rule as NCBI's GEO2R tool, so our results can be compared with it.
    The data are treated as *not yet logged* when either
      * the 99th percentile is above 100 (log2 values almost never exceed ~20), or
      * the range (max - min) is above 50 while the 25th percentile is positive.
    """
    values = expression.to_numpy(dtype=float)
    q = dict(
        zip(QUANTILE_LEVELS, np.nanquantile(values, list(QUANTILE_LEVELS.values())), strict=True)
    )
    quantiles = {name: float(value) for name, value in q.items()}

    very_bright = quantiles["q99"] > 100
    wide_positive_range = (quantiles["max"] - quantiles["min"] > 50) and quantiles["q25"] > 0
    needs_log2 = bool(very_bright or wide_positive_range)

    if very_bright:
        explanation = (
            f"99th percentile is {quantiles['q99']:.1f} (> 100): values look like raw intensities."
        )
    elif wide_positive_range:
        explanation = (
            f"Values span {quantiles['min']:.1f}-{quantiles['max']:.1f} (range > 50) and are "
            "positive: they look like raw intensities."
        )
    else:
        explanation = (
            f"Values span {quantiles['min']:.1f}-{quantiles['max']:.1f}: "
            "they already look log2-scaled."
        )
    return LogScaleCheck(needs_log2=needs_log2, quantiles=quantiles, explanation=explanation)


def log2_transform(expression: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    """Return log2 of the values, plus how many values were zero or negative.

    The log of zero or a negative number is undefined, so those values become missing
    (NaN) instead of being silently changed. The count is returned so it can be reported.
    """
    values = expression.to_numpy(dtype=float)
    non_positive = values <= 0
    with np.errstate(divide="ignore", invalid="ignore"):
        logged = np.log2(np.where(non_positive, np.nan, values))
    transformed = pd.DataFrame(logged, index=expression.index, columns=expression.columns)
    return transformed, int(non_positive.sum())
