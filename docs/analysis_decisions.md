# Analysis decision log

This file records every choice that could change the results: what was decided, what else was considered, why, and what it did to the data. Numbers come from `data/processed/GSE10072/summary.json` (`python -m geo_analyzer prepare GSE10072`) and from the output of `python -m geo_analyzer export GSE10072`.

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

## D10. Compare two groups with Welch's t-test; pair by patient only on request

- **Decision:**
  - log2FC = mean(B) − mean(A) on log2 values, so a positive value means higher in B (tumor).
  - Welch's t-test by default. The paired t-test uses complete pairs only: patients with one sample in each group.
  - A gene is "not tested" when a group has fewer than 3 values, or there is no variance to test (both groups flat; for pairs, identical differences).
- **Alternatives:** Student's t-test; Mann–Whitney U; limma's moderated t, offered as a choice since Milestone 6 (D20).
- **Why:**
  - Welch doesn't assume equal variances, and tumors vary more than normal tissue.
  - Pairing removes patient-to-patient differences, but only 33 of 74 patients gave both samples.
- **Effect:** tumor vs normal, 12,502 genes tested: 559 changed (187 up, 372 down) unpaired; 535 changed (178 up, 357 down) paired.

## D11. Control the false discovery rate with Benjamini–Hochberg

- **Decision:** adjust p-values with Benjamini–Hochberg across all tested genes. A gene has changed at FDR < 0.05 and abs(log2FC) ≥ 1.
- **Alternatives:** Bonferroni (too strict for 12,502 tests); Storey's q-value (one more tuning choice).
- **Why:** it controls the share of false positives among the genes called changed, and it is the standard for expression studies.
- **Effect:** 559 changed genes for tumor vs normal; 29 (21 up, 8 down) for current vs never smokers among tumors.

## D12. Flag samples that correlate poorly with the rest; never remove them automatically

- **Decision:** take each sample's median Pearson correlation with every other sample, over the genes with no missing value. Flag a sample more than 3 scaled MADs below the median of those values. Flags are advice.
- **Alternatives:** distance on the sample map (PCA); clustering; removing flagged samples automatically, which hides a decision from the user.
- **Why:** a sample unlike the rest (degraded RNA, a failed hybridization, tissue from the wrong site) correlates less with everyone. A swapped tumor/normal label doesn't show here, because labels never enter the correlation; it shows on the sample map instead. The median and MAD are not pulled by the outliers themselves.
- **Effect:** 3 samples flagged: GSM254642, GSM254697 and GSM254700. They stay in every analysis unless the user leaves them out.

## D13. PCA on all genes, centered but not scaled; the data fixes each component's sign

- **Decision:** PCA of the samples over every gene with no missing value, each gene centered on its mean, not scaled. Up to 10 components. In each component, the gene with the largest absolute loading is positive.
- **Alternatives:** scaling each gene to unit variance; only the most variable genes.
- **Why:** every gene is on the same log2 scale, so scaling would inflate the noise of flat genes. A fixed sign means the browser and the pipeline draw the same map.
- **Effect:** Pyodide recomputes the stored sample map and matches it (347 ms).

## D14. Test which sample traits line up with each component

- **Decision:** test PCs 1–5 against each trait: Kruskal–Wallis for categories (tissue, smoking, sex, stage), Spearman correlation for numbers (age). Benjamini–Hochberg across all of these tests.
- **Alternatives:** ANOVA and Pearson correlation, which assume normally distributed scores.
- **Why:** neither test assumes normal scores. The table shows which traits drive the main differences between samples.
- **Effect:** stored with the sample map (`pca.json`), so the same Pyodide check covers it.

## D15. Find pathways by over-representation in the Hallmark gene sets

- **Decision:** a one-sided hypergeometric test of the changed genes in each MSigDB Hallmark set (version 2026.2.Hs). The background is every tested gene; a set needs 10–500 of its genes in the background; Benjamini–Hochberg across sets. Up, down and all changed genes get separate tables.
- **Alternatives:** GSEA (possible later); GO (thousands of overlapping sets); Reactome.
- **Why:** it is simple to explain. A background of tested genes avoids inflated enrichment. 50 curated, low-redundancy sets give clear results.
- **Effect:** tumor vs normal: 24 of 50 sets at FDR < 0.05 (paired: also 24); current vs never smokers among tumors: 3 of 50.

## D16. Ship precomputed results that are the worker's exact output

