# M7 Open a GEO Series Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Typing a GEO series accession downloads the series from NCBI in the browser, prepares it with the pipeline's own Python code, and opens the six steps on it.

**Architecture:** A new Python module prepares a series from its downloaded bytes (generic sample fields, patient field, default comparison) and hands it to the export code, now split so it builds a bundle in memory. The worker downloads the files from NCBI, runs that code in Pyodide with pandas, and returns the bundle's JSON files. The page keeps them in a series store, which the existing manifest and file loaders read from, so every step works unchanged on top.

**Tech Stack:** Python (pandas, NumPy, SciPy), Pyodide 314.0.8 (pandas 3.0.2), React 19 + TypeScript, Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-15-m7-load-geo-series-design.md

## Global Constraints

- Static site, no server. The browser fetches only from `https://ftp.ncbi.nlm.nih.gov/geo`, the site itself and the Pyodide CDN.
- Python does every calculation. JavaScript may count rows (menus, the Data step).
- Core Python takes bytes or text, never URLs. `geo_analyzer.browser` imports no pandas when it loads (`test_the_browser_module_loads_without_pandas` stays green).
- D6: sample values are kept as written ("n/a" stays a value, "" is missing). Nothing is relabeled.
- The demo is unchanged: the same results, numbers and look. Budgets: data ≤ 8,000,000 bytes gzipped, app ≤ 600,000.
- Python results always belong to the dataset on screen: every call names its accession.
- Messages use the spec's wording exactly (copied into Tasks 4 and 6). MB = 1,000,000 bytes.
- The default comparison, the patient field and traits follow the spec's rules exactly (Task 3).
- Commits use the repo's configured identity and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- Switching datasets in one visit (a series, then the demo, then the series again): each step shows its own dataset's numbers, and a late answer for the other dataset is dropped. Tested in Task 5 (client) and Task 7 (e2e).
- One series asked for by several components at once (top bar, gate, prefetch): it downloads once. Tested in Task 7 (store unit test, and an e2e count of matrix requests).
- Field names with spaces and capitals ("Smoking Status") in links: a reloaded link keeps the comparison and the Sample map color. Tested in Task 7 (settings) and Task 8 (e2e).
- Values like "n/a" and empty cells: shown as written or as missing, and number detection ignores the empty ones. Tested in Task 3.
- A fourth series opened in one visit: the oldest is dropped everywhere (Python, the client, the page caches), and going back to it downloads it again. Tested in Task 7.

---

### Task 1: The parser keeps characteristics apart from GEO's fields

**Files:**
- Modify: `src/geo_analyzer/geo_parse.py` (`SeriesMatrix`, `parse_series_matrix`, `_build_sample_table`)
- Test: `tests/test_geo_parse.py`

