import json
import subprocess
import sys

import pytest

from geo_analyzer import browser


@pytest.fixture(autouse=True)
def no_dataset_loaded(monkeypatch):
    monkeypatch.setattr(browser, "_current", None)


def test_loading_a_bundle_reports_its_shape(mini_bundle_dir):
    info = json.loads(browser.load_bundle(str(mini_bundle_dir)))
    assert info == {"accession": "GSE10072", "n_genes": 3, "n_samples": 6}


def test_sample_quartiles_come_back_as_json_with_one_entry_per_sample(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    result = json.loads(browser.call("sample_quartiles"))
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
    result = json.loads(browser.call("compare", json.dumps(kwargs)))
    assert result["samples_a"] == ["GSM0000002", "GSM0000004", "GSM0000006"]
    assert len(result["log2fc"]) == 3


def test_calling_before_loading_fails_clearly():
    with pytest.raises(RuntimeError, match="No dataset loaded"):
        browser.call("sample_quartiles")


def test_an_unknown_function_fails_clearly(mini_bundle_dir):
    browser.load_bundle(str(mini_bundle_dir))
    with pytest.raises(ValueError, match="Unknown function: nope"):
        browser.call("nope")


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
        browser.call("gene", json.dumps({"gene_id": "5982", "comparison": comparison}))
    )
    normal, tumor = result["groups"]
    assert normal["values"] == [6.0, 6.5, 6.25]
    assert tumor["values"] == [7.0, 7.5, 7.25]
