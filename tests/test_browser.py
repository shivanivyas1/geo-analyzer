import json
import subprocess
import sys
from pathlib import Path

import pytest

from geo_analyzer import browser
from geo_analyzer.bundle import sha256_hex

FIXTURES = Path(__file__).parent / "fixtures"
SERIES = (FIXTURES / "gse900001_series_matrix.txt").read_bytes()
ANNOTATION = (FIXTURES / "gpl900001.annot").read_bytes()
GENE_SETS = json.dumps({"name": ["SET_A"], "gene_ids": [[str(1001 + i) for i in range(12)]]})
SOURCES = json.dumps(
    {
        "series_matrix": {"url": "https://x/m.txt.gz", "file": "m.txt.gz"},
        "annotation": {"GPL900001": {"url": "https://x/a.annot.gz", "file": "a.annot.gz"}},
    }
)


@pytest.fixture(autouse=True)
def no_dataset_loaded(monkeypatch):
    monkeypatch.setattr(browser, "_bundles", {})


def open_fixture(series=SERIES, stages=None):
    return json.loads(browser.open_geo("GSE900001", series, ANNOTATION, GENE_SETS, SOURCES, stages))


def test_loading_a_bundle_reports_its_shape(mini_bundle_dir):
    info = json.loads(browser.load_bundle(str(mini_bundle_dir)))
    assert info == {"accession": "GSE10072", "n_genes": 3, "n_samples": 6}


def test_sample_quartiles_come_back_as_json_with_one_entry_per_sample(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    result = json.loads(browser.call("GSE10072", "sample_quartiles"))
    assert result["sample_id"][0] == "GSM0000001"
    assert all(len(values) == 6 for values in result.values())
    # GSM0000001 holds 5.0, 7.0 and 10.0
    assert [result[key][0] for key in ("min", "q1", "median", "q3", "max")] == [
        5.0,
        6.0,
        7.0,
        8.5,
        10.0,
    ]


def test_call_runs_an_analysis_on_the_loaded_dataset(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    kwargs = {"trait": "tissue", "group_a": "normal", "group_b": "tumor"}
    result = json.loads(browser.call("GSE10072", "compare", json.dumps(kwargs)))
    assert result["samples_a"] == ["GSM0000002", "GSM0000004", "GSM0000006"]
    assert len(result["log2fc"]) == 3


def test_calling_before_loading_fails_clearly():
    with pytest.raises(RuntimeError, match="GSE10072 isn't loaded"):
        browser.call("GSE10072", "sample_quartiles")


def test_an_unknown_function_fails_clearly(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    with pytest.raises(ValueError, match="Unknown function: nope"):
        browser.call("GSE10072", "nope")


def test_the_browser_module_loads_without_pandas():
    code = "import sys, geo_analyzer.browser; print('pandas' in sys.modules)"
    result = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    )
    assert result.stdout.strip() == "False"


def test_the_worker_returns_one_genes_values(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    comparison = {"trait": "tissue", "group_a": "normal", "group_b": "tumor"}
    result = json.loads(
        browser.call("GSE10072", "gene", json.dumps({"gene_id": "5982", "comparison": comparison}))
    )
    normal, tumor = result["groups"]
    assert normal["values"] == [6.0, 6.5, 6.25]
    assert tumor["values"] == [7.0, 7.5, 7.25]


def test_two_datasets_answer_separately_and_a_forgotten_one_is_gone(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    stages = []
    opened = open_fixture(stages=stages.append)
    assert stages == ["reading", "results"]
    assert opened["manifest"]["accession"] == "GSE900001"
    assert "samples.json" in opened["files"] and "expression.f32" not in opened["files"]
    demo = json.loads(browser.call("GSE10072", "qc"))["sample_id"]
    series = json.loads(browser.call("GSE900001", "qc"))["sample_id"]
    assert demo[0] == "GSM0000001" and series[0] == "GSM9000001"
    browser.forget("GSE900001")
    with pytest.raises(RuntimeError, match="GSE900001 isn't loaded"):
        browser.call("GSE900001", "qc")


def test_inspect_series_refuses_a_mouse_series():
    with pytest.raises(ValueError, match="is from Mus musculus"):
        browser.inspect_series(SERIES.replace(b"Homo sapiens", b"Mus musculus"))


def test_open_geo_reports_every_validation_error_on_one_line():
    broken = SERIES.replace(b"\t6.", b"\tabc", 1).replace(b'"GSM9000008"\n', b'"GSM9000009"\n')
    with pytest.raises(ValueError) as error:
        open_fixture(series=broken)
    assert "\n" not in str(error.value)


def test_open_files_keeps_the_dataset_as_file_with_both_files_recorded():
    options = {
        "table": "own.csv",
        "sheet": "samples.csv",
        "rows": "symbol",
        "platform": None,
        "reference": {
            "url": "https://x/Homo_sapiens.gene_info.gz",
            "file": "Homo_sapiens.gene_info.gz",
            "date": "Thu, 17 Dec 2026 10:00:00 GMT",
        },
    }
    table = (FIXTURES / "own_table.csv").read_bytes()
    stages = []
    opened = json.loads(
        browser.open_files(
            table,
            (FIXTURES / "own_samples.csv").read_bytes(),
            (FIXTURES / "gene_info_mini.tsv").read_bytes(),
            GENE_SETS,
            json.dumps(options),
            stages.append,
        )
    )
    manifest = opened["manifest"]
    assert (manifest["accession"], manifest["origin"], manifest["rows"]) == (
        "file",
        "file",
        "symbol",
    )
    assert manifest["source"]["table"]["sha256"] == sha256_hex(table)
    assert set(manifest["source"]) == {"table", "sample_sheet", "gene_info"}
    assert manifest["preparation"]["annotation_file"]["date"].startswith("Thu, 17 Dec 2026")
    assert stages == ["reading", "results"]
    assert json.loads(browser.call("file", "qc"))  # kept under "file"
