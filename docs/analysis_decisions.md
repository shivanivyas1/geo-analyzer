# Analysis decision log

This file records every choice that could change the results: what was decided, what else was considered, why, and what it did to the data. Numbers come from `data/processed/GSE10072/summary.json` (`python -m geo_analyzer prepare GSE10072`).

You should be able to explain each entry in an interview without notes.

---

## D1. Use the authors' processed values, not the raw CEL files

- **Date:** 2026-12-12 (Milestone 1)
- **Decision:** analyze the RMA-normalized values the authors deposited in the GEO series matrix.
- **Alternatives:** re-normalize from the raw Affymetrix CEL files (R/Bioconductor `affy`).
- **Why:**
  - These are the same values NCBI's GEO2R uses, which the validation in Milestone 4 needs.
  - It keeps the whole pipeline in Python.
  - Re-normalization is outside the project's scope.
- **Effect:** 107 samples × 22,283 probes, exactly as published.

## D2. Check the scale before any log transform

- **Decision:** use GEO2R's rule. Values need log2 only if the 99th percentile is > 100, or the range is > 50 and the 25th percentile is > 0.
- **Alternatives:** always transform; never transform; decide by eye.
- **Why:** taking the log of already-logged data silently ruins every downstream number. Using GEO2R's rule keeps our results comparable with GEO2R.
- **Effect:** GSE10072 values span 3.7–15.2, so they are already log2 and no transform was applied.

## D3. Identify genes by Entrez Gene ID and record the annotation date

- **Decision:** map probes with GEO's `GPL96.annot` file (column `Gene ID`). Symbols are kept for display only.
- **Alternatives:** use gene symbols as identifiers; re-annotate with current NCBI or MyGene.info data.
- **Why:** symbols get renamed over time, and the GPL96 annotation is dated **Aug 09 2016**. Stable IDs make the cross-cohort comparison in Milestone 5 robust.
- **Effect:** identifiers only; no data change.

## D4. Drop probes that cannot be tied to exactly one gene

- **Decision:** drop four kinds of probe:
  - probes matching several genes (`///`): **1,223**
  - probes with no gene: **1,069**
  - Affymetrix control probes (`AFFX-`): **68**
  - probes missing from the annotation: **0**
- **Alternatives:** count multi-gene probes for every gene they match, which counts the same signal twice; keep control probes.
- **Why:** a probe matching several genes measures an unknown mix of them. Control probes check the lab process; they are not biology.
- **Effect:** 19,923 of 22,283 probes are usable.

## D5. Keep one probe per gene: the one with the highest mean expression

- **Decision:** when a gene has several probes, keep the one with the highest average expression across **all** samples. Ties go to the alphabetically first probe ID, so reruns give the same result.
- **Alternatives:**
  - highest interquartile range (available as `--collapse max_iqr`)
  - averaging the probes
  - staying at probe level
- **Why:**
  - The choice ignores the tumor/normal labels. Choosing by group difference or p-value would bias results toward finding differences.
  - Brighter probes are usually measured more reliably.
  - The rule is simple to explain.
- **Effect:** 19,923 usable probes become **12,502 genes**, and 7,421 extra probes are dropped. Probe-level data is still saved (`expression_probes.csv.gz`) for the probe-level comparison with GEO2R.

## D6. Build metadata strictly from the GEO sample fields

- **Decision:**
  - **tissue** comes from `source_name_ch1` and is cross-checked against the title prefix ("Lung Tumor" or "Normal Lung").
  - **patient_id** is the text after the last `_` in the title (e.g. `GT00006`).
  - Any label not in the mapping is an error, never a guess.
- **Alternatives:** infer tissue from the title alone; map unknown labels to "NA".
- **Why:** a mislabeled sample corrupts every comparison. The patient ID is what links a patient's tumor and normal samples for paired analysis.
- **Effect:**
  - 74 patients: 33 with both tumor and normal, 25 tumor only, 16 normal only.
  - Per-patient smoking status: 28 current, 26 former, 20 never. This **matches the study's own description exactly**, an independent check that the mapping is right.

## D7. Report problems, never fix them silently

- **Decision:** missing values, mismatched samples and unknown labels are reported as warnings or errors. Analysis is blocked on errors.
- **Why:** silent data changes are a classic source of irreproducible results.
- **Effect:** GSE10072 has no missing values and produced no warnings.

## D8. Make every run checkable and repeatable

- **Decision:**
  - Every downloaded file is recorded with a SHA-256 checksum in `manifest.json`. `prepare` refuses files that changed after download, and so does `fetch` when it reuses files already on disk (CI restores them from a cache).
  - Compressed outputs use a fixed timestamp, so reruns produce byte-identical files.
- **Why:** "the same input gives the same output" should be something you can prove, not something you assume.

## D9. Summarize each sample by its quartiles; whiskers show the full range

- **Decision:**
  - Each sample's values are summarized by their minimum, quartiles and maximum. Quartiles use linear interpolation: numpy's default, which is R's `quantile()` type 7.
  - On the Quality step's boxplot, the whiskers span the minimum to the maximum.
- **Alternatives:**
  - Tukey's hinges, as in R's `boxplot()` and `fivenum()`
  - whiskers at 1.5 × IQR, with values beyond them drawn as outlier dots
- **Why:**
  - Type 7 is what most people get from R or Python, so anyone can check the numbers.
  - With thousands of genes per sample, 1.5 × IQR whiskers would show hundreds of ordinary genes as outlier dots. These boxes exist to compare whole samples, not single genes.
- **Effect:** used by the Quality step's chart of every sample's values (`geo_analyzer.qc.sample_quartiles`).
