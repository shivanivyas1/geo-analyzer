# Product Requirements Document (PRD)

## Project Name

**GEO Gene Expression Analysis Dashboard**

### Working Name

**GEO Analyzer**

### Project Type

Beginner-friendly real-world bioinformatics / computational biology project

### Primary Goal

Build a Python-based web application that allows a beginner to take a **real gene-expression dataset from NCBI GEO**, perform common bioinformatics analysis steps, visualize the results, and generate a basic scientific report.

The project should demonstrate skills relevant to entry-level:

- Bioinformatics Analyst
- Genomics Analyst
- Research Assistant
- Computational Biology Intern
- Biotechnology Data Analyst

The application should not merely demonstrate Python programming. It should demonstrate the complete workflow of working with **real biological data**.

---

# 1. Problem Statement

Beginners learning bioinformatics often build projects using artificially created DNA sequences.

These projects are useful for learning programming but do not demonstrate how an analyst works with actual biological datasets.

Real-world bioinformatics analysts commonly need to:

1. Obtain biological datasets.
2. Understand sample metadata.
3. Inspect data quality.
4. Clean and validate datasets.
5. Explore biological measurements.
6. Compare biological groups.
7. Perform statistical analysis.
8. Identify biologically interesting genes.
9. Create scientific visualizations.
10. Export results for researchers.

The purpose of this project is to reproduce a simplified version of that workflow using an actual gene-expression dataset.

---

# 2. Product Vision

Create a beginner-friendly application where a user can upload or select a gene-expression dataset and move through the following workflow:

```text
Dataset
   ↓
Metadata
   ↓
Quality Control
   ↓
Exploratory Analysis
   ↓
PCA / Sample Relationships
   ↓
Gene Exploration
   ↓
Group Comparison
   ↓
Differential Expression
   ↓
Visualization
   ↓
Biological Interpretation
   ↓
Report
```

The application should make the analysis understandable to someone with a biotechnology background who is learning bioinformatics.

---

# 3. Target Users

## Primary User

Biotechnology / life-science student learning bioinformatics.

Example:

> BSc Biotechnology student learning Python and preparing for a Bioinformatics Analyst internship.

## Secondary Users

- MSc Biotechnology students
- MSc Bioinformatics students
- Biology researchers with limited programming experience
- Beginners working with transcriptomics
- Students building a bioinformatics portfolio

---

# 4. Dataset

## Initial Dataset

Use a real publicly available gene-expression dataset from:

**NCBI Gene Expression Omnibus (GEO)**

Initial project dataset:

**GSE10072**

The application should treat the dataset as a real research dataset rather than generating artificial values.

The implementation should keep the data-loading layer modular so that another GEO dataset can be added later.

---

# 5. Core Product Requirements

The application must allow the user to:

### Dataset

- Load the example GEO dataset.
- Display dataset information.
- Display number of genes.
- Display number of samples.
- Display metadata.
- Display expression matrix.
- Identify missing values.
- Validate dataset structure.

### Quality Control

Calculate/display:

- Missing values
- Minimum expression
- Maximum expression
- Mean expression
- Median expression
- Expression distribution
- Sample-level statistics

### Exploratory Analysis

Allow users to:

- Select genes.
- Search genes.
- View expression values.
- Compare samples.
- Compare experimental groups.

### PCA

Perform Principal Component Analysis.

Display:

- PC1 vs PC2
- Percentage variance explained
- Sample labels
- Group labels

### Differential Expression

Compare two biological groups.

Calculate:

- Mean expression per group
- Log2 fold change
- p-value
- Adjusted p-value
- Significance classification

Use an appropriate statistical test for the initial implementation.

For example:

```text
Two groups
↓
t-test
↓
p-values
↓
Benjamini-Hochberg correction
↓
Adjusted p-values
```

The application must clearly state that this is a simplified educational differential-expression workflow and is not a replacement for specialized RNA-seq analysis pipelines.

### Visualization

Generate:

- Box plots
- Histograms
- PCA plots
- Heatmaps
- Volcano plots
- Gene-expression comparison plots

### Results

Allow users to:

- Download differential-expression results as CSV.
- Download selected gene results.
- Save plots.
- Generate an HTML analysis report.

---

# 6. Application Pages

The Streamlit application should contain the following pages

---

## Page 1 — Dashboard

Purpose:

Provide an overview of the dataset and analysis.

Display:

