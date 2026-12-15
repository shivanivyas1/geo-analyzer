# M6: the moderated t-test

Milestone 6 adds limma's moderated t-test as a second way to test each gene in Compare.
Welch's t-test stays the default. M6 is done when the PRD's section 7 check holds: on
GSE10072, r ≥ 0.999 with limma for t and log2FC, and the same top 100 genes.

## Decided by the user

- Welch stays the default; the moderated t is chosen from a menu.
- Everything else is my call ("make with your choice").

## Approaches

1. **Re-implement limma's empirical Bayes step in Python (chosen).** It follows limma
   4.1.4's source: the two-group fit, `squeezeVar`, `fitFDist` and `trigammaInverse`. It runs
   in the browser like the other tests and takes about as long as Welch.
2. Run R and limma in the browser with webR. Exact by definition, but it adds a second
   language runtime and a large download, and breaks the rule that Python does every
   calculation.
3. Store moderated results made with R at build time. Only the stored comparisons would get
   them, and the size budget has no room: each stored comparison is about 0.8 MB gzipped, and
   the bundle is at 7.4 of 8 MB.

## Statistics (decision D20)

- Unpaired: what limma's `lmFit` and `eBayes` give for B − A with default arguments (no
  trend, not robust). Each gene's variance is the pooled variance of both groups, on
  n_A + n_B − 2 degrees of freedom (df). The prior df d0 and prior variance s0² come from
  limma's moment estimator over all tested genes. The posterior variance is
  (df·s² + d0·s0²) / (df + d0); t = log2FC / √(posterior · (1/n_A + 1/n_B)); p comes from t
  on df + d0 degrees of freedom, capped at the pooled df, as in limma.
- Paired: the same on the within-patient differences. This equals limma's design
  `~patient + group` on the complete pairs.
- log2FC, the Benjamini–Hochberg FDR and the cutoffs don't change.
- Not tested: fewer than 3 values in a group (paired: fewer than 3 complete pairs). Genes
  that don't vary are tested, since the prior gives them a variance.
- Missing values make the df differ between genes. Since 2024, limma then switches to a
  maximum-likelihood estimator (`fitFDistUnequalDF1`); this keeps the moment estimator, as
  limma did before. GSE10072 has no missing values, so the demo is unaffected.

## App

- The link carries `method=moderated`; without it, Welch. Like left-out samples, the method
  applies to whichever comparison is shown.
- Compare's sentence gets "Test each gene with [Welch's t-test | limma's moderated
  t-test]." When paired, the first choice reads "the paired t-test".
- Moderated results are never stored: Python calculates them in the browser. Pathways, the
  gene panel's numbers, the Report's methods text and the file names follow the method. The
  gene panel's plot doesn't depend on it.
- Compare says how many degrees of freedom the prior adds.
- When Python can't load, the stored-comparison buttons also switch back to Welch.

## Validation

- `scripts/limma_reference.R` runs limma on the bundle's matrix for tumor vs normal,
  unpaired and paired, and writes `tests/reference/limma_gse10072.csv.gz`.
- `tests/test_limma_reference.py` checks r ≥ 0.999 for t and log2FC and the same top 100
  genes. It needs the bundle, so CI's web job runs it after building the bundle.
- Unit tests: `trigammaInverse` against SciPy's trigamma; recovering a known prior from
  simulated variances; the paired form against a least-squares fit of `~patient + group`;
  d0 = 0 gives the ordinary pooled t.
- limma 4.1.4 was run once, in webR (R 4.6.0), on 2026-12-15. The Python results match it:
  r = 1.000000 for t and log2FC, the same top 100 genes, every t within 5 × 10⁻¹⁰.

## Not in scope

- limma's trend and robust options, covariates, more than two groups.
