/** The gene panel's code, with ECharts. It loads on its own (the panel isn't needed until a
 *  gene is opened), and early, so the panel opens at once when one is. */
export const loadGenePanel = () => import("./GenePanel");
