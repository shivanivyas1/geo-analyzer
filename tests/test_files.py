"""An expression table and a sample sheet from the user's own computer (M8)."""

import gzip
from pathlib import Path

import pandas as pd
import pytest

from geo_analyzer.files import FileProblemError, prepare_files

FIXTURES = Path(__file__).parent / "fixtures"
TABLE = (FIXTURES / "own_table.csv").read_bytes()
SHEET = (FIXTURES / "own_samples.csv").read_bytes()
GENE_INFO = (FIXTURES / "gene_info_mini.tsv").read_bytes()


def prepare(table=TABLE, sheet=SHEET, rows="symbol", reference=GENE_INFO, platform=None):
    return prepare_files(table, "own.csv", sheet, "samples.csv", rows, reference, platform)


def test_symbols_open():
    prepared = prepare()
    genes = prepared.gene_expression
    # GENE28 names two genes and NOTAGENE none: both set aside. GENE7's biological-region
    # entry doesn't count.
    assert sorted(genes.index, key=int) == [str(1000 + n) for n in range(1, 28)]
    assert prepared.genes.loc["1005", "gene_symbol"] == "GENE5"
    assert genes.loc["1005", "T1"] == pytest.approx(11.5)  # the higher of the two GENE5 rows
    summary = prepared.summary
    assert summary["patient_field"] == "subject"
    assert summary["default_comparison"]["trait"] == "type"
    assert (summary["default_comparison"]["group_a"], summary["default_comparison"]["group_b"]) == (
        "normal",
        "tumor",
    )
    assert summary["annotation"]["probes_multi_gene"] == 1
    assert summary["annotation"]["probes_dropped_by_collapsing"] == 1


def test_tsv_gzip_and_excel_csv_read_alike():
    tsv = TABLE.decode().replace(",", "\t").encode()
    excel = b"\xef\xbb\xbf" + b"\r\n".join(
        b",".join(b'"' + cell + b'"' for cell in line.split(b",")) if i == 0 else line
        for i, line in enumerate(TABLE.splitlines())
    )
    expected = prepare().gene_expression
    for table in (gzip.compress(tsv), excel):
        pd.testing.assert_frame_equal(prepare(table=table).gene_expression, expected)


def test_entrez_rows():
    table = "\n".join(
        line if i == 0 else f"{1000 + i},{line.split(',', 1)[1]}"
        for i, line in enumerate(TABLE.decode().splitlines()[:28])
    )
    prepared = prepare(table=table.encode(), rows="entrez")
    assert len(prepared.gene_expression) == 27  # 1001-1027
    assert prepared.genes.loc["1003", "gene_symbol"] == "GENE3"


def test_probe_rows():
    lines = TABLE.decode().splitlines()[:30]
    table = "\n".join(
        line if i == 0 else f"P{i:03d},{line.split(',', 1)[1]}" for i, line in enumerate(lines)
    )
    annotation = (FIXTURES / "gpl900001.annot").read_bytes()
    prepared = prepare(
        table=table.encode(), rows="probe", reference=annotation, platform="GPL900001"
    )
    assert len(prepared.gene_expression) == 28
    assert prepared.summary["platform"] == "GPL900001"


def _counts() -> bytes:
    lines = TABLE.decode().splitlines()
    out = [lines[0]]
    for line in lines[1:]:
        name, *values = line.split(",")
        out.append(",".join([name, *(str(round(2 ** float(v))) for v in values)]))
    return "\n".join(out).encode()


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"table": _counts()}, "own.csv looks like RNA-seq read counts (whole numbers up to "),
        (
            {"sheet": b"\n".join(SHEET.splitlines()[:-1])},
            "samples.csv has no row for these columns of own.csv: N4.",
        ),
        (
            {"reference": GENE_INFO.replace(b"\tGENE", b"\tOTHER")},
            "Only 0 of 30 rows of own.csv match a human gene by symbol.",
        ),
        (
            {"table": TABLE.replace(b"GENE", b"Gene")},
            "The gene symbols in own.csv look like mouse or rat symbols (Gene1).",
        ),
        (
            {"table": TABLE.replace(b"GENE2,9.40", b"GENE2,abc")},
            "own.csv has text where a number should be: 'abc' in column T1.",
        ),
        (
            {"table": b"gene\nGENE1\nGENE2\n"},
            "own.csv isn't a table of numbers with one row per gene and one column per sample.",
        ),
    ],
)
def test_refusals(change, message):
    with pytest.raises(FileProblemError) as raised:
        prepare(**change)
    assert message in str(raised.value)


def test_missing_value_words_are_missing():
    table = TABLE.replace(b"GENE1,8.70,7.00", b"GENE1,NA,Null").replace(b"GENE3,10.10", b"GENE3,")
    values = prepare(table=table).probe_expression
    assert values.loc[["GENE1", "GENE3"]].isna().sum().sum() == 3