```text
Dataset Name
GSE10072

Number of Genes
XXXX

Number of Samples
XX

Experimental Groups
Group A
Group B
```

Also show:

- Dataset description
- Organism
- Data source
- Analysis status

Example dashboard cards:

```text
Genes       Samples       Groups       Significant Genes
-----       -------       ------       -----------------
20,000      58            2            1,245
```

The numbers should be dynamically calculated from the dataset rather than hard-coded.

---

# 7. Dataset Page

Purpose:

Allow users to understand the data before analysis.

Display:

### Dataset Metadata

- GEO accession
- Organism
- Platform
- Number of samples
- Number of genes
- Experimental conditions

### Expression Matrix

Display a dataframe such as:

| Gene  | Sample_1 | Sample_2 | Sample_3 |
| ----- | -------: | -------: | -------: |
| GeneA |      5.2 |      5.7 |      4.9 |
| GeneB |      8.3 |      7.9 |      8.7 |

### Metadata Table

Example:

| Sample   | Group     |
| -------- | --------- |
| Sample_1 | Control   |
| Sample_2 | Control   |
| Sample_3 | Treatment |

---

# 8. Data Validation

Before analysis, validate:

### Expression Matrix

Check:

- Matrix exists.
- Gene identifiers exist.
- Sample identifiers exist.
- Numeric expression values exist.
- No duplicate sample names.
- No duplicate gene IDs where uniqueness is required.
- Missing values are reported.

### Metadata

Check:

- Every expression sample has metadata.
- Group column exists.
- Group labels are not empty.

If validation fails, display a clear error.

Example:

```text
❌ Metadata contains samples that do not exist
in the expression matrix.
```

Do not allow downstream analysis until required validation passes.

---

# 9. Quality Control Page

Purpose:

Determine whether the dataset is suitable for downstream exploration.

Display:

## Missing Values

```text
Total missing values: 0
```

or:

```text
Missing values detected: 235
```

## Expression Distribution

Generate histogram / density visualization.

## Sample Statistics

For every sample calculate:

- Mean
- Median
- Standard deviation
- Minimum
- Maximum
- Number of missing values

Display these in a table.

---

# 10. Sample Explorer

Purpose:

Understand relationships between samples.

Display:

### PCA

Perform PCA using the expression matrix.

Recommended preprocessing:

```text
Expression Matrix
        ↓
Remove unusable values
        ↓
Optional gene filtering
        ↓
Scale/standardize appropriately
        ↓
PCA
```

Display:

```text
PC1 vs PC2
```

Each point represents a biological sample.

Color points by experimental group.

Hovering over a point should display:

- Sample ID
- Group
- PC1
- PC2

Also display:

```text
PC1 explains: XX%
PC2 explains: XX%
```

---

# 11. Gene Explorer

Purpose:

Allow users to investigate individual genes.

Features:

### Gene Search

User enters:

```text
Gene name / gene ID
```

Application returns:

- Gene identifier
- Expression values
- Mean expression
- Group-specific expression
- Fold change
- p-value if available

### Gene Plot

Generate a plot comparing the gene between groups.

Example:

```text
Expression
   |
10 |       ● ●
 8 |  ● ●  ● ●
 6 | ● ●
   +----------------
       Control Treatment
```

---

# 12. Group Comparison

Allow users to select:

```text
Group A: Control
Group B: Disease
```

Then calculate for every gene:

### Group A Mean

```text
mean_A
```

### Group B Mean

```text
mean_B
```

### Fold Change

Use:

```text
log2FC = log2(mean_B / mean_A)
```

Where appropriate for the transformed expression scale.

The implementation must avoid division-by-zero problems.

---

# 13. Differential Expression Analysis

For the beginner version, implement a transparent statistical workflow.

For each gene:

```text
Group A expression
        ↓
Group B expression
        ↓
Statistical test
        ↓
p-value
        ↓
Multiple testing correction
        ↓
Adjusted p-value
```

Calculate:

- Mean Group A
- Mean Group B
- Log2 fold change
- p-value
- Adjusted p-value

Use:

**Benjamini-Hochberg FDR correction**

---

# 14. Significance Criteria

Allow configurable thresholds.

Default:

```text
Adjusted p-value < 0.05
Absolute log2 fold change >= 1
```

Classify genes:

```text
Upregulated
Downregulated
Not Significant
```

Do not hard-code these thresholds throughout the application.

Store them in configuration.

Example:

