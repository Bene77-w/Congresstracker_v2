import { isoDate } from "./dates.ts";

/** Tickerwechsel laut Kurs-Quelle: `alt` heißt ab `datum` `neu`. */
export interface SymbolChange {
  alt: string;
  neu: string;
  /** Tag des Wechsels (JJJJ-MM-TT). */
  datum: string;
}

/**
 * Ein Abschnitt eines Wertpapiers unter einem Symbol: vom Tag, an dem das Symbol zuletzt vorher den
 * Inhaber wechselte (`von`), bis vor den Tag seines Wechsels zum nächsten Symbol (`bis`); `null`
 * heißt offen.
 */
export interface SymbolSpan {
  symbol: string;
  von: string | null;
  bis: string | null;
}

/**
 * Auflösung von Symbolen über datierte Tickerwechsel. Ein Symbol an einem Tag folgt dem ersten
 * Wechsel nach diesem Tag, dessen neues Symbol dem ersten eigenen Wechsel nach dem Tag des Wechsels
 * usw. Ein Wechsel gilt also nur für Tage vor seinem Datum: Ein altes Symbol, das die Börse neu
 * vergibt, bleibt ab dem Wechsel beim neuen Inhaber. Weil die Daten der Kette streng steigen, gibt
 * es keine Zyklen.
 */
export function symbolChanges(list: readonly SymbolChange[]) {
  const byOld = Map.groupBy(list, (c) => c.alt);
  const byNew = Map.groupBy(list, (c) => c.neu);
  for (const changes of byOld.values())
    changes.sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0));
  /** Erster Wechsel von `symbol` nach `after`. */
  const next = (symbol: string, after: string) => byOld.get(symbol)?.find((c) => c.datum > after);

  return {
    /**
     * Symbol, unter dem die Kurs-Quelle das Wertpapier führt, das am Tag `day` `symbol` hieß. Ohne gültigen Tag
     * gilt das Symbol vor allen Wechseln.
     */
    resolve(symbol: string, day?: string | null): string {
      let current = symbol;
      let after = isoDate.safeParse(day).success ? (day as string) : "";
      for (let change = next(current, after); change; change = next(current, after)) {
        current = change.neu;
        after = change.datum;
      }
      return current;
    },

    /**
     * Abschnitte des Wertpapiers, das die Kurs-Quelle unter `symbol` führt (Umkehrung von `resolve`): zuerst
     * `symbol` selbst, dann jedes alte Symbol, das über Wechsel dorthin führt. Ein Symbol kann
     * mehrfach vorkommen, wenn es mehrmals vergeben wurde.
     */
    spans(symbol: string): SymbolSpan[] {
      const found: SymbolSpan[] = [];
      /** `onward`: der Wechsel, mit dem `current` weiter zu `symbol` führt (keiner bei `symbol`). */
      const visit = (current: string, onward: SymbolChange | undefined) => {
        const bis = onward?.datum ?? null;
        const own = byOld.get(current)?.filter((c) => bis === null || c.datum < bis) ?? [];
        found.push({ symbol: current, von: own.at(-1)?.datum ?? null, bis });
        for (const change of byNew.get(current) ?? []) {
          // Wie `resolve`: Nach dem Wechsel folgt `current` seinem nächsten eigenen Wechsel.
          if (next(current, change.datum) === onward) visit(change.alt, change);
        }
      };
      visit(symbol, undefined);
      return found;
    },
  };
}