- **Decision:** the export runs the worker's own functions on the bundle as the browser reads it (float32 values) and stores their JSON at full precision. CI recomputes every stored result in Pyodide and compares, within one part in a million.
- **Alternatives:** rounded numbers, for files about 40% smaller.
- **Why:** precomputed and live results can't disagree. A gene near a cutoff falls on the same side in the table and in Pathways.
- **Effect:** the demo's data is 6,886,527 bytes gzipped, within the 8,000,000-byte budget. Pyodide matches every stored result; the slowest call takes 416 ms.

## D17. Give the Compare step's figures their numbers from Python

- **Decision:** `compare` also returns the numbers its figures need, over the compared samples:
  - each gene's mean, for the MA plot;
  - the tested p-values counted in 20 bins of 0.05, for the histogram;
  - for the heatmap, the 50 tested genes with the smallest p-values, each z-scored over the compared samples (standard deviation with n − 1). Genes higher in group B come first, then the rest, each part by p-value.

  Untested genes come back with the reason, in words.
- **Alternatives:**
  - Computing these numbers in the page.
  - A heatmap of the genes that pass the current cutoffs. It would change with every cutoff and couldn't be stored.
- **Why:** JavaScript never computes statistics. The 50 smallest p-values don't depend on the cutoffs, so one stored result serves every cutoff.
- **Effect:**
  - Tumor vs normal: 7,157 of 12,502 tested genes have p < 0.05 (the histogram's first bin). 2 of the heatmap's 50 genes are higher in tumors.
  - No gene in the three stored comparisons is untested.

## D18. Show one gene's values per group, computed when asked

- **Decision:** the gene panel asks Python for one gene's values in each group of the current comparison, with D9's quartiles. When paired, the values line up patient by patient.
- **Alternatives:** storing these values for all 12,502 genes in each comparison, which would add megabytes to every visit.
- **Why:** the panel's numbers (fold change, p-value, FDR) come from the stored comparison and show at once. Only its plot needs the values, and Python returns them in well under a second.
- **Effect:** without Python, the panel still shows the stored numbers and says why the plot is missing.

## D19. Leaving samples out: later steps recalculate; the quality check stays on all samples

- **Decision:** a left-out sample is dropped from the sample map, the comparison, the pathways, the gene panel and the report, which Python recalculates in the browser. The quality check keeps every sample and draws left-out ones hollow.
- **Alternatives:** recalculating the quality check too. Its outlier cutoff would then move with each sample left out, and could flag new samples.
- **Why:** the quality check is what a reader uses to decide what to leave out, so it shouldn't shift under that choice. Its flags are advice: no sample is left out unless the reader chooses it.
- **Effect:** leaving out GSM254642 (median correlation 0.885, below the 0.902 cutoff): tumor vs normal changes 549 genes instead of 559 (1,474 instead of 1,490 at 1.5-fold), and 24 of 50 gene sets stay at FDR < 0.05.

## D20. Offer limma's moderated t-test as a second test; Welch's stays the default

- **Date:** 2026-12-15 (Milestone 6)
- **Decision:**
  - The reader can test each gene with limma's moderated t-test instead of Welch's. It is re-implemented in Python from limma 4.1.4's source, with eBayes's default arguments (no trend, not robust).
  - Unpaired, each gene's variance is the pooled variance of both groups; paired, the variance of the within-patient differences (limma's `~patient + group` model gives the same t and p).
  - The variances are shrunk toward a prior estimated from all tested genes; t is tested on its own df plus the prior's df.
  - Genes that don't vary are tested, since the prior gives them a variance. The rule of 3 values per group still applies.
  - With missing values the df differ between genes. limma has used another estimator there since 2024 (`fitFDistUnequalDF1`); this keeps the moment estimator limma used before. GSE10072 has no missing values.
  - Moderated results aren't stored; Python calculates them in the browser.
- **Alternatives:** running limma itself in the browser (webR), which adds R as a second runtime; storing moderated results, for which the 8 MB budget has no room.
- **Why:** with small groups, a gene's own variance is a noisy estimate. Borrowing strength from all genes is the standard fix for microarrays. Welch stays the default because tumors vary more than normal tissue (D10), and the moderated t assumes equal variances.
- **Effect:**
  - Tumor vs normal: the same 559 changed genes (prior df 3.65), though fewer pass FDR < 0.05 alone (6,571 vs 6,648 with Welch). Paired: the same 535 (prior df 3.61).
  - Current vs never smokers, tumors only: 38 changed (25 up, 13 down) instead of 29 (prior df 3.11).