```python
DEFAULT_PADJ_THRESHOLD = 0.05
DEFAULT_LOG2FC_THRESHOLD = 1.0
```

---

# 15. Differential Expression Table

Display:

| Gene  | Mean A | Mean B | Log2FC | P-value | Adjusted P-value | Status      |
| ----- | -----: | -----: | -----: | ------: | ---------------: | ----------- |
| GeneA |    4.2 |    8.3 |   0.98 |   0.002 |             0.01 | Significant |
| GeneB |    8.2 |    3.1 |  -1.40 |   0.001 |            0.008 | Significant |

Features:

- Sort by adjusted p-value.
- Sort by absolute log2FC.
- Search genes.
- Filter significant genes.
- Download CSV.

---

# 16. Volcano Plot

Create a volcano plot.

X-axis:

```text
log2 Fold Change
```

Y-axis:

```text
-log10(Adjusted P-value)
```

Add configurable thresholds:

```text
log2FC = +1
log2FC = -1
Adjusted P-value = 0.05
```

Label the most significant genes.

The plot should allow users to hover over genes.

---

# 17. Heatmap

Create a heatmap for selected genes.

Default:

```text
Top 20 or Top 50 significant genes
```

Rows:

```text
Genes
```

Columns:

```text
Samples
```

Values:

```text
Expression
```

Add sample-group annotations.

Allow user to change:

```text
Top N genes
```

For example:

```text
Top 10
Top 20
Top 50
Top 100
```

---

# 18. Biological Interpretation

The initial version should avoid pretending that statistical significance automatically proves biological importance.

Provide simple interpretation.

Example:

```text
Gene X shows higher expression in Group B than Group A.

log2FC: 2.1
Adjusted p-value: 0.003

This indicates a statistically significant difference
in expression between the two groups in this dataset.
```

Clearly distinguish:

```text
Statistical result
```

from:

```text
Biological interpretation
```

Future versions may integrate pathway databases such as:

- KEGG
- Reactome
- Gene Ontology

---

# 19. Report Generation

Create a downloadable HTML report.

Report sections:

## 1. Dataset

- GEO accession
- Dataset description
- Number of genes
- Number of samples

## 2. Quality Control

- Missing values
- Expression statistics
- QC plots

## 3. Exploratory Analysis

- PCA
- Sample relationships

## 4. Differential Expression

- Number of significant genes
- Top upregulated genes
- Top downregulated genes

## 5. Visualizations

- Volcano plot
- Heatmap
- Gene plots

## 6. Parameters

Include:

```text
p-value threshold
FDR threshold
log2FC threshold
Statistical test
Dataset
Date/time of analysis
```

This is important for reproducibility.

---

# 20. File Upload

The application should eventually support:

```text
CSV
TSV
```

Input requirements:

### Expression matrix

```text
Gene_ID Sample_1 Sample_2 Sample_3
GeneA   5.2      6.1      4.8
GeneB   7.1      8.2      7.5
```

### Metadata

```text
Sample_ID Group
Sample_1  Control
Sample_2  Control
Sample_3  Treatment
```

Provide clear instructions explaining the expected format.

---

# 21. Technology Stack

## Programming Language

**Python 3.11+**

## Web Framework

**Streamlit**

## Data Analysis

**Pandas**

**NumPy**

## Statistics

**SciPy**

**Statsmodels**

## Visualization

**Plotly**

**Matplotlib**

**Seaborn**

## Bioinformatics

**Biopython**

## Testing

**pytest**

## Version Control

**Git**

**GitHub**

---

# 22. Project Structure

Use a modular structure.

```text
geo-analyzer/
│
├── app.py
│
├── requirements.txt
├── README.md
├── LICENSE
│
├── data/
│   ├── raw/
│   ├── processed/
│   └── example/
│
├── src/
│   ├── __init__.py
│   │
│   ├── data_loader.py
│   ├── validation.py
│   ├── preprocessing.py
│   ├── qc.py
│   ├── pca.py
│   ├── statistics.py
│   ├── differential_expression.py
│   ├── visualization.py
│   ├── reporting.py
│   └── config.py
│
├── pages/
│   ├── 01_Dashboard.py
│   ├── 02_Dataset.py
│   ├── 03_Quality_Control.py
│   ├── 04_Sample_Explorer.py
│   ├── 05_Gene_Explorer.py
│   ├── 06_Differential_Expression.py
│   └── 07_Report.py
│
├── tests/
│   ├── test_data_loader.py
│   ├── test_validation.py
│   ├── test_statistics.py
│   ├── test_differential_expression.py
│   └── test_pca.py
│
└── notebooks/
    └── exploratory_analysis.ipynb
```

