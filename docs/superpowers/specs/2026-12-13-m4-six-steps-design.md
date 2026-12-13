# M4: The six steps on the demo — design

2026-12-13. Builds on PRD v3 (§5 user experience, §6 architecture, §7 statistics, §13 M4).

## What and why

M4 turns the six empty steps into the real tool on GSE10072: every plot and table from PRD §5.3, gene search with a gene panel, a plain-language note under every plot, and a downloadable report. A reviewer who opens the demo should see finished results at once, in a look that reads like a figure in a paper.

**Done when** Playwright walks all six steps on the live site.

**Not in M4:**
- Leaving out samples, other groups, subsets or methods, and the self-check badge (M5).
- Moderated t (M6) and other datasets (M7).
- Dark mode (the owner chose light only).

**Failure even if it works:**
- Controls that say "coming soon".
- A spinner before the first results.
- Any number computed in JavaScript.
- Clutter.

## Visual style: "Figure", light only

The owner chose it from three mockups (Figure, Scanner, Bench) on 2026-12-13.

**Type**
- Source Serif 4 for step titles, step questions, figure legends, table captions and the report's text.
- Source Sans 3 for everything else, with tabular numbers.
- Gene symbols in italic, following the HGNC convention.
- Fonts are self-hosted woff2 files; there are no requests to font services.

**Color**
- The interface is black ink on white:
  - ink #1A1D21
  - secondary text #59616B
  - rules #E3E6EA
  - step list #F6F7F9
- Color is kept for data:
  - higher in tumors #C42B3C
  - lower #1F5BB5
  - not changed #CDD2D8

  These are validated for color-blind readers on white.
- Trait colors and heatmap ramps go through the same validator. They never reuse the up/down red and blue.

**Structure**
- Each plot's note is a figure legend: a bold title sentence, then a plain explanation.
- Tables use three horizontal rules and no vertical ones.
- Controls are small, with 4 px corners; inline choices are underlined in ink.
- The whole app, start page included, moves to this look.
- Reference: the Figure mockup, kept in `.superpowers/brainstorm/` (git-ignored).

## Approach

| Option | Verdict |
|---|---|
| Show precomputed results and do interactions in JavaScript on them; run Python live only where precomputing can't work | **Chosen** |
| Compute everything on demand in Pyodide | No: nothing shows for 7–8 s, which breaks the 2 s goal |
| Derive plot data (z-scores, histogram bins, averages) in JavaScript | No: breaks PRD §4, "JavaScript never computes statistics" |

One plan, built step by step and shipped once at the end, like M3.

## What each step reads

| Step | From the bundle | New Python output |
|---|---|---|
| Data | manifest, samples | M1's summary goes into the bundle: probe → gene counts, the scale check and validation warnings. The gene list gains each gene's name and the probe used. |
| Quality | `qc.json` (quartiles, correlation matrix, flags) | none |
| Sample map | `pca.json` | none |
| Compare | `compare.<id>.json` | Precomputed for the three stored comparisons: each gene's mean expression across the compared samples (MA plot), p-value histogram counts, and z-scores of the top 50 genes by p-value across the compared samples (heatmap) |
| Pathways | `pathways.<id>.json` at the default cutoffs | At other cutoffs: the worker's existing `pathways` call |
| Gene panel | the stored comparison's statistics | `gene(gene_id, comparison)` in the worker: the gene's values per group and their quartiles |
| Report | all of the above, plus software versions and citations | none |

Pathways and the report follow the comparison and cutoffs chosen on Compare.

## What people can do

Everything here is instant, done in JavaScript on Python's results.

- **Data:** sort and filter the sample table.
- **Quality:** hover a sample. Flagged samples are listed with their median correlation and the cutoff.
- **Sample map:** pick any two of PCs 1–10, color by any trait, hover for sample details.
- **Compare:**
  - Pick one of the three stored comparisons through the sentence controls, which offer only those:
    - tumor vs normal
    - tumor vs normal, paired
    - current vs never smokers, tumors only
  - Move the FDR and fold-change cutoffs; the volcano plot, MA plot, table and counts update together.
  - Sort, search and download the table, and click a gene to open its panel.
- **Pathways:** switch between up, down and all changed genes, and open a set to see its genes. At non-default cutoffs this waits for Python (seconds once it's ready).
- **Report:** print or save as PDF; download every table as CSV and the settings as JSON.
- **Everywhere:** gene search in the top bar, by symbol or Entrez ID. The URL holds the step and its settings, so a link reopens the same view.

**Gene panel:** it opens at once with the stored statistics. The per-group plot appears once Python is ready.

**If Python can't load:** everything precomputed still works. The gene plot, and Pathways at non-default cutoffs, say plainly why they're missing.

**A gene that wasn't tested** (fewer than 3 values in a group, or no variance) says so, with the reason.

## Checks

- **pytest:** a test for every new Python output, against reference implementations where they exist. The Pyodide check covers the new results.
- **Vitest:** formatting, filtering, CSV export and URL settings.
- **Playwright** walks all six steps: it moves a cutoff, searches a gene, opens a gene set and downloads the report files. It runs in Chromium, Firefox and WebKit in CI, then in Chromium against the live site.
- **PRD §10 budgets still hold:**
  - app ≤ 600 KB gzipped, fonts included
  - data ≤ 8 MB
  - first step visible < 2 s
  - responses ≤ 100 ms
  - volcano hover without lag

## Calls I made (owner to check)

1. M4 hides the controls that need recalculation (leaving out samples, other groups, methods). M5 adds them, so no step shows "coming soon".
2. The Compare sentence offers only the three stored comparisons.
3. Pathways recalculates in Python when the cutoffs change, in M4 rather than M5, because the worker function already exists.
4. The heatmap shows the top 50 genes by p-value, not tied to the cutoffs, so it can be precomputed.
5. The gene panel shows stored statistics at once; only its per-group plot needs Python.
6. Fonts are self-hosted.

## Left to the builder

- Function names, the bundle format version, and file and component layout.
- ECharts options.
- Where the gene panel opens (side panel or dialog).
- The validated trait palette.
- The table library (TanStack Table, PRD §9).
- The wording of every explanation, which the owner reviews at the end.