**Interfaces:**
- Produces: `SeriesMatrix.fields: pd.DataFrame` (GEO's own sample fields: `title`, `source_name_ch1`, `organism_ch1`, …; index `sample_id`), `SeriesMatrix.characteristics: pd.DataFrame` (one column per characteristic key, same index). `SeriesMatrix.samples` becomes a property that joins the two and raises `ValueError("Characteristic name(s) clash with GEO field names: [...]")` on a clash. `prepare.py` keeps using `matrix.samples` for GSE10072.

- [ ] **Step 1: Write the failing test** `test_characteristic_named_like_a_geo_field_is_kept_apart`: a series text with `!Sample_type "RNA"` and `!Sample_characteristics_ch1 "type: tumor"` gives `matrix.fields.loc["GSM1", "type"] == "RNA"` and `matrix.characteristics.loc["GSM1", "type"] == "tumor"`, and `matrix.samples` raises `ValueError` matching `"clash"`.
- [ ] **Step 2:** `pytest -q tests/test_geo_parse.py`. Expected: the new test fails (parsing raises).
- [ ] **Step 3: Implement.** The clash check moves from parsing into the `samples` property.
- [ ] **Step 4:** `pytest -q`. Expected: all pass, including the existing `samples` tests.
- [ ] **Step 5: Commit** `feat(python): keep sample characteristics apart from GEO's own fields`.

### Task 2: Bundle files in memory, and bundle format 4

**Files:**
- Modify: `src/geo_analyzer/export.py`, `src/geo_analyzer/bundle.py` (`BUNDLE_FORMAT_VERSION = 4`), `web/src/data/bundle.ts` (`BUNDLE_FORMAT_VERSION = 4`, `Manifest`)
- Test: `tests/test_export.py`, `tests/test_bundle.py`, `web/src/data/bundle.test.ts`

**Interfaces:**
- Produces: `export.bundle_files(metadata: pd.DataFrame, expression: pd.DataFrame, genes: pd.DataFrame, facts: Mapping[str, object], gene_sets: Mapping[str, list[str]], comparisons: Mapping[str, Mapping]) -> tuple[dict, dict[str, bytes]]`. It returns the manifest and every file, `manifest.json` included. `facts` holds the manifest entries the caller knows: accession, title, platform, pubmed_ids, origin, traits, sample_fields, source, preparation, citation, plus the demo's tissue_counts/patients/complete_pairs or the series' patient_field. `bundle_files` adds format_version, n_genes, n_samples, matrix, gene_sets, files, software, results and default_comparison, as `export_bundle` does today. `export_bundle` reads the CSVs and the GMT, builds `facts`, calls `bundle_files` and writes the files (manifest last).
- Manifest format 4 adds `origin: "build" | "browser"` and `sample_fields: list[str]`. Build bundles write `sample_fields` equal to `traits`.
- TS `Manifest` gets `format_version: 4`, `origin: "build" | "browser"`, `sample_fields: string[]`, `patient_field?: string | null`, `source: { series_matrix: SourceFile; annotation: Record<string, SourceFile> }` with `SourceFile = { url: string; file: string; bytes: number; sha256: string }`. The demo-only fields stay required until Task 8.

- [ ] **Step 1: Write the failing tests:**
  - `test_manifest_says_the_bundle_was_made_at_build_time`: the mini bundle's manifest has `origin == "build"`, `format_version == 4` and `sample_fields == manifest["traits"]`.
  - `test_bundle_files_in_memory_match_the_exported_files`: `prepare_dataset` on the mini fixture, then `bundle_files` from the in-memory frames, gives the same bytes for every file `export_bundle` wrote.
  - The bundle test's version assertion becomes 4, and a vitest case refuses a format-3 manifest.
- [ ] **Step 2:** `pytest -q tests/test_export.py tests/test_bundle.py`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `pytest -q && cd web && npm run typecheck && npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `refactor(python): build a bundle's files in memory; bundle format 4`.

### Task 3: Sample fields, patient field, traits and the default comparison

**Files:**
- Create: `src/geo_analyzer/series.py` (this task: pure functions on DataFrames)
- Test: `tests/test_series.py`

**Interfaces:**
- Produces:
  - `sample_fields(fields: pd.DataFrame, characteristics: pd.DataFrame) -> pd.DataFrame`: column `"source name"` (from `source_name_ch1`), then the characteristics in file order. Values are stripped; `""` becomes missing. A column whose every present value parses as a number becomes numeric. A name already taken (`sample_id`, `title`, `patient_id`, or an earlier field) gets `" (2)"`, `" (3)"`.
  - `find_patient_field(table: pd.DataFrame) -> str | None`.
  - `trait_fields(table: pd.DataFrame, patient: str | None) -> list[str]`.
  - `default_comparison(table: pd.DataFrame, traits: list[str]) -> dict | None`: compare kwargs `{"trait", "group_a", "group_b", "subset": None, "paired": False, "excluded": []}`.
  - `comparison_id(kwargs: Mapping) -> str`: `[group_b, "vs", group_a, *subset values, "paired" if paired]` joined by "-", runs of non-alphanumerics → "-", trimmed, lower-cased.
  - `REFERENCE_WORDS = ("normal", "control", "healthy", "adjacent", "non-tumor")`.
- Rules (from the spec):
  - Patient field: at least 3 values each shared by exactly 2 samples, and none by more. If several fields qualify, the most shared values wins; ties go to file order.
  - Traits: fields with at least two distinct values, except text fields where every present value is unique, and the patient field.
  - Default comparison: the first *text* trait with exactly two values and at least 3 samples in each. A is the value containing a reference word (any case), if exactly one does; otherwise A is the alphabetically first. **Ruling (plan):** if no field has exactly two such values, use the first text trait with at least two values of ≥3 samples, taking its two largest values (ties alphabetical), then order them by the same rule. Without the fallback, a series whose only grouping field has three values (say control, drug A, drug B) could not be compared at all, though option A lets the user pick. None when nothing qualifies.

- [ ] **Step 1: Write the failing tests** (small hand-made frames):
  - `test_fields_start_with_the_source_name_then_characteristics_in_file_order`
  - `test_empty_values_are_missing_and_na_text_is_kept` ("n/a" stays "n/a"; "" → missing)
  - `test_a_field_of_numbers_becomes_numeric` ("61", "", "70" → 61, missing, 70)
  - `test_taken_names_get_a_number` (a characteristic "title" → "title (2)")
  - `test_patient_field_values_are_shared_by_two_samples` (subject S1,S1,S2,S2,S3,S3 → "subject")
  - `test_a_value_shared_by_three_samples_rules_a_field_out`
  - `test_the_field_with_most_shared_values_wins`
  - `test_traits_leave_out_constant_unique_and_patient_fields`
  - `test_default_comparison_takes_the_first_two_valued_text_field` (source name "Lung tumor"/"Normal lung", 4 each → A "Normal lung", B "Lung tumor")
  - `test_reference_group_falls_back_to_alphabetical_order` ("COPD"/"asthma" → A "COPD", B "asthma"; Python's default string order)
  - `test_a_three_valued_field_gives_its_two_largest_groups` (control 5, drug A 4, drug B 3 → A "control", B "drug A")
  - `test_no_default_when_no_field_has_two_groups_of_three`
  - `test_comparison_id_is_a_lower_case_slug` (`{"group_a": "Normal lung", "group_b": "Lung tumor"}` → `"lung-tumor-vs-normal-lung"`)
- [ ] **Step 2:** `pytest -q tests/test_series.py`. Expected: fails (module missing).
- [ ] **Step 3: Implement** the functions in `series.py`.
- [ ] **Step 4:** `pytest -q tests/test_series.py`. Expected: pass.
- [ ] **Step 5: Commit** `feat(python): sample fields, patient field and default comparison for any series`.

### Task 4: Prepare a downloaded series in memory

**Files:**
- Modify: `src/geo_analyzer/series.py`
- Create: `tests/fixtures/gse900001_series_matrix.txt`, `tests/fixtures/gpl900001.annot` (shared with the e2e tests)
- Test: `tests/test_series.py`

**Fixture (made up):** series GSE900001, title "A made-up lung series for tests", PubMed 12345678, platform GPL900001, `channel_count` 1, organism Homo sapiens.
- 8 samples GSM9000001–GSM9000008: patients S1–S4, each with "Lung tumor" and "Normal lung" (source name).
- Characteristics: `type: tumor|normal` (clashes with GEO's `type`), `subject: S1…S4`, `Smoking Status: never` (S1, S2) or `current` (S3, S4), `age:` 61, 70, 61, 66 for S1–S4 (S1 and S3 share 61, so age can't pass as a patient field), `batch: B1` (S1, S3) or `B2`, and `stage: IA` on tumors, `n/a` on normals.
- 30 probes P001–P030, log2 values 6–12, with P001–P005 2 units higher in tumors.
- The annotation maps P001–P028 to genes 1001–1028 (GENE1–GENE28). P029 has no gene and P030 maps to `1029///1030`, so 28 genes.

**Interfaces:**
- Produces:
  - `class UnsupportedSeries(ValueError)`.
  - `SeriesHeader` (frozen dataclass: `accession, title, platforms, organisms, channel_counts, has_values, pubmed_ids`).
  - `read_header(series: bytes) -> SeriesHeader`: reads lines up to the table; `has_values` is whether a data row follows the table's header row.
  - `check_supported(header: SeriesHeader) -> None`.
  - `prepare_series(accession: str, series: bytes, annotation: bytes, *, collapse_method: str = DEFAULT_COLLAPSE_METHOD) -> PreparedDataset`.
  - `series_bundle(prepared: PreparedDataset, gene_sets: Mapping[str, list[str]], sources: Mapping) -> tuple[dict, dict[str, bytes]]`.
- `prepare_series` runs the parse, the fields (Task 3) and M1's validation, log check, probe classification and collapse. It uses no comparison validation.
  - Metadata columns: `title`, `patient_id` (the patient field's values as text, only when one is found), then the fields.
  - Summary keys: accession, title, platform, pubmed_ids, annotation_file, samples, log_scale, collapse_method, annotation, validation_warnings, patient_field, sample_fields, traits, default_comparison.
- `series_bundle` calls `bundle_files` with:
  - `origin: "browser"`, and `citation: f"{title}. PubMed {', '.join(ids)}"` (or just the title when there are no IDs);
  - `source`: the sources mapping, each file given its `bytes` and `sha256`;
  - comparisons `{comparison_id(default): default}`, or `{}` when there is no default.
- Exact messages (`acc` = accession; the checks run in this order):
  - `{acc} has a separate file for each platform ({GPL…, GPL…}). Series with several platforms aren't supported yet.` (more than one platform in the header)
  - `{acc} is from {organisms joined by " and "}. Only human series are supported, because the pathway gene sets are human.` (any organism other than Homo sapiens)
  - `{acc} uses two-colour arrays, which measure ratios between samples. Only one-colour arrays are supported.` (any channel_count 2)
  - `{acc} has no expression values in its series matrix. RNA-seq series usually keep them in separate files, which this app can't read yet.`
  - `Only {found:,} of {total:,} probes of {acc} are in {platform}'s annotation, so the series can't be matched to genes.` (found < total / 2; raised by `prepare_series`)
  - `The downloaded file is for {file's accession}, not {acc}.` (raised by `prepare_series` when they differ)
  - Validation errors raise M1's `ValidationError` unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `test_header_names_the_platform_without_reading_the_table`
  - `test_a_mouse_series_is_refused` / `test_a_two_colour_series_is_refused` / `test_a_series_without_values_is_refused` / `test_a_series_with_two_platforms_is_refused`: the fixture with one line replaced; each asserts the exact message.
  - `test_probes_missing_from_the_annotation_are_refused` (an annotation of P001–P010 only gives "Only 10 of 30 probes of GSE900001 are in GPL900001's annotation, …").
  - `test_a_file_for_another_series_is_refused`
  - `test_text_in_the_value_table_stops_preparation` (`pytest.raises(ValidationError)`).
  - `test_the_fixture_prepares_into_28_genes_with_subject_as_patient`: 8 samples, 28 genes, `summary["patient_field"] == "subject"`, the `type` field present, and traits `["source name", "type", "Smoking Status", "age", "batch", "stage"]`.
  - `test_series_bundle_holds_the_default_comparison_and_its_results`: manifest origin "browser"; `default_comparison == "lung-tumor-vs-normal-lung"`; result files qc.json, pca.json, compare.lung-tumor-vs-normal-lung.json and pathways.lung-tumor-vs-normal-lung.json; the source records carry bytes and SHA-256; `read_bundle(files)` succeeds.
- [ ] **Step 2:** `pytest -q tests/test_series.py`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `pytest -q`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(python): prepare a downloaded GEO series in memory`.

### Task 5: Browser entry points keep datasets by accession

**Files:**
- Modify: `src/geo_analyzer/browser.py`, `web/src/python/protocol.ts`, `web/src/python/client.ts`, `web/src/python/worker.ts`, `web/src/python/results.ts`, `web/scripts/pyodide-check.mjs`
- Test: `tests/test_browser.py`, `web/src/python/client.test.ts`, `web/src/python/results.test.ts`

**Interfaces:**
- Python `geo_analyzer.browser`:
  - `load_bundle(folder: str) -> str` keeps each bundle under its accession.
  - `call(accession: str, name: str, kwargs_json: str = "{}") -> str` raises `RuntimeError(f"{accession} isn't loaded.")` for an unknown accession.
  - `inspect_series(series) -> str`: JSON `{"platform", "title"}`; it runs `read_header` and `check_supported`.
  - `open_geo(accession, series, annotation, gene_sets, sources_json, on_stage=None) -> str`: JSON `{"manifest": {...}, "files": {name: parsed JSON}}`. The files are every JSON file except manifest.json and gene_sets.json. It keeps the bundle and calls `on_stage("reading")`, then `on_stage("results")`.
  - `forget(accession: str) -> None`.
  - Byte arguments may be `bytes` or a Pyodide `JsProxy` (`.to_bytes()`). `series` is imported inside the functions, never at module level.
  - `open_geo` re-raises a `ValidationError` as a `ValueError` whose message is all its errors joined by a space. The page shows only a traceback's last line, so one problem per line would lose all but the last.
- TS:
  - `WorkerRequest` call becomes `{ type: "call"; id; accession; name; kwargs }`.
  - `PythonClient.call<T>(accession: string, name: string, kwargs?)`.
  - `createResultCache` passes the accession and gains `forget(accession: string): void`, which drops that accession's answers.

- [ ] **Step 1: Write the failing tests:**
  - `test_two_datasets_answer_separately` (load two mini bundles under different accessions; `call` on each returns its own sample ids)
  - `test_a_forgotten_dataset_must_be_loaded_again`
  - `test_open_geo_returns_the_manifest_and_files_and_keeps_the_bundle` (on the Task 4 fixture; then `call("GSE900001", "qc", "{}")` works; the stages are `["reading", "results"]`)
  - `test_inspect_series_refuses_a_mouse_series`
  - `test_open_geo_reports_every_validation_error_on_one_line` (a fixture with two problems gives one line that names both)
  - Vitest: the client sends `accession` with each call, and the result cache keys and forgets by accession.
- [ ] **Step 2:** `pytest -q tests/test_browser.py && cd web && npx vitest run src/python`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The worker passes `request.accession` to `browser.call`, and `pyodide-check.mjs` calls `browser.call(ACCESSION, …)`.
- [ ] **Step 4:** Rebuild the wheel (`rm -rf build/wheel && python -m pip wheel . --no-deps --quiet -w build/wheel && cp build/wheel/geo_analyzer-*-py3-none-any.whl web/public/py/geo_analyzer.whl`), then `pytest -q && cd web && npx vitest run && npm run check:pyodide`. Expected: all pass, 8 ✓.
- [ ] **Step 5: Commit** `feat: Python keeps datasets by accession; GEO entry points for the worker`.

### Task 6: Real series, the size limit and the worker's download

**Files:**
- Create: `tests/test_series_real.py`, `web/scripts/geo-check.mjs`, `web/src/python/geoFiles.ts`, `web/src/python/geoFiles.test.ts`
- Modify: `scripts/build_web_assets.sh` (copy `web/public/data/GSE10072/gene_sets.json` to `web/public/data/gene_sets.json`), `web/scripts/check-dist.mjs` (`REQUIRED` adds `data/gene_sets.json`), `web/package.json` (`"check:geo": "node scripts/geo-check.mjs ../data/raw public"`), `.github/workflows/ci.yml`, `web/src/python/protocol.ts`, `web/src/python/client.ts`, `web/src/python/worker.ts`

**Interfaces:**
- `geoFiles.ts`:
  - `GEO_BASE = "https://ftp.ncbi.nlm.nih.gov/geo"`, `MAX_SERIES_BYTES` (Step 4), `SERIES_ACCESSION = /^GSE\d+$/`.
  - `geoFolder(acc)` (GSE32863 → GSE32nnn, GSE123 → GSEnnn, GPL570 → GPLnnn), `seriesFolderUrl(acc)`, `annotationUrl(platform)`.
  - `matrixFiles(listingHtml: string): string[]` (the `href`s ending in `_series_matrix.txt.gz`, each once, in order) and `platformsOf(files: string[]): string[]`.
  - `megabytes(bytes: number, digits: number): string`.
  - `messages`:
    - `noSeries(acc)`: "GEO has no series {acc}. Check the number."
    - `noMatrix(acc)`: "{acc} has no series matrix file on GEO." (**Ruling (plan):** the spec has no message for a folder with no matrix file.)
    - `severalPlatforms(acc, platforms)`: the Task 4 wording.
    - `tooLarge(acc, bytes)`: "{acc}'s series matrix is {whole MB} MB. The browser can open series up to {limit} MB."
    - `noAnnotation(platform)`: "Platform {GPL} has no NCBI annotation file, so its probes can't be matched to genes. It isn't supported yet."
    - `downloadFailed(file, reason)`: "Couldn't download {file} from NCBI ({reason}). Check the connection and try again."
    - `geneSetsFailed(reason)`: "Couldn't download the gene sets ({reason}). Check the connection and try again."
  - Reasons are `HTTP {status}` or `network error`. The file names are `the file list of {acc}`, `{matrix file name}` and `{GPL}.annot.gz`.
- Protocol:
  - Requests `{ type: "open-geo"; id; accession }` and `{ type: "forget"; id; accession }`.
  - Messages `{ type: "progress"; id; progress: OpeningProgress }`, and failure gains `retry?: boolean`.
  - `OpeningProgress = { python: boolean; series: Transfer | null; annotation: (Transfer & { platform: string }) | null; stage: "downloading" | "reading" | "results" }`, with `Transfer = { received: number; total: number | null; done: boolean }`.
  - `OpenedSeries = { manifest: Manifest; files: Record<string, unknown> }`.
- `PythonClient`:
  - `openGeo(accession, onProgress: (p: OpeningProgress) => void): Promise<OpenedSeries>`. On success, `loadBundle(accession)` resolves without asking the worker. A failure rejects with `WorkerFailure extends Error { retry: boolean }`.
  - `forget(accession): void`: drops it from `loadBundle`'s cache and tells the worker.
- Worker `open-geo`, in order:
  1. Start loading pandas (the same retry rule as NumPy; on failure "Couldn't download pandas from cdn.jsdelivr.net. The network or a content blocker may be stopping it.", retry).
  2. Fetch the listing (404 → `noSeries`). Then 0 files → `noMatrix`, more than one → `severalPlatforms`.
  3. Download the matrix as a stream, with progress posted at most every 100 ms. Check `Content-Length` against `MAX_SERIES_BYTES` before reading the body.
  4. Once Python and pandas are ready, `inspect_series`.
  5. Download the annotation (404 → `noAnnotation`) and `data/gene_sets.json` from the site.
  6. `open_geo` with an `on_stage` callback that posts progress.
  - Network and non-404 HTTP failures, and pandas, have `retry: true`; everything else `false`.
- `geo-check.mjs` loads the wheel like `pyodide-check.mjs`, plus pandas. It opens GSE32863 first, then GSE19804, then GSE10072 from `data/raw/<acc>/` through `inspect_series` and `open_geo`, and prints the wasm memory (`pyodide._module.HEAP8.buffer.byteLength`) after pandas loads and after each series. It fails unless:
  - GSE32863: 116 samples, 19,405 genes, patient field "subject", default comparison source name "Adjacent non-tumor lung" (A) vs "Lung adenocarcinoma" (B);
  - GSE19804: 120 samples, no patient field, "frozen tissue of adjacent normal" vs "frozen tissue of primary tumor";
  - GSE10072: 107 samples, 12,502 genes, and the default comparison's `samples_a`, `samples_b`, `log2fc`, `t`, `p` and `fdr` agree (`agreement.differences`) with the demo's `compare.tumor-vs-normal.json`.

- [ ] **Step 1: Write the failing tests:**
  - `tests/test_series_real.py`. Each test skips unless `data/raw/<acc>/manifest.json` exists, with the reason "run: python -m geo_analyzer fetch <acc>".
    - `test_gse32863_opens_with_subject_pairs`: 116 samples; 48,803 probes → 19,405 genes (one gene 28,721, several 21, none 20,061, not in annotation 0, dropped 9,316); patient field "subject"; 57 patients in both default groups; 58/58.
    - `test_gse19804_opens_unpaired`: 120 samples; 60/60; no patient field. Its gene count is recorded on the first run and pinned in the test.
    - `test_gse10072_through_the_generic_path_gives_the_demo_matrix`: `series_bundle`'s expression.f32 equals `web/public/data/GSE10072/expression.f32` byte for byte (skip without the bundle).
  - `geoFiles.test.ts`: each URL and message above, `matrixFiles` on a saved NCBI listing snippet, and `platformsOf(["GSE5-GPL570_series_matrix.txt.gz", "GSE5-GPL96_series_matrix.txt.gz"])` → `["GPL570", "GPL96"]`.
  - Client tests: progress goes to the right callback; a failure's `retry` flag carries through; after `openGeo` succeeds, `loadBundle` sends nothing.
- [ ] **Step 2:**
  - `python -m geo_analyzer fetch GSE32863 && python -m geo_analyzer fetch GSE19804`
  - `pytest -q tests/test_series_real.py && cd web && npx vitest run src/python`
  - Expected: the new tests fail.
- [ ] **Step 3: Implement** geoFiles, the protocol, the client, the worker, the build script, check-dist, geo-check and the CI changes:
  - Cache `data/raw/GSE32863` and `data/raw/GSE19804` under key `geo-raw-m7-series-v1`.
  - After the limma step, add "Open the M7 series in Python": the two fetches, then `pytest -q tests/test_series_real.py`.
  - Add `npm run check:geo` after `npm run check:pyodide`.
- [ ] **Step 4: Set the size limit:** `scripts/build_web_assets.sh && cd web && npm run check:geo`. With B = the MB after pandas and P = the MB after GSE32863 (29.78 MB compressed), set `MAX_SERIES_BYTES` to `floor((2048 − B) / ((P − B) / 29.78) / 5) × 5` MB, at most 100 MB. Record B, P and the limit in the ledger.
- [ ] **Step 5:** `pytest -q && cd web && npx vitest run && npm run check:geo`. Expected: all pass, and check:geo prints three ✓ lines.
- [ ] **Step 6: Commit** `feat: the worker opens a GEO series from NCBI; checks on GSE32863, GSE19804 and GSE10072`.

### Task 7: The page opens a series: store, links, gate and progress

**Files:**
- Create: `web/src/data/series.ts`, `web/src/data/series.test.ts`, `web/src/components/SeriesGate.tsx`, `web/src/components/OpeningPanel.tsx`, `web/e2e/geo.ts`, `web/e2e/open-series.spec.ts`
- Modify: `web/src/data/bundle.ts` (`requestManifest`), `web/src/data/results.ts` (`loadJson`), `web/src/python/results.ts`, `web/src/route.ts`, `web/src/route.test.ts`, `web/src/settings.ts`, `web/src/settings.test.ts`, `web/src/components/AppShell.tsx`, `web/src/components/NotFound.tsx`, `web/src/python/selfCheck.ts`, `web/e2e/navigation.spec.ts`

**Interfaces:**
- `series.ts`:
  - `KEPT_SERIES = 3`.
  - `isDownloaded(accession): boolean` (anything but `DEMO_ACCESSION`).
  - `createSeriesStore(client: { openGeo; forget }, keep = KEPT_SERIES)`, returning `open(accession): Promise<OpenedSeries>`, `opening(accession): Opening | undefined`, `retry(accession)`, `subscribe(listener)` and `onForget(listener: (accession) => void)`.
  - `type Opening = { state: "opening"; progress: OpeningProgress } | { state: "open" } | { state: "failed"; message: string; retry: boolean }`.
  - The default instance `seriesStore` and `useOpening(accession): Opening`.
  - One request per accession. A failure is forgotten, so `retry` opens again. A 4th successful open forgets the oldest-opened series: `client.forget`, then the listeners.
  - When Python is unavailable, the message is "Opening a GEO series needs Python, which couldn't load: {detail}" (retry false).
- `bundle.ts` `requestManifest` and `results.ts` `loadJson`: for downloaded accessions, read from `seriesStore.open(accession)` (a missing file → "Couldn't load {file}."). A failed request is not cached, and a forgotten series' entries are deleted (`onForget`). `pythonResults` waits for `seriesStore.open` instead of `loadBundle` for downloaded accessions, and forgets on `onForget`.
- `route.ts`: `parseHash` accepts any accession matching `SERIES_ACCESSION`; `normalizeAccession(text): string | null` trims and upper-cases.
- `settings.ts`: `TRAIT` and the `color` pattern become `/^.{1,100}$/`, and the comparison id pattern stays `/^[a-z0-9-]+$/`.
- `selfCheck.ts`: idle unless `manifest.origin === "build"`.
- `NotFound`: "This link doesn't match a page in GEO Analyzer."
- `SeriesGate` wraps the step in `AppShell`'s main area. It shows the step when the accession is the demo or the series is open; otherwise `OpeningPanel` (`data-testid="opening"`), or the failure in an `Alert` (`data-testid="opening-error"`) with a **Try again** button when `retry`.
- Panel rows, each marked ✓ done, ● in progress or ○ waiting, with screen-reader text "done", "in progress" or "waiting":
  - "Loading Python" (done: "Python ready")
  - "Downloading the series matrix" + " 12.4 of 29.8 MB" (or " 12.4 MB" when the total is unknown)
  - "Downloading the platform annotation" + " (GPL…)" once known + progress
  - "Reading samples and values, matching probes to genes"
  - "First results"
  - Heading: "Opening {accession}".
- `e2e/geo.ts`: `routeGeo(context, { abortFirstMatrix?: boolean })` serves NCBI from the Task 4 fixtures (read from `../tests/fixtures`, gzipped on the fly) and answers 404 for anything else on the NCBI host:
  - GSE900001: the fixture.
  - GSE900002: organism Mus musculus.
  - GSE900003: channel_count 2.
  - GSE900004: empty table.
  - GSE900005: a listing with GPL570 and GPL96 files.
  - GSE900006: platform GPL900099, whose annotation is a 404.
  - GSE900007: listing 404.
  - GSE900008: a 61,000,000-byte matrix.
  - GSE900009: every source name and characteristic value the same.
  - Each variant also has the fixture's accession replaced.

- [ ] **Step 1: Write the failing tests:**
  - Vitest, `series.test.ts`: `opening twice shares one request`; `progress updates the opening state`; `a failure is forgotten so Try again opens again`; `a fourth series forgets the first everywhere` (client.forget called, onForget fired); `a Python failure gets the needs-Python message`.
  - Vitest, `route.test.ts`: `#/GSE32863/data` is a step; `#/gse32863/data` and `#/XYZ/data` are not found; `normalizeAccession(" gse32863 ") === "GSE32863"`.
  - Vitest, `settings.test.ts`: `trait=Smoking+Status&a=never&b=current` round-trips, and `color=Smoking+Status` too.
  - e2e, `open-series.spec.ts` (routeGeo on):
    - `opening a series shows the progress, then the step`: `#/GSE900001/quality` shows `opening` with "Downloading the series matrix", then the Quality figure. The matrix is requested exactly once.
    - `each unsupported series gets its message`: GSE900002–GSE900008, each showing its exact message.
    - `a failed download can be tried again`.
    - `without Python, opening says why` (cdn.jsdelivr.net aborted).
    - `switching between a series and the demo keeps each one's numbers`: GSE900001 Quality, then the demo's Data step shows 12,502, then GSE900001 Quality again without a second download.
  - `navigation.spec.ts`: the mistyped links become `#/GSE10072/qualty` and `#/XYZ/data`.
- [ ] **Step 2:** `cd web && npx vitest run && cd .. && scripts/build_web_assets.sh && cd web && BASE_PATH=/geo-analyzer/ npm run build && npx playwright test e2e/open-series.spec.ts --project=chromium`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** the same commands, then `npx playwright test --project=chromium --project=webkit`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(web): open a GEO series from a link, with progress and clear failures`.

### Task 8: The steps on a downloaded series

**Files:**
- Create: `web/src/data/fields.ts`, `web/src/data/fields.test.ts`, `web/src/components/NoComparison.tsx`
- Modify: `web/src/data/bundle.ts` (`tissue_counts`, `patients`, `complete_pairs` optional), `web/src/steps/DataStep.tsx`, `web/src/steps/CompareStep.tsx`, `web/src/steps/PathwaysStep.tsx`, `web/src/steps/ReportStep.tsx`, `web/src/steps/report.ts`, `web/src/steps/report.test.ts`, `web/src/components/GenePanel.tsx`, `web/e2e/open-series.spec.ts`

**Interfaces:**
- `fields.ts`:
  - `fieldSummary(samples: Samples, field: string, shown = 6): { kind: "text" | "numbers"; values: { value: string; count: number }[]; more: number; min?: number; max?: number; missing: number }`. Values are ordered by count, then natural order.
  - `fieldText(summary): string`: "Lung tumor (4), Normal lung (4)", or "Numbers, 61 to 70", plus ", and 3 more values" and "; 4 missing".
  - `patientsText(manifest: Manifest, samples: Samples): string`:
    - "Linked by the field subject: 4 patients, 4 with samples in both default groups."
    - "Linked by the field subject: 4 patients." (no default comparison)
    - "No sample field links a patient's samples, so the paired test isn't offered."
- Data step, when `origin === "browser"`:
  - Samples: the count alone. Patients: `patientsText`.
  - The smoking table's place holds "Sample fields": a table with columns Field and Values, `data-testid="sample-fields"`, and the caption "**Sample fields.** As GEO lists them, with the number of samples for each value."
  - The sample table's columns: Sample, Title, Patient (when `patient_id` exists), then `sample_fields` without the patient field, each labelled with its first letter capitalized. The demo's columns stay as they are.
- `NoComparison`: "No sample field splits these samples into two groups of at least 3." Compare, Pathways, Report and the gene panel show it when `comparisons(manifest)` is empty.
- `methodsText`, when `origin === "browser"`:
  - after the first sentence: "The series matrix ({file}, {bytes:,} bytes, SHA-256 {sha256}) and the platform annotation ({file}, {bytes:,} bytes, SHA-256 {sha256}) were downloaded from NCBI in the browser."
  - instead of the recalculation and self-check sentences: "The series was prepared and analyzed in the browser with {browserPython}."
- Report findings: without `tissue_counts`, the first sentence is "{n} samples." The citation line already uses `manifest.citation`.

- [ ] **Step 1: Write the failing tests:**
  - Vitest: `fieldSummary` and `fieldText` on the fixture's columns, including "n/a" kept and a numbers field; `patientsText`'s three sentences; `methodsText` for a browser manifest (both new sentences, and no "self-check").
  - e2e, on GSE900001:
    - `a downloaded series' Data step lists its fields and patients`: "Linked by the field subject: 4 patients, 4 with samples in both default groups."; the fields table has "Smoking Status"; the sample table has a Title column.
    - `Compare starts on the default comparison and recalculates`: the menus show source name, Normal lung vs Lung tumor. Changing the trait to "Smoking Status" recalculates, and reloading that link keeps it.
    - `Sample map colors by any field`: color by "batch" survives a reload.
    - `Pathways and Report work`: the Report has the citation "A made-up lung series for tests. PubMed 12345678" and the download sentence.
    - `a series with nothing to compare says so` (GSE900009 on Compare).
- [ ] **Step 2:** `cd web && npx vitest run && BASE_PATH=/geo-analyzer/ npm run build && npx playwright test e2e/open-series.spec.ts --project=chromium`. Expected: the new tests fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** `npm run lint && npm run typecheck && npx vitest run && BASE_PATH=/geo-analyzer/ npm run build && npx playwright test --project=chromium --project=webkit`. Expected: all pass, and the demo's tests are unchanged.
- [ ] **Step 5: Commit** `feat(web): every step works on a downloaded series`.

### Task 9: The start page opens a series

**Files:**
- Modify: `web/src/components/StartPage.tsx`, `web/e2e/start.spec.ts`

**Interfaces:**
- Consumes: `normalizeAccession` (Task 7).
- The "Load a GEO dataset" card becomes a form titled "Open a GEO series":
  - The input is labelled "GEO series accession", with placeholder "GSE32863".
  - The button is "Open".
  - Help text: "Human, one-colour microarrays. Your browser downloads the files from NCBI."
  - An invalid entry shows "A GEO series accession looks like GSE32863." under the input, tied to it with `aria-describedby`.
  - A valid one goes to `#/<accession>/data`; GSE10072 goes to the demo.
  - One card stays "Coming later".

- [ ] **Step 1: Write the failing e2e tests** in `start.spec.ts`:
  - `the start page opens a series by accession`: " gse900001 " plus Enter goes to `#/GSE900001/data` with routeGeo on.
  - `a mistyped accession is explained`: "GDS123".
  - `GSE10072 opens the demo`.
  - The existing "Coming later" count becomes 1.
- [ ] **Step 2:** `cd web && BASE_PATH=/geo-analyzer/ npm run build && npx playwright test e2e/start.spec.ts --project=chromium`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in the existing card style.
- [ ] **Step 4:** the same command, with `--project=webkit` added. Expected: pass.
- [ ] **Step 5: Commit** `feat(web): open a GEO series from the start page`.

### Task 10: Real NCBI check, docs and final numbers

**Files:**
- Create: `web/e2e/real-ncbi.spec.ts`
- Modify: `docs/analysis_decisions.md` (D21), `PRD.md` (§5.1 status and the M7 row), `README.md` (status)

- [ ] **Step 1: Write** `real-ncbi.spec.ts`. It is skipped unless `E2E_REAL_NCBI=1`, with a 300 s timeout per test.
  - GSE32863 from the start page reaches its Data step with "116" samples and "subject", and Compare shows "Adjacent non-tumor lung".
  - GSE19804 shows 120 samples and the no-pairing sentence.
- [ ] **Step 2: Run it once against real NCBI:** `cd web && E2E_REAL_NCBI=1 npx playwright test e2e/real-ncbi.spec.ts --project=chromium --project=webkit`. Expected: 4 passed. Record the time from Open to the Data step for each series in the ledger.
- [ ] **Step 3: Write D21**, "Open any GEO series with its own sample fields". Cover:
  - the decision: the user picks the groups; the field, patient and default rules; the supported series;
  - the alternatives: hand-written mappings per series, guessing from keywords;
  - why: D6, so nothing is relabeled;
  - the effect: the GSE32863, GSE19804 and GSE10072 numbers from Task 6.
- [ ] **Step 4: Update the docs:**
  - PRD §5.1 row status → "M7".
  - The M7 row → `| M7 ✓ | … | Done <date>. Opens GSE10072, GSE32863 and GSE19804 in the browser; GSE10072 opened this way matches the demo. Gzipped: app <n> bytes, data <n> bytes |`, with the numbers from `npm run build`.
  - README status → "Milestone 7 (open any GEO series by accession) done. Next: Milestone 8, using your own file."
- [ ] **Step 5: Run the full gate** (the project's gate command, including `npm run check:geo`). Expected: everything passes.
- [ ] **Step 6: Commit** `docs: D21 and M7 marked done`.
