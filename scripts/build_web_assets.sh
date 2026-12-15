#!/usr/bin/env bash
# Build what the web app serves: the GSE10072 demo bundle and the geo_analyzer wheel.
# Run it inside the project's Python environment.
set -euo pipefail
cd "$(dirname "$0")/.."
python -m geo_analyzer fetch GSE10072
python -m geo_analyzer prepare GSE10072
python -m geo_analyzer export GSE10072 --out web/public/data/GSE10072
# A downloaded series gets its gene sets from here (the demo's copy, shared).
cp web/public/data/GSE10072/gene_sets.json web/public/data/gene_sets.json
rm -rf build/wheel
python -m pip wheel . --no-deps --quiet -w build/wheel
mkdir -p web/public/py
cp build/wheel/geo_analyzer-*-py3-none-any.whl web/public/py/geo_analyzer.whl
echo "Built web/public/data/GSE10072/ and web/public/py/geo_analyzer.whl"
