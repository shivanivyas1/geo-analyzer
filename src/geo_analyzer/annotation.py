"""From microarray probes to genes.

A microarray measures *probes* (short DNA sequences, e.g. ``1053_at``), not genes. The
platform annotation says which gene each probe belongs to, but the mapping is messy:

* some probes match **several genes** (``MIR4640///DDR1``), so we can't tell which gene's
  signal we see. They are dropped.
* some probes match **no known gene**. They are dropped.
* Affymetrix **control probes** (``AFFX-...``) check the lab process; they aren't genes of
  interest. They are dropped.
* many genes have **several probes**. We keep one per gene so each gene is counted once.

Which probe to keep is chosen *without looking at the sample groups* (e.g. highest average
expression across all samples). Choosing by p-value or group difference would bias the
results toward finding differences.

Genes are identified by their **Entrez Gene ID** (e.g. ``"5982"``), not their symbol
(``RFC2``): symbols get renamed over time, IDs are stable. That matters when comparing
studies whose annotation files are years apart.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import dataclass

import numpy as np
import pandas as pd

from geo_analyzer.config import CONTROL_PROBE_PREFIXES, DEFAULT_COLLAPSE_METHOD

# How to score each probe of a gene; the highest score is kept. Both ignore sample groups.
COLLAPSE_SCORES: dict[str, Callable[[pd.DataFrame], pd.Series]] = {
    "max_mean": lambda expr: expr.mean(axis=1, skipna=True),
    "max_iqr": lambda expr: expr.quantile(0.75, axis=1) - expr.quantile(0.25, axis=1),
}


@dataclass
class CollapseResult:
    """Gene-level data produced by :func:`collapse_to_genes`.

    Attributes:
        expression: genes x samples, index = Entrez Gene ID.
        genes: per gene: ``gene_symbol``, ``gene_title`` and the ``probe_id`` that was kept.
        method: the collapse method used.
        n_probes_dropped: usable probes not kept because another probe of the same gene won.
        n_probes_all_missing: usable probes skipped because they had no values at all.
    """

    expression: pd.DataFrame
    genes: pd.DataFrame
    method: str
    n_probes_dropped: int
    n_probes_all_missing: int


def classify_probes(
    probe_ids: Iterable[str],
    annotation: pd.DataFrame,
    control_prefixes: tuple[str, ...] = CONTROL_PROBE_PREFIXES,
) -> pd.DataFrame:
    """Give every probe in the data its gene and a status saying whether it can be used.

    Args:
        probe_ids: the probes in the expression data (its row index).
        annotation: platform table with ``probe_id, gene_title, gene_symbol, gene_id``.
        control_prefixes: probe-ID prefixes of quality-control probes.

    Returns:
        One row per probe (index ``probe_id``) with ``gene_id, gene_symbol, gene_title`` and
        ``status``, which is one of: ``unique`` (usable), ``multi_gene``, ``unannotated``,
        ``not_in_annotation`` or ``control``.
    """
    repeated = annotation["probe_id"][annotation["probe_id"].duplicated()].unique()
    if len(repeated):
        raise ValueError(f"The annotation lists some probes more than once: {list(repeated[:5])}")

    table = annotation.set_index("probe_id").reindex(pd.Index(list(probe_ids), name="probe_id"))
    in_annotation = table.index.isin(annotation["probe_id"])
    text = {
        column: table[column].fillna("").astype(str).str.strip()
        for column in ("gene_id", "gene_symbol", "gene_title")
    }
    is_control = table.index.str.startswith(tuple(control_prefixes)) if control_prefixes else False

    status = np.select(
        [
            np.asarray(is_control, dtype=bool),
            ~in_annotation,
            (text["gene_id"] == "").to_numpy(),
            text["gene_id"].str.contains("///", regex=False).to_numpy(),
        ],
        ["control", "not_in_annotation", "unannotated", "multi_gene"],
        default="unique",
    )
    return pd.DataFrame({**text, "status": status}, index=table.index)


def collapse_to_genes(
    expression: pd.DataFrame, probes: pd.DataFrame, method: str = DEFAULT_COLLAPSE_METHOD
) -> CollapseResult:
    """Keep one probe per gene: the one with the highest score (see ``COLLAPSE_SCORES``).

    Only probes with status ``unique`` are considered. Ties are broken by probe ID, so the
    result never depends on the order of rows in the file.
    """
    if method not in COLLAPSE_SCORES:
        raise ValueError(
            f"Unknown collapse method '{method}'. Choose one of {sorted(COLLAPSE_SCORES)}."
        )

    usable = probes.index[probes["status"] == "unique"].intersection(expression.index, sort=False)
    usable_expression = expression.loc[usable]
    candidates = pd.DataFrame(
        {
            "probe_id": usable,
            "gene_id": probes.loc[usable, "gene_id"].to_numpy(),
            "score": COLLAPSE_SCORES[method](usable_expression).to_numpy(),
        }
    )
    all_missing = candidates["score"].isna()
    candidates = candidates[~all_missing]
    chosen = candidates.sort_values(
        ["gene_id", "score", "probe_id"], ascending=[True, False, True]
    ).drop_duplicates("gene_id", keep="first")

    gene_expression = usable_expression.loc[chosen["probe_id"]]
    gene_expression.index = pd.Index(chosen["gene_id"], name="gene_id")
    genes = (
        probes.loc[chosen["probe_id"], ["gene_id", "gene_symbol", "gene_title"]]
        .reset_index()
        .set_index("gene_id")[["gene_symbol", "gene_title", "probe_id"]]
    )
    return CollapseResult(
        expression=gene_expression,
        genes=genes,
        method=method,
        n_probes_dropped=int(len(candidates) - len(chosen)),
        n_probes_all_missing=int(all_missing.sum()),
    )


def summarize_annotation(probes: pd.DataFrame, collapse: CollapseResult) -> dict[str, int]:
    """Count what happened to every probe, for the report and the decision log."""
    counts = probes["status"].value_counts()
    return {
        "probes_total": int(len(probes)),
        "probes_unique_gene": int(counts.get("unique", 0)),
        "probes_multi_gene": int(counts.get("multi_gene", 0)),
        "probes_unannotated": int(counts.get("unannotated", 0)),
        "probes_not_in_annotation": int(counts.get("not_in_annotation", 0)),
        "probes_control": int(counts.get("control", 0)),
        "probes_all_missing": collapse.n_probes_all_missing,
        "probes_dropped_by_collapsing": collapse.n_probes_dropped,
        "genes": int(len(collapse.genes)),
    }
