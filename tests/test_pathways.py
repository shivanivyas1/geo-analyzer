import hashlib
import re
from pathlib import Path

import numpy as np
import pytest
from scipy import stats

from geo_analyzer.config import HALLMARK, HALLMARK_GMT
from geo_analyzer.genesets import parse_gmt
from geo_analyzer.pathways import over_representation
from geo_analyzer.stats import bh_fdr

REPO = Path(__file__).parents[1]


def test_gmt_lines_give_names_and_gene_ids_without_the_url_column():
    text = "SET_A\thttps://example.org/a\t1\t2\t3\nSET_B\t\t4\t5\n"
    assert parse_gmt(text) == {"SET_A": ["1", "2", "3"], "SET_B": ["4", "5"]}


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("SET_A\turl\n", "Gene set line 1 has no genes."),
        ("SET_A\turl\t1\nSET_A\turl\t2\n", "Gene set SET_A appears twice."),
        ("SET_A\turl\t1\tTP53\n", "Gene set SET_A has a gene ID that is not a number: TP53."),
    ],
)
def test_malformed_gmt_is_refused(text, message):
    with pytest.raises(ValueError, match=re.escape(message)):
        parse_gmt(text)


def test_the_committed_hallmark_file_is_the_one_downloaded():
    data = (REPO / HALLMARK_GMT).read_bytes()
    assert hashlib.sha256(data).hexdigest() == HALLMARK["sha256"]
    sizes = [len(genes) for genes in parse_gmt(data.decode()).values()]
    assert (len(sizes), min(sizes), max(sizes)) == (50, 32, 200)


def test_a_worked_example():
    background = [str(i) for i in range(1, 21)]
    table = over_representation({"1", "2", "3", "11"}, background, {"S": background[:10]})
    assert (table["size"], table["overlap"], table["expected"]) == ([10], [3], [2.0])
    # P(X >= 3) for X ~ Hypergeometric(M=20, n=10, N=4) = (120*10 + 210) / 4845
    assert table["p"][0] == pytest.approx(1410 / 4845)
    assert table["genes"] == [["1", "2", "3"]]


def test_p_values_match_fishers_exact_test():
    rng = np.random.default_rng(13)
    background = [str(i) for i in range(1000)]
    sets = {
        f"S{j}": rng.choice(background, size=int(rng.integers(10, 80)), replace=False).tolist()
        for j in range(20)
    }
    changed = set(rng.choice(background, size=100, replace=False).tolist())
    table = over_representation(changed, background, sets)
    for k, n, p in zip(table["overlap"], table["size"], table["p"], strict=True):
        ref = stats.fisher_exact([[k, n - k], [100 - k, 900 - n + k]], alternative="greater")
        assert p == pytest.approx(ref.pvalue, rel=1e-9)
    np.testing.assert_allclose(table["fdr"], bh_fdr(np.array(table["p"])))


def test_size_counts_background_genes_and_the_limits_apply():
    background = [str(i) for i in range(1, 601)]
    sets = {
        "NINE": background[:9],
        "TEN": background[:10],
        "TEN_PLUS_TWO_OUTSIDE": background[:10] + ["9001", "9002"],
        "TOO_BIG": background[:501],
    }
    table = over_representation(set(), background, sets)
    assert table["name"] == ["TEN", "TEN_PLUS_TWO_OUTSIDE"]
    assert (table["size"], table["p"]) == ([10, 10], [1.0, 1.0])
