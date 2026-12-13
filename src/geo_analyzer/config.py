"""Central defaults. Change values here, never by hard-coding them elsewhere in the code.

That includes the analysis thresholds and the comparisons precomputed for each demo dataset.
"""

from pathlib import Path

# Where GEO serves its files (series matrices and platform annotations).
GEO_BASE_URL = "https://ftp.ncbi.nlm.nih.gov/geo"

# Local data folders: data/raw/<accession>/ and data/processed/<accession>/.
DEFAULT_DATA_DIR = Path("data")

# Probe handling.
DEFAULT_COLLAPSE_METHOD = "max_mean"  # or "max_iqr"
CONTROL_PROBE_PREFIXES = ("AFFX",)  # Affymetrix quality-control probes, not genes of interest

# Validation.
MIN_SAMPLES_PER_GROUP = 3

# Sample traits the app offers for grouping and colouring samples, in display order.
TRAITS = ("tissue", "smoking", "sex", "age", "stage")

# Quality: flag a sample whose median correlation to the others is this many scaled MADs
# below the median across samples (decision D12).
OUTLIER_MADS = 3.0

# Sample map: principal components kept, and how many of them are tested against each
# sample trait.
PCA_COMPONENTS = 10
PCA_TRAIT_PCS = 5

# Pathways: the MSigDB Hallmark gene sets, committed in data/genesets/ under CC BY 4.0.
HALLMARK_GMT = Path("data/genesets/h.all.v2026.2.Hs.entrez.gmt")
HALLMARK = {
    "name": "MSigDB Hallmark",
    "version": "2026.2.Hs",
    "url": (
        "https://data.broadinstitute.org/gsea-msigdb/msigdb/release/2026.2.Hs/"
        "h.all.v2026.2.Hs.entrez.gmt"
    ),
    "sha256": "a26578a72aed3171fffce4d2cda8672c41783f4deb7a3743f16b3f5af82b355e",
    "license": "CC BY 4.0",
    "citation": "Liberzon et al. 2015, Cell Systems, PMID 26771021",
}
# A gene set is tested only when this many of its genes, at least and at most, are in the data.
GENE_SET_MIN = 10
GENE_SET_MAX = 500
# A gene counts as changed at FDR < DEFAULT_FDR and |log2 fold change| >= DEFAULT_LOG2FC.
DEFAULT_FDR = 0.05
DEFAULT_LOG2FC = 1.0

# Compare step figures (decision D17): the heatmap shows this many genes with the smallest
# p-values; the p-value histogram has this many equal bins between 0 and 1.
HEATMAP_GENES = 50
P_HISTOGRAM_BINS = 20

# How the report cites each demo dataset's study.
DATASET_CITATIONS = {"GSE10072": "Landi et al. 2008, PLoS ONE, PMID 18297132"}

# Comparisons computed at build time and shipped in the bundle, per dataset; the first is
# the one the app opens with.
PRECOMPUTED_COMPARISONS = {
    "GSE10072": {
        "tumor-vs-normal": {
            "trait": "tissue",
            "group_a": "normal",
            "group_b": "tumor",
            "subset": None,
            "paired": False,
            "excluded": [],
        },
        "tumor-vs-normal-paired": {
            "trait": "tissue",
            "group_a": "normal",
            "group_b": "tumor",
            "subset": None,
            "paired": True,
            "excluded": [],
        },
        "current-vs-never-tumors": {
            "trait": "smoking",
            "group_a": "never",
            "group_b": "current",
            "subset": {"tissue": "tumor"},
            "paired": False,
            "excluded": [],
        },
    },
}
