import type { Problem } from "../../shared/api.ts";
import type { Classification, ClassificationChange } from "../../shared/classification.ts";
import { createProblemLog } from "../entry-check.ts";
import type { ClassificationUpdate, SectorPort } from "../sources.ts";

/** Vollständige Klassifikation in fester Feldreihenfolge, damit gleicher Stand gleich serialisiert wird. */
const complete = (v: Partial<Classification>): Classification => ({
  sector: v.sector ?? null,
  industry: v.industry ?? null,
  sicCode: v.sicCode ?? null,
  sicDescription: v.sicDescription ?? null,
  isEtf: v.isEtf ?? null,
  isFund: v.isFund ?? null,
  isAdr: v.isAdr ?? null,
  isActivelyTrading: v.isActivelyTrading ?? null,
  cik: v.cik ?? null,
  cusip: v.cusip ?? null,
  isin: v.isin ?? null,
});

/**
 * Klassifikation der Wertpapiere aus den Eingaben der Sektor-Quelle (Spec #20, Wertpapiere; #49):
 * Je Lauf ergeben die Feldgruppen eines Symbols zusammen einen Stand; der Verlauf erhält nur dann
 * einen Eintrag, wenn sich der Stand gegenüber dem letzten ändert. Fehlt eine Feldgruppe (nicht
 * abgerufen, ausgefallen), bleiben ihre Felder beim letzten Stand. Der Wochenjob wendet seine
 * Ergebnisse mit derselben Funktion an wie der Neubau, so ist das Ergebnis dasselbe.
 */
export function replayClassifications(port: SectorPort) {
  const history = new Map<string, ClassificationChange[]>();
  const log = createProblemLog();
  const source = port.replay(log);

  function applyRun(updates: readonly ClassificationUpdate[]) {
    const bySymbol = new Map<string, { at: string; fields: Partial<Classification> }>();
    for (const { symbol, abrufzeit, felder } of updates) {
      const current = bySymbol.get(symbol);
      bySymbol.set(symbol, {
        at: current && current.at > abrufzeit ? current.at : abrufzeit,
        fields: { ...current?.fields, ...felder },
      });
    }
    for (const [symbol, { at, fields }] of bySymbol) {
      const changes = history.get(symbol) ?? [];
      const last = changes.at(-1)?.wert;
      const wert = complete({ ...last, ...fields });
      if (last && JSON.stringify(last) === JSON.stringify(wert)) continue;
      changes.push({ seit: at, wert });
      history.set(symbol, changes);
    }
  }

  for (const run of source.runs) applyRun(run);

  return {
    /** Wochenabruf der Klassifikation aller Symbole. */
    async fetch(laufId: string, symbols: readonly string[]): Promise<void> {
      applyRun(await source.fetch(laufId, symbols));
    },

    /** Verlauf je Symbol (aufsteigend) für die Lesekopie und Probleme der Eintrittsprüfung. */
    result(): { history: ReadonlyMap<string, readonly ClassificationChange[]>; problems: Problem[] } {
      return { history, problems: log.list() };
    },
  };
}