---

# 23. Python Modules

## data_loader.py

Responsibilities:

- Load CSV.
- Load TSV.
- Load example dataset.
- Return expression matrix.
- Return metadata.

---

## validation.py

Responsibilities:

```python
validate_expression_matrix()
validate_metadata()
validate_sample_matching()
validate_gene_ids()
```

---

## preprocessing.py

Responsibilities:

- Missing-value handling.
- Gene filtering.
- Data transformation where appropriate.
- Prepare matrix for analysis.

---

## qc.py

Responsibilities:

```python
calculate_sample_statistics()
calculate_missing_values()
create_expression_distribution()
```

---

## pca.py

Responsibilities:

```python
run_pca()
calculate_variance_explained()
prepare_pca_dataframe()
```

---

## statistics.py

Responsibilities:

```python
calculate_group_statistics()
perform_statistical_test()
adjust_pvalues()
```

---

## differential_expression.py

Responsibilities:

```python
run_differential_expression()
classify_genes()
filter_significant_genes()
```

---

## visualization.py

Responsibilities:

```python
plot_pca()
plot_gene_expression()
plot_volcano()
plot_heatmap()
plot_distribution()
```

---

## reporting.py

Responsibilities:

- Build HTML report.
- Add tables.
- Add plots.
- Add analysis parameters.
- Add dataset information.

---

# 24. User Workflow

The expected user workflow is:

```text
START
 │
 ▼
Open application
 │
 ▼
Select example dataset
 │
 ▼
Dataset validation
 │
 ▼
View metadata
 │
 ▼
Run QC
 │
 ▼
Explore samples
 │
 ▼
Run PCA
 │
 ▼
Select groups
 │
 ▼
Run differential expression
 │
 ▼
Explore significant genes
 │
 ▼
Generate volcano plot
 │
 ▼
Generate heatmap
 │
 ▼
Explore individual genes
 │
 ▼
Generate report
 │
 ▼
Download results
 │
 ▼
END
```

---

# 25. Error Handling

The application must handle common errors gracefully.

Examples:

### Missing file

```text
Unable to load the selected file.
Please verify the file format.
```

### Missing metadata

```text
Metadata file is required for group comparison.
```

### Missing group column

```text
No group column was detected.
Please select the column containing experimental groups.
```

### Too few groups

```text
Differential expression requires at least two groups.
```

### Non-numeric expression

```text
Expression matrix contains non-numeric values.
Please check the input file.
```

### Missing samples

```text
Some metadata samples do not exist in the expression matrix.
```

---

# 26. Testing Requirements

Every important analytical function should have unit tests.

Test:

### Data loading

```text
Can CSV be loaded?
Can TSV be loaded?
```

### Validation

```text
Does invalid metadata fail?
Does missing sample information fail?
```

### Statistics

```text
Are group means calculated correctly?
```

### Fold change

```text
Is log2FC calculated correctly?
```

### Multiple testing

```text
Are adjusted p-values valid?
```

### PCA

```text
Does PCA return expected dimensions?
```

### Differential expression

```text
Does the output contain required columns?
```

---

# 27. Reproducibility

The application must make analysis reproducible.

Record:

```text
Dataset
Dataset version/source
Analysis parameters
Statistical test
Thresholds
Software version
Timestamp
```

The same input and parameters should produce the same results.

---

# 28. Performance

The application should use Streamlit caching for expensive operations.

Examples:

```python
@st.cache_data
```

Use caching for:

- Loading datasets
- PCA
- Differential-expression calculations
- Expensive preprocessing

Do not cache user-specific mutable state incorrectly.

---

# 29. UI Requirements

The interface should be simple enough for a beginner.

Use:

### Sidebar

```text
Dataset
Analysis settings
Group selection
Thresholds
```

### Main area

Use:

- Metric cards
- Dataframes
- Expanders
- Tabs
- Charts
- Download buttons

Avoid unnecessarily complicated UI.

---

# 30. Configuration

Create a centralized configuration module.

Example:

```python
DEFAULT_PADJ_THRESHOLD = 0.05
DEFAULT_LOG2FC_THRESHOLD = 1.0
DEFAULT_TOP_GENES = 20
```

