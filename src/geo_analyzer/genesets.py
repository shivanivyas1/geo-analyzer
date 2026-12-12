"""Gene set files in GMT format, the format MSigDB publishes."""

from __future__ import annotations


def parse_gmt(text: str) -> dict[str, list[str]]:
    """Read a GMT file: one gene set per line, tab-separated.

    Each line holds the set's name, a description or URL (ignored), then the set's Entrez
    gene IDs. Returns set name -> gene IDs in file order.
    """
    sets: dict[str, list[str]] = {}
    for number, line in enumerate(text.splitlines(), start=1):
        if not line.strip():
            continue
        fields = line.split("\t")
        name = fields[0].strip()
        genes = [gene.strip() for gene in fields[2:] if gene.strip()]
        if not genes:
            raise ValueError(f"Gene set line {number} has no genes.")
        if name in sets:
            raise ValueError(f"Gene set {name} appears twice.")
        for gene in genes:
            if not (gene.isascii() and gene.isdigit()):
                raise ValueError(f"Gene set {name} has a gene ID that is not a number: {gene}.")
        sets[name] = genes
    return sets
