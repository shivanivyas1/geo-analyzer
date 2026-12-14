import { type KeyboardEvent, useId, useMemo, useState } from "react";
import { useJson } from "../data/results";
import type { Genes } from "../data/types";
import { useSettings } from "../route";
import { loadGenePanel } from "./genePanelLoader";
import { searchGenes } from "./searchGenes";

/** The top bar's gene search: type a symbol, an Entrez ID or a word of a gene's name, then pick
 *  a match to open its panel. The gene list, and the panel's code, download the first time the
 *  box gets focus. */
export function GeneSearch({ accession }: { accession: string }) {
  const [, change] = useSettings();
  const [wanted, setWanted] = useState(false);
  const genes = useJson<Genes>(accession, wanted ? "genes.json" : null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (k: number) => `${id}-option-${k}`;

  const found = useMemo(
    () => (genes.data ? searchGenes(genes.data, query) : []),
    [genes.data, query],
  );
  const typed = query.trim() !== "";
  const expanded = open && typed;
  const current = Math.min(active, Math.max(found.length - 1, 0));

  const pick = (gene: number) => {
    if (!genes.data) return;
    change({ gene: genes.data.gene_id[gene] });
    setQuery("");
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!expanded) {
        setOpen(true);
        return;
      }
      if (found.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current + step + found.length) % found.length);
    } else if (event.key === "Enter") {
      if (!expanded || found.length === 0) return;
      event.preventDefault();
      pick(found[current]);
    } else if (event.key === "Escape") {
      if (expanded) setOpen(false);
      else setQuery("");
    }
  };

  let message: string | null = null;
  if (genes.error) message = `Couldn't load the gene list: ${genes.error}`;
  else if (!genes.data) message = "Loading the gene list…";
  else if (found.length === 0) message = `No gene matches “${query.trim()}”.`;

  return (
    // On phones the box takes the room left beside the accession. Wider, it is 300 px: the
    // dataset's name gives way first, and the box narrows (to 190 px) only once the name is gone.
    <div className="relative min-w-0 flex-1 sm:min-w-[190px] sm:flex-[0_1_300px]">
      <label className="flex h-9 items-center gap-2 rounded-ctl border border-line-strong bg-white px-2.5 text-ink-3 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ink">
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
          <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10.5 10.5L14 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <input
          type="text"
          role="combobox"
          aria-label="Search genes"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && found.length > 0 ? optionId(current) : undefined}
          placeholder="Gene symbol or Entrez ID"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onFocus={() => {
            setWanted(true);
            loadGenePanel().catch(() => {});
          }}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-3"
        />
      </label>
      <div
        className={`${expanded ? "block" : "hidden"} absolute top-full right-0 z-30 mt-1.5 w-[max(100%,22rem)] max-w-[calc(100vw-2rem)] overflow-hidden rounded-ctl border border-line-strong bg-white py-1 shadow-[0_10px_28px_rgba(26,29,33,0.14)]`}
      >
        {/* A match is picked as the mouse goes down, so the focus never leaves the box. */}
        <div
          id={listId}
          role="listbox"
          aria-label="Matching genes"
          onMouseDown={(event) => {
            event.preventDefault();
            const option = (event.target as HTMLElement).closest<HTMLElement>("[data-gene]");
            if (option) pick(Number(option.dataset.gene));
          }}
        >
          {found.map((gene, k) => (
            <div
              key={gene}
              id={optionId(k)}
              role="option"
              tabIndex={-1}
              aria-selected={k === current}
              data-gene={gene}
              onMouseMove={() => setActive(k)}
              className={`cursor-pointer truncate px-3 py-1.5 text-[14px] ${k === current ? "bg-side" : ""}`}
            >
              <i className="font-semibold text-ink">{genes.data?.gene_symbol[gene]}</i>{" "}
              <span className="text-ink-2">{genes.data?.gene_title[gene] ?? ""}</span>
            </div>
          ))}
        </div>
        {message && (
          <p role="status" className="px-3 py-1.5 text-[14px] text-ink-2">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
