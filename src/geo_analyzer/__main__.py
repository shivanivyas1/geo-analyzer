"""Command line: ``python -m geo_analyzer <command>``.

python -m geo_analyzer fetch GSE10072      # download from NCBI GEO into data/raw/
python -m geo_analyzer prepare GSE10072    # validate + annotate into data/processed/
python -m geo_analyzer export GSE10072 --out web/public/data/GSE10072   # the web app's data bundle
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from geo_analyzer.config import (
    DEFAULT_COLLAPSE_METHOD,
    DEFAULT_DATA_DIR,
    GEO_BASE_URL,
    HALLMARK_GMT,
)
from geo_analyzer.export import describe_results, export_bundle
from geo_analyzer.fetch import DownloadError, fetch_series
from geo_analyzer.prepare import format_summary, prepare_dataset, write_prepared
from geo_analyzer.validation import ValidationError


def main(argv: list[str] | None = None) -> int:
    args = _build_parser().parse_args(argv)
    try:
        return args.handler(args)
    except ValidationError as failure:
        print("Validation failed:", file=sys.stderr)
        for error in failure.report.errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    except (DownloadError, FileNotFoundError, ValueError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1


def _fetch(args: argparse.Namespace) -> int:
    raw_dir = args.data_dir / "raw"
    manifest = fetch_series(args.accession, raw_dir, base_url=args.base_url, force=args.force)
    platforms = ", ".join(manifest["platforms"])
    print(f"{args.accession}: platform {platforms}, saved in {raw_dir / args.accession}")
    files = manifest["files"]
    for record in [files["series_matrix"], *files["annotation"].values()]:
        print(f"  {record['file']}  {record['bytes']:,} bytes  sha256 {record['sha256'][:12]}...")
    print(f"Next: python -m geo_analyzer prepare {args.accession}")
    return 0


def _prepare(args: argparse.Namespace) -> int:
    prepared = prepare_dataset(args.accession, args.data_dir / "raw", collapse_method=args.collapse)
    out_dir = args.data_dir / "processed" / args.accession
    write_prepared(prepared, out_dir)
    print(format_summary(prepared.summary))
    print(f"Wrote processed files to {out_dir}")
    return 0


def _export(args: argparse.Namespace) -> int:
    manifest = export_bundle(
        args.data_dir / "processed" / args.accession, args.out, gene_sets_file=args.gene_sets
    )
    print(
        f"{manifest['accession']}: {manifest['n_genes']:,} genes × "
        f"{manifest['n_samples']} samples → {args.out}"
    )
    for line in describe_results(args.out, manifest):
        print(f"  {line}")
    return 0


def _build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("accession", help="GEO series accession, e.g. GSE10072")
    common.add_argument(
        "--data-dir", type=Path, default=DEFAULT_DATA_DIR, help="data folder (default: data)"
    )

    parser = argparse.ArgumentParser(
        prog="geo_analyzer", description="Validated analysis of NCBI GEO gene-expression data."
    )
    commands = parser.add_subparsers(dest="command", required=True)

    fetch = commands.add_parser("fetch", parents=[common], help="download a series from GEO")
    fetch.add_argument("--force", action="store_true", help="download again even if present")
    fetch.add_argument("--base-url", default=GEO_BASE_URL, help=argparse.SUPPRESS)
    fetch.set_defaults(handler=_fetch)

    prepare = commands.add_parser(
        "prepare", parents=[common], help="validate and annotate a downloaded series"
    )
    prepare.add_argument(
        "--collapse",
        choices=["max_mean", "max_iqr"],
        default=DEFAULT_COLLAPSE_METHOD,
        help="how to pick one probe per gene (default: max_mean)",
    )
    prepare.set_defaults(handler=_prepare)

    export = commands.add_parser(
        "export", parents=[common], help="write the data bundle the web app downloads"
    )
    export.add_argument("--out", type=Path, required=True, help="folder to write the bundle to")
    export.add_argument(
        "--gene-sets",
        type=Path,
        default=HALLMARK_GMT,
        help=f"the Hallmark gene set file (default: {HALLMARK_GMT})",
    )
    export.set_defaults(handler=_export)
    return parser


if __name__ == "__main__":
    sys.exit(main())
