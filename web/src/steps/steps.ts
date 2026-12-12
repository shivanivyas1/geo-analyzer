/** The six steps of an analysis, in order. The copy is from PRD section 5.3. */
export const STEPS = [
  {
    id: "data",
    number: 1,
    title: "Data",
    question: "What's in this dataset?",
    shows:
      "Samples per group; patients and pairs; sample table (tissue, smoking, sex, age, stage); probes → genes, with how many were set aside and why; validation checks and warnings",
  },
  {
    id: "quality",
    number: 2,
    title: "Quality",
    question: "Can we trust these samples?",
    shows:
      "Value distribution of every sample; sample-to-sample correlation heatmap; possible outliers, with the reason",
  },
  {
    id: "sample-map",
    number: 3,
    title: "Sample map",
    question: "Which samples look alike?",
    shows:
      "PCA scatter (one dot per sample); variance explained per axis; which traits line up with each axis",
  },
  {
    id: "compare",
    number: 4,
    title: "Compare groups",
    question: "Which genes differ?",
    shows:
      "Volcano plot; results table (sort, search, download); heatmap of the top genes; MA plot; p-value histogram",
  },
  {
    id: "pathways",
    number: 5,
    title: "Pathways",
    question: "What do the changed genes do together?",
    shows: "Over-represented gene sets, and the genes behind each",
  },
  {
    id: "report",
    number: 6,
    title: "Report",
    question: "What did I do, and what did I find?",
    shows:
      "All settings; key numbers and figures; a methods paragraph with software versions; the dataset citation",
  },
] as const;

export type Step = (typeof STEPS)[number];
export type StepId = (typeof STEPS)[number]["id"];

export function stepById(id: StepId): Step {
  const step = STEPS.find((candidate) => candidate.id === id);
  if (!step) throw new Error(`Unknown step: ${id}`);
  return step;
}
