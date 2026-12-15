#!/usr/bin/env Rscript
# limma's results for GSE10072, tumor vs normal, unpaired and paired: the reference that
# tests/test_limma_reference.py checks the Python moderated t-test against (decision D20).
#
# Run from the repository root after scripts/build_web_assets.sh, with R, limma and jsonlite:
#   Rscript scripts/limma_reference.R
# It writes tests/reference/limma_gse10072.csv.gz (each gene's logFC and t) and
# tests/reference/limma_gse10072.json (each comparison's prior, and the versions used).

suppressPackageStartupMessages({
  library(limma)
  library(jsonlite)
})

bundle <- "web/public/data/GSE10072"
manifest <- fromJSON(file.path(bundle, "manifest.json"))
samples <- fromJSON(file.path(bundle, "samples.json"))
genes <- fromJSON(file.path(bundle, "genes.json"))

# expression.f32 holds float32 values, little-endian, genes x samples in row order.
size <- manifest$n_genes * manifest$n_samples
values <- readBin(file.path(bundle, "expression.f32"), "numeric", n = size, size = 4,
                  endian = "little")
expression <- matrix(values, nrow = manifest$n_genes, byrow = TRUE)
stopifnot(length(values) == size, !anyNA(expression))

tissue <- factor(samples$tissue, levels = c("normal", "tumor"))

# Unpaired: ~tissue on every sample. The tissuetumor coefficient is tumor minus normal.
unpaired <- eBayes(lmFit(expression, model.matrix(~tissue)))

# Paired: ~patient + tissue on the patients with a sample of each tissue.
pairs <- intersect(samples$patient_id[tissue == "normal"], samples$patient_id[tissue == "tumor"])
keep <- samples$patient_id %in% pairs
design <- data.frame(patient = factor(samples$patient_id[keep]), tissue = tissue[keep])
paired <- eBayes(lmFit(expression[, keep], model.matrix(~patient + tissue, design)))

for (fit in list(unpaired, paired)) {
  # With no missing values every gene has the same df, so ranking by p is ranking by |t|.
  stopifnot(length(unique(fit$df.total)) == 1)
}

column <- function(fit, what) signif(fit[[what]][, "tissuetumor"], 10)
reference <- data.frame(
  gene_id = genes$gene_id,
  logFC = column(unpaired, "coefficients"),
  t = column(unpaired, "t"),
  logFC_paired = column(paired, "coefficients"),
  t_paired = column(paired, "t")
)
dir.create("tests/reference", showWarnings = FALSE)
out <- gzfile("tests/reference/limma_gse10072.csv.gz", "w")
write.csv(reference, out, row.names = FALSE)
close(out)

prior <- function(fit) {
  list(df_prior = fit$df.prior, s2_prior = fit$s2.prior, df_total = fit$df.total[1])
}
write_json(
  list(
    r = R.version.string,
    limma = as.character(packageVersion("limma")),
    complete_pairs = length(pairs),
    `tumor-vs-normal` = prior(unpaired),
    `tumor-vs-normal-paired` = prior(paired)
  ),
  "tests/reference/limma_gse10072.json",
  auto_unbox = TRUE, digits = NA, pretty = TRUE
)
cat("Wrote tests/reference/limma_gse10072.csv.gz and tests/reference/limma_gse10072.json\n")
