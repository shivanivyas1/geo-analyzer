# M5: Recalculation in the browser — design

2026-12-14. Builds on PRD v3 (§5.3, §5.4, §6 self-check, §10, §11, §13 M5) and the M4 design.

## What and why

M5 lets a reader steer the analysis of GSE10072 instead of only viewing it:
- leave samples out;
- compare any two groups;
- see that the browser's Python reproduces the stored results.

Stored results still show at once. Anything else is recalculated in the browser by the same `geo_analyzer` code that built the bundle.

**Done when:**
- On the live site, Playwright leaves out a sample, builds a comparison of its own, waits for the recalculation and sees the self-check pass.
- Each recalculation takes 3 s or less once Python is ready.

**Not in M5:**
- Choosing the test. The moderated t comes in M6; until then the test follows from pairing (Welch's t, or the paired t).
- Comparing by a number: age isn't offered as a comparison trait.
- Other datasets (M7) and your own file (M8).

**Failure even if it works:**
- A left-out sample that a step doesn't mention.
- Waiting for Python when a stored result already answers.
- A comparison that fails without saying why.
- Any statistic computed in JavaScript.
- Clutter.

## Approach

| Option | Verdict |
|---|---|
| The link holds the comparison's parts and the left-out samples. A step uses the stored result when one matches exactly; otherwise it asks Python and keeps the answer for the visit | **Chosen** |
| Recalculate on every change, stored match or not | No: it makes the reader wait where the bundle already answers |
| Store more comparisons at build time | No: traits, values, subsets and left-out samples make too many combinations for the 8 MB data budget |

## Leaving samples out

**Where:**
- **Quality:** each row of "Possible outliers" gets a "Leave out" checkbox. Below the table, "Leave out another sample" lists every sample with its tissue.
- **Sample map:** selecting a dot shows a card under the plot with that sample's traits and a "Leave out" button. Canvas dots can't take keyboard focus, so the Quality step's list is the keyboard route.

**Shown on every step:** a line under the step's title names the left-out samples. Each name has a button that puts that sample back, and "Put all back" restores them all.

**What changes:**
- Recalculated without the left-out samples: the sample map and its trait table, Compare, Pathways, the gene panel and the Report.
- The Report's "What I did" lists the left-out samples.
- The quality check still covers all samples. Left-out samples are marked, and the flags don't change.
- The Data step's facts don't change. Its sample table marks the left-out samples.

**The link:** each sample is listed in it (`out=GSM254642&out=GSM254697`, sorted). Unknown IDs in a link are dropped, with a note saying so.

## Building a comparison

Compare's first sentence becomes:

> Compare [tissue]: [tumor] vs [normal], [all samples], [unpaired].

The cutoff sentence stays as it is.

**The menus:**
- **Trait:** the traits whose values are groups (tissue, smoking, sex, stage).
- **The two groups:** the trait's values, each with its number of samples after the subset and left-out samples, for example "current (24)". These are counts of rows.
- **Subset:** "all samples", or one value of one other trait: "tumor samples only", "never samples only" and so on.
- **Pairing:** "unpaired" or "paired by patient". It is offered only when at least 3 patients have a sample in both groups. Python makes the actual pairs.

**Changing the trait:**
- If a stored comparison uses the new trait, its groups, subset and pairing are filled in, so it shows at once.
- Otherwise the first two values in the trait's order become A and B.

**Instant or recalculated:**
- If the choices match a stored comparison exactly, and nothing is left out, the stored result shows at once.
- Otherwise Compare asks Python's `compare`.
- Pathways, the gene panel and the Report follow the same comparison.
- The gene panel's statistics come from that comparison's result. While it is being recalculated, the panel says so.

**The link:**
- `c=<id>` when the choices match a stored comparison.
- Otherwise `trait=…&b=…&a=…`, plus `within=trait:value` and `paired=1` when they apply.
- If a link has both, the `trait=…` form wins over `c=`.
- A link whose comparison can't be read (unknown trait or value, the same group twice) shows the default comparison, with a note saying what was wrong.

**Python's errors** (too few samples, no pairs, a patient with two samples in a group) show Python's own message in place of the results. The menus stay, so the reader can change them.

## Waiting, errors and speed

- A recalculation keeps the step's previous results on screen, dimmed, under a line saying what is being recalculated, so nothing jumps. A link opened fresh shows a waiting line until Python is ready (PRD §5.4).
- Python's answers are kept for the visit, keyed by their arguments, so going back to an earlier choice is instant.
- After the reader leaves a sample out or changes the groups, Python also recalculates the later steps in the background, so moving on is usually instant.
- If Python can't load:
  - the leave-out controls are disabled and say why;
  - a comparison that isn't stored says Python couldn't load, and offers the stored comparisons.

## Self-check

- Once Python is ready, it recomputes the default comparison and checks it against the stored result. It uses the same check as CI (`agreement.differences`): every value, relative tolerance 1e-6.
- The top bar's Python status then reads "✓ Browser matches pipeline" (PRD §6). Hovering shows what was checked.
- If the check fails:
  - the status reads "Browser doesn't match pipeline", and hovering shows the first differences;
  - recalculations still run.
- When a report uses recalculated results, its methods paragraph says whether the self-check passed.

## Leftovers from M4

1. **File names say what's in them.** For example `GSE10072_tumor-vs-normal_fdr0.05_2fold_genes.csv`. The columns stay the same.
   - genes, gene sets and settings: the comparison, the left-out samples and the cutoffs;
   - trait tests: the left-out samples;
   - samples and quality: nothing more, because they never change.
2. **Zoom:** the volcano keeps its zoom when a cutoff changes. Any new result (other groups, or other left-out samples) resets it.
3. **Gene panel:** it opens at once on every step. Its code loads before it's needed.
4. **Methods paragraph:**
   - it names the control probes set aside and the gene-set size window (10–500 genes);
   - its asides read as complete sentences.
5. **No stored comparisons:** such a dataset shows its message instead of a blank page.
6. **Small fixes:**
   - the correlation caption's wording;
   - the volcano label's template becomes a function;
   - the README's sentence about links;
   - one Python helper instead of two;
   - the print test checks the volcano;
   - screen-reader labels take their numbers from the data ("the first ten components", "20 bins").

## Checks

- **pytest:** the self-check function, and any other new Python.
- **Vitest:**
  - reading and writing links with comparisons and left-out samples;
  - matching a choice to a stored comparison;
  - group counts and when pairing is offered;
  - file names.
- **Playwright:**
  - leave samples out from Quality and from the map, and put them back;
  - build a comparison that's stored (instant) and one that isn't (Python);
  - pairing offered only where pairs exist;
  - links reproduce a view, and bad links fall back with a note;
  - with Python blocked, the controls say why;
  - the self-check status;
  - a recalculation within 3 s once Python is ready;
  - the zoom kept;
  - the gene panel opening at once on the Data step;
  - phone width (390 px) on Quality, Sample map, Compare and Report.
- **The six-step walk** also leaves out a sample and checks the self-check.
- **PRD §10 budgets still hold:** app ≤ 600 KB gzipped, data ≤ 8 MB, a recalculation ≤ 3 s.

## Calls I made (owner to check)

1. Samples are left out from Quality and from the Sample map. This is the option the owner chose.
2. The quality check always covers all samples, so leaving one out never changes the flags. Flags are advice (D12); recalculating them after each removal invites removing samples until none is flagged.
3. There is no method menu until M6.
4. Age isn't a comparison trait, and a subset uses one value of one other trait.
5. Pairing is offered when at least 3 patients have a sample in both groups. Python makes the pairs.
6. During a recalculation the previous results stay on screen, dimmed.
7. The self-check status uses the PRD's words.
8. File names carry the settings; the CSV columns don't change.

## Left to the builder

- Function, component and file names, and the link's parameter names.
- How the Quality charts mark left-out samples, and the layout of the sample card.
- The wording of notes, which the owner reviews at the end.