- **Check against limma:** limma 4.1.4 (run in webR, R 4.6.0) on tumor vs normal, unpaired and paired: r = 1.000000 for t and log2FC, the same top 100 genes, every t within 5 × 10⁻¹⁰, and the same prior to 15 digits. `scripts/limma_reference.R` made the reference; `tests/test_limma_reference.py` checks it.

## D21. Open any GEO series with its own sample fields

- **Date:** 2026-12-15 (Milestone 7)
- **Decision:**
  - Any GEO series can be opened by accession. The browser downloads its series matrix and platform annotation from NCBI and prepares it with the pipeline's own Python code (M1's parsing, log2 check and probe-to-gene mapping), in Pyodide with pandas.
  - The samples keep the fields GEO lists, as written: the source name, then each characteristic in file order. "" is missing; "n/a" stays a value. A field whose values are all numbers is numeric. The reader picks the groups to compare from these fields.
  - The patient field is the one with at least 3 values each shared by exactly 2 samples, and none shared by more. It allows the paired test.
  - The default comparison is the first text field with exactly two values of at least 3 samples each; failing that, the two largest values of the first field with two such values. The reference group (A) is the value naming normal, control, healthy, adjacent or non-tumor, when exactly one does; otherwise the alphabetically first.
  - Supported: one platform, human, one-colour arrays with values in the series matrix and an NCBI annotation file, up to 100 MB compressed. Anything else gets a message saying why.
- **Alternatives:** a hand-written mapping per series, like the demo's (D6), which doesn't scale; guessing tumor and normal from keywords, which would relabel samples silently.
- **Why:** D6 says nothing is relabeled. Showing GEO's own fields keeps every value checkable against the GEO page, and the reader, who knows the study, picks the groups.
- **Effect:**
  - GSE32863 (Illumina GPL6884): 116 samples, 48,803 probes → 19,405 genes; patients linked by "subject" (57 with samples in both default groups); default Adjacent non-tumor lung (58) vs Lung adenocarcinoma (58).
  - GSE19804 (Affymetrix GPL570): 120 samples, 54,675 probes → 20,848 genes; no patient field; default frozen tissue of adjacent normal (60) vs frozen tissue of primary tumor (60).
  - GSE10072 opened this way gives the demo's expression matrix exactly, and its default comparison (Normal Lung Tissue vs Adenocarcinoma of the Lung) matches the demo's tumor vs normal result.
  - Memory: 136 MB with pandas loaded, 643 MB after preparing GSE32863 (29.8 MB compressed). From real NCBI, the Data step appears about 50 s after Open, Python's loading included.

## D22. Match the rows of the user's own table to genes

- **Date:** 2026-12-18 (Milestone 8)
- **Decision:**
  - The user's expression table and sample sheet are read by the page and prepared in the browser's Python, like a GEO series (D21). They are never sent anywhere; a browser test checks that no request carries a body and every request goes to the site, the Python CDN or NCBI's gene list.
  - The rows are gene symbols, Entrez Gene IDs or a GEO platform's probe IDs; the user says which. Symbols and IDs are matched with NCBI's Homo_sapiens.gene_info, downloaded when the files open (5.2 MB, updated daily; its date is recorded). Entries of type biological-region are left out. Probe IDs use the platform's annotation, as in D21.
  - Symbols match NCBI's official symbol, ignoring case. Synonyms aren't used: one synonym can name several genes. A symbol naming several genes is set aside, like a probe matching several genes. Several rows for one gene: the one with the highest mean is kept (D5).
  - If fewer than half the matched symbols are written as NCBI writes them (Actb for ACTB), the table is refused as mouse or rat data, which case-insensitive matching would otherwise map to human genes.
  - Refused with a message: read counts (all whole numbers ≥ 0, largest at least 1,000), a table and sheet whose samples don't match, fewer than half the rows matching a gene, and files over 100 MB.
  - The files are kept only in the page's memory, never in browser storage, so a reload or shared link says to open them again.
- **Alternatives:** shipping a symbol-to-gene map with the site (about 0.5 MB gzipped, near the data budget, and it goes stale); matching synonyms too (ambiguous); uploading to a server (ruled out by the privacy promise and the static site).
- **Why:** NCBI's own list is current and citable, and the methods text records which version was used.
- **Effect:** with the real gene_info, a table of 20 common symbols matched 19 (the made-up one didn't), in 0.2 s in CPython; in the browser the Data step appeared 22 s after Open, Python's loading included.

