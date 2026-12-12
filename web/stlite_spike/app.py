"""Milestone-1 spike: does our statistics stack run inside a web browser?

This app runs Streamlit + NumPy + pandas + SciPy + Plotly on Pyodide (Python compiled to
WebAssembly) through stlite. Nothing is sent to a server.

The data are SYNTHETIC: random numbers with a planted signal, used only to check that the
tools work in the browser and are fast enough. No biological conclusions here.
"""

import platform
import sys
import time

import numpy as np
import pandas as pd
import plotly
import plotly.express as px
import scipy
import streamlit as st
from scipy import stats

st.set_page_config(page_title="GEO Analyzer - browser check", layout="wide")
st.title("GEO Analyzer: statistics in your browser")
st.caption(
    "Milestone 1 spike. Synthetic data only. Everything below is computed on your "
    "computer by Python running inside this web page."
)

if sys.platform == "emscripten":
    st.success("Running in the browser (Pyodide / WebAssembly). No server involved.")
else:
    st.info("Running on a regular Python install, not in the browser.")

st.dataframe(
    pd.DataFrame(
        {
            "package": ["Python", "NumPy", "pandas", "SciPy", "Plotly", "Streamlit"],
            "version": [
                platform.python_version(),
                np.__version__,
                pd.__version__,
                scipy.__version__,
                plotly.__version__,
                st.__version__,
            ],
        }
    ),
    hide_index=True,
)

with st.sidebar:
    st.header("Synthetic experiment")
    n_genes = st.slider("Genes", 1_000, 20_000, 12_500, step=500)
    n_per_group = st.slider("Samples per group", 3, 60, 50)
    share_changed = st.slider("Share of genes truly changed", 0.0, 0.3, 0.1, step=0.01)
    true_effect = st.slider("True change (log2 fold change)", 0.0, 3.0, 1.0, step=0.1)
    seed = int(st.number_input("Random seed", value=42, step=1))


def benjamini_hochberg(p_values: np.ndarray) -> np.ndarray:
    """False-discovery-rate adjusted p-values (Benjamini-Hochberg)."""
    n = p_values.size
    order = np.argsort(p_values)
    scaled = p_values[order] * n / np.arange(1, n + 1)
    adjusted = np.minimum.accumulate(scaled[::-1])[::-1]
    result = np.empty(n)
    result[order] = np.minimum(adjusted, 1.0)
    return result


start = time.perf_counter()
rng = np.random.default_rng(seed)
typical_level = rng.normal(8.0, 1.5, size=(n_genes, 1))  # each gene's usual log2 expression
noise = rng.uniform(0.2, 0.8, size=(n_genes, 1))  # each gene's own variability
group_a = typical_level + rng.normal(size=(n_genes, n_per_group)) * noise
group_b = typical_level + rng.normal(size=(n_genes, n_per_group)) * noise
truly_changed = rng.random(n_genes) < share_changed
direction = rng.choice([-1.0, 1.0], size=n_genes)
group_b[truly_changed] += (true_effect * direction[truly_changed])[:, None]

log2fc = group_b.mean(axis=1) - group_a.mean(axis=1)  # data are log2, so a difference
_, p_value = stats.ttest_ind(group_b, group_a, axis=1, equal_var=False)  # Welch's t-test
padj = benjamini_hochberg(p_value)
elapsed_ms = (time.perf_counter() - start) * 1000

significant = (padj < 0.05) & (np.abs(log2fc) >= 1.0)
found_true = int((significant & truly_changed).sum())
false_alarms = int((significant & ~truly_changed).sum())

col1, col2, col3, col4 = st.columns(4)
col1.metric("Genes tested", f"{n_genes:,}")
col2.metric("Significant (FDR < 0.05, |log2FC| >= 1)", f"{int(significant.sum()):,}")
col3.metric("False alarms among them", f"{false_alarms:,}")
col4.metric("Compute time", f"{elapsed_ms:.0f} ms")

results = pd.DataFrame(
    {
        "gene": [f"gene_{i + 1}" for i in range(n_genes)],
        "log2FC": log2fc,
        "-log10(p)": -np.log10(p_value),
        "status": np.where(significant, np.where(log2fc > 0, "Up", "Down"), "Not significant"),
        "truly changed": truly_changed,
    }
)
figure = px.scatter(
    results,
    x="log2FC",
    y="-log10(p)",
    color="status",
    hover_data=["gene", "truly changed"],
    render_mode="webgl",
    color_discrete_map={"Up": "#c0392b", "Down": "#2471a3", "Not significant": "#b3b6b7"},
    title="Volcano plot (synthetic data)",
)
for x in (-1.0, 1.0):
    figure.add_vline(x=x, line_dash="dot", line_color="gray")
st.plotly_chart(figure, width="stretch")

st.write(
    f"Of {int(truly_changed.sum()):,} genes that were truly changed, {found_true:,} were found. "
    f"BROWSER_CHECK_OK platform={sys.platform} python={platform.python_version()} "
    f"genes={n_genes} significant={int(significant.sum())}"
)