Do not duplicate these values throughout the codebase.

---

# 31. Security / Safety

The application is an educational analysis tool.

It must not claim:

```text
This gene causes the disease.
```

based only on differential expression.

Instead:

```text
This gene shows differential expression between the
selected groups in this dataset.
```

Likewise, avoid presenting the output as a clinical diagnostic tool.

---

# 32. MVP Scope

The first working version should contain only:

### Required

- Example GEO dataset
- Dataset loader
- Metadata viewer
- Expression matrix viewer
- Data validation
- Basic QC
- PCA
- Gene search
- Group selection
- Differential expression
- Benjamini-Hochberg correction
- Volcano plot
- Heatmap
- CSV download
- Basic README
- Unit tests

### Not required for MVP

Do NOT initially implement:

- Machine learning
- Deep learning
- RNA-seq alignment
- FASTQ processing
- Variant calling
- Clinical prediction
- Automated pathway analysis
- Cloud deployment
- User accounts

These can be future features.

---

# 33. Version 2 Features

After MVP works, add:

### GEO Integration

Allow users to enter:

```text
GSE accession
```

and retrieve the dataset.

### Gene Annotation

Integrate:

- NCBI
- Ensembl
- MyGene.info

### Pathway Analysis

Add:

- Gene Ontology
- KEGG
- Reactome

### Advanced Statistics

Add:

- Welch's t-test
- Mann-Whitney U test
- Limma integration
- More robust RNA-seq methods where appropriate

### Additional Visualization

Add:

- Sample correlation heatmap
- Hierarchical clustering
- MA plot
- Boxplots
- Violin plots

---

# 34. Version 3 Features

Potential advanced features:

```text
GEO dataset search
        ↓
Automatic metadata extraction
        ↓
Automatic group detection
        ↓
Analysis pipeline
        ↓
Pathway enrichment
        ↓
Interactive report
```

Potential deployment:

```text
Streamlit Cloud
```

or another suitable hosting platform.

---

# 35. Portfolio Requirements

The GitHub repository should contain:

```text
README.md
requirements.txt
source code
tests
example data
screenshots
analysis example
```

README should explain:

1. What the project does.
2. Why it was created.
3. Dataset used.
4. Technologies used.
5. Installation.
6. How to run.
7. Example workflow.
8. Example results.
9. Limitations.
10. Future improvements.

---

# 36. GitHub README Example

Project description:

> GEO Analyzer is a beginner-friendly bioinformatics web application for exploring and analyzing real gene-expression datasets from the NCBI Gene Expression Omnibus (GEO). It provides dataset validation, quality control, PCA, gene exploration, differential-expression analysis, volcano plots, heatmaps, and downloadable results.

---

# 37. Learning Objectives

By completing this project, the developer should learn:

## Python

- Variables
- Functions
- Loops
- Lists
- Dictionaries
- File handling
- Exceptions
- Modules
- Classes where useful
- Virtual environments

## Pandas

- DataFrames
- Filtering
- Grouping
- Merging
- Missing values
- Sorting
- Reading CSV/TSV

## NumPy

- Arrays
- Vectorized operations
- Mathematical calculations

## Statistics

- Mean
- Variance
- Standard deviation
- Hypothesis testing
- p-values
- Multiple testing correction
- Fold change

## Bioinformatics

- Gene-expression matrices
- Metadata
- GEO
- Transcriptomics
- Differential expression
- Gene identifiers
- Biological interpretation

## Data Visualization

- PCA
- Heatmaps
- Volcano plots
- Boxplots
- Histograms

## Software Development

- Git
- GitHub
- Testing
- Modular code
- Documentation
- Error handling

---

# 38. Acceptance Criteria

The project is considered MVP-complete when:

### Dataset

- [ ] Example GEO dataset loads successfully.
- [ ] Expression matrix is displayed.
- [ ] Metadata is displayed.
- [ ] Dataset statistics are calculated dynamically.

### Validation

- [ ] Invalid datasets produce useful errors.
- [ ] Samples are correctly matched with metadata.

### QC

- [ ] Missing values are calculated.
- [ ] Sample statistics are displayed.
- [ ] Expression distribution can be visualized.

### PCA

- [ ] PCA executes successfully.
- [ ] PC1 and PC2 are displayed.
- [ ] Percentage variance is displayed.
- [ ] Samples are labeled by group.

### Gene Explorer

