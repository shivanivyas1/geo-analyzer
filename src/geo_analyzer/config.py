"""Central defaults. Change values here, never by hard-coding them elsewhere in the code.

Per-analysis settings (comparisons, thresholds) will come from YAML files in ``configs/``
from Milestone 2 on; those override the defaults below.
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

# Quality: flag a sample whose median correlation to the others is this many scaled MADs
# below the median across samples (decision D12).
OUTLIER_MADS = 3.0

# Sample map: principal components kept, and how many of them are tested against each
# sample trait.
PCA_COMPONENTS = 10
PCA_TRAIT_PCS = 5
