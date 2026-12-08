// Teile und Quellen (Glossar): Je Teil ist genau eine Quelle aktiv. Läuft auch im Browser.

/** Die austauschbaren Datenarten. */
export const PARTS = ["trades", "kurse", "sektor", "kongress"] as const;
export type Part = (typeof PARTS)[number];

export const PART_LABELS: Record<Part, string> = {
  trades: "Trades",
  kurse: "Kurse",
  sektor: "Sektor",
  kongress: "Kongress",
};

/** Name der aktiven Quelle je Teil, etwa `fmp` oder `congress-legislators`. */
export type SourceSelection = Record<Part, string>;

/** Aktive Quelle je Teil mit Anzeigenamen, wie Lesekopie und Statusleiste sie führen. */
export type ActiveSources = Record<Part, { name: string; label: string }>;