- [ ] User can search for a gene.
- [ ] Expression values are displayed.
- [ ] Group comparison is displayed.

### Differential Expression

- [ ] Two groups can be selected.
- [ ] Statistical test runs.
- [ ] Log2FC is calculated.
- [ ] P-values are calculated.
- [ ] Adjusted p-values are calculated.
- [ ] Significant genes can be filtered.

### Visualization

- [ ] Volcano plot works.
- [ ] Heatmap works.
- [ ] Gene-expression plot works.

### Export

- [ ] Results can be downloaded as CSV.
- [ ] Report can be generated.

### Code Quality

- [ ] Project is modular.
- [ ] Unit tests exist.
- [ ] README exists.
- [ ] Requirements are documented.
- [ ] No unnecessary hard-coded analysis results exist.

---

# 39. Definition of Done

The project is complete when a user can clone the repository and run:

```bash
pip install -r requirements.txt
```

followed by:

```bash
streamlit run app.py
```

and successfully perform:

```text
Load dataset
     ↓
Validate dataset
     ↓
View metadata
     ↓
Run QC
     ↓
Run PCA
     ↓
Select groups
     ↓
Run differential expression
     ↓
View significant genes
     ↓
Generate volcano plot
     ↓
Generate heatmap
     ↓
Search individual genes
     ↓
Download results
     ↓
Generate report
```

without manually modifying the source code.

---

# 40. Development Order

Codex should implement the project in this order.

## Phase 1 — Project Setup

1. Create repository structure.
2. Create virtual environment instructions.
3. Create requirements.txt.
4. Create app.py.
5. Create configuration module.

## Phase 2 — Data

6. Add example GEO dataset.
7. Implement dataset loader.
8. Implement metadata loader.
9. Implement validation.

## Phase 3 — Analysis

10. Implement preprocessing.
11. Implement QC.
12. Implement PCA.
13. Implement gene explorer.
14. Implement group comparison.
15. Implement differential expression.
16. Implement multiple-testing correction.

## Phase 4 — Visualization

17. Implement expression plots.
18. Implement PCA plot.
19. Implement volcano plot.
20. Implement heatmap.

## Phase 5 — UI

21. Build dashboard.
22. Build dataset page.
23. Build QC page.
24. Build sample explorer.
25. Build gene explorer.
26. Build differential-expression page.
27. Build report page.

## Phase 6 — Export

28. CSV export.
29. Plot export.
30. HTML report.

## Phase 7 — Testing

31. Add unit tests.
32. Test invalid inputs.
33. Test statistical calculations.
34. Test dataset validation.

## Phase 8 — Documentation

35. Write README.
36. Add screenshots.
37. Document dataset.
38. Document limitations.
39. Document future improvements.

---

# 41. Important Development Principle

Do **not** build the entire application at once.

Build incrementally.

Recommended sequence:

```text
Dataset loader
      ↓
Validation
      ↓
Simple analysis
      ↓
PCA
      ↓
Differential expression
      ↓
Visualizations
      ↓
Streamlit UI
      ↓
Reports
      ↓
Testing
```

Every phase should be runnable before moving to the next phase.

---

# 42. Codex Instructions

When implementing this PRD:

1. Use clean, modular Python.
2. Prefer simple implementations suitable for a beginner to understand.
3. Avoid unnecessary abstractions.
4. Keep biological calculations separate from UI code.
5. Keep visualization functions separate from analysis functions.
6. Write unit tests for analytical functions.
7. Do not hard-code calculated results.
8. Do not fabricate biological findings.
9. Clearly distinguish educational simplifications from production bioinformatics pipelines.
10. Add useful error messages.
11. Use type hints where practical.
12. Add docstrings to important functions.
13. Keep functions reasonably small.
14. Do not silently discard invalid data.
15. Document assumptions.
16. Make the application reproducible.
17. Do not add features outside the MVP unless necessary.
18. After each major implementation phase, run the test suite.
19. Fix errors before proceeding.
20. Keep the project understandable to a biotechnology student who is learning Python and bioinformatics.

---

# 43. Final Product

The final application should demonstrate the following story:

> "I took a real biological dataset, validated it, performed quality control, explored sample relationships, compared biological groups, identified differentially expressed genes, visualized the results, and generated a reproducible report using Python."

This is the main portfolio value of the project.

It demonstrates not just:

```text
"I know Python."
```

but:

```text
"I can use Python to solve a real bioinformatics analysis problem."
```

---

# End of PRD
