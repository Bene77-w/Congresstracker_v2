import type { Problem } from "../../shared/api.ts";
import { addDays, TRADES_SINCE } from "../../shared/dates.ts";
import { INDEX_SYMBOL, type PricePoint } from "../../shared/prices.ts";
import { type SymbolChange, symbolChanges } from "../../shared/symbol-changes.ts";
import type { PriceData } from "../../storage/read-copy.ts";
import { createProblemLog } from "../entry-check.ts";
import type { PriceSeries, PricesPort, SymbolChangeDelivery } from "../sources.ts";

/** Erstes Nachladen ab hier; ein Abruf ab diesem Tag ist ein Vollabruf. */
const PRICES_SINCE = TRADES_SINCE;
/** Der Tagesabruf überlappt die gespeicherte Reihe um so viele Tage. */
const OVERLAP_DAYS = 7;
/**
 * Kurse aus den Eingaben der Kurs-Quelle (ADR zu Kursen, gilt je Kursquelle): Je Symbol gilt der jüngste erfolgreiche Vollabruf,
 * fortgeschrieben mit späteren Tagesabrufen, die im Überlappungsfenster mit ihm übereinstimmen. Ein
 * abweichender Tagesabruf zählt nie; erst ein späterer Vollabruf ersetzt die Reihe. Ein Vollabruf
 * ohne Kurse (delistet, unbekannt) ersetzt nichts, außer das Symbol hat seit dem letzten Vollabruf
 * den Inhaber gewechselt: Dann gehören die Kurse dem vorigen Inhaber und fallen weg. Der Tagesjob
 * wendet seine Antworten in derselben Reihenfolge an, wie sie in den Rohdaten stehen; so ist das
 * Ergebnis dasselbe wie beim Neubau.
 */
export function replayPrices(port: PricesPort) {
  const series = new Map<string, PricePoint[]>();
  /** Tickerwechsel je altem Symbol und Tag; eine spätere Lieferung desselben Wechsels gilt. */
  const changes = new Map<string, SymbolChange>();
  /** Tage der Wechsel je altem Symbol: Ab dort gehört das Symbol einem anderen Inhaber. */
  const ownChanges = new Map<string, Set<string>>();
  /** Jedes je abgerufene Symbol: Keines fällt wieder heraus. */
  const requested = new Set<string>();
  /** Tag des letzten erfolgreichen Vollabrufs je Symbol, auch ohne Kurse. */
  const fullFetchDay = new Map<string, string>();
  /** Hat `symbol` vor `day`, aber nach seinem letzten Vollabruf den Inhaber gewechselt? */
  const changedSinceFullFetch = (symbol: string, day: string) => {
    const changed = [...(ownChanges.get(symbol) ?? [])]
      .filter((d) => d < day)
      .sort()
      .at(-1);
    return changed !== undefined && (fullFetchDay.get(symbol) ?? "") <= changed;
  };
  const log = createProblemLog();
  const source = port.replay(log);

  function applySymbolChanges({ wechsel }: SymbolChangeDelivery) {
    for (const change of wechsel) {
      if (change.alt === change.neu) continue;
      changes.set(`${change.alt} ${change.datum}`, change);
      ownChanges.set(change.alt, (ownChanges.get(change.alt) ?? new Set()).add(change.datum));
    }
  }

  /** Übernimmt eine Kursantwort; `abweichend` heißt: Der Tagesabruf weicht von der Reihe ab. */
  function applyPrices({
    symbol,
    ab,
    abrufzeit,
    beantwortet,
    kurse,
  }: PriceSeries): "uebernommen" | "abweichend" | "ohne kurse" {
    requested.add(symbol);
    const byDay = new Map(kurse.map((p) => [p.date, p.close]));
    const full = (ab ?? PRICES_SINCE) <= PRICES_SINCE;
    const day = abrufzeit.slice(0, 10);
    if (full && beantwortet) {
      // Neu vergeben oder frei: Die gespeicherten Kurse gehören dem vorigen Inhaber.
      if (byDay.size === 0 && changedSinceFullFetch(symbol, day)) series.delete(symbol);
      fullFetchDay.set(symbol, day);
    }
    if (byDay.size === 0) return "ohne kurse";
    const points = [...byDay].map(([date, close]) => ({ date, close })).sort(byDate);

    const current = series.get(symbol);
    if (full || !current) {
      series.set(symbol, points);
      return "uebernommen";
    }
    // Nur das Ende der Reihe überlappt: von dort an vergleichen und fortschreiben.
    const first = (points[0] as PricePoint).date;
    let tail = current.length;
    while (tail > 0 && (current[tail - 1] as PricePoint).date >= first) tail--;
    const stored = new Map(current.slice(tail).map((p) => [p.date, p.close]));
    if (points.some((p) => stored.has(p.date) && stored.get(p.date) !== p.close)) return "abweichend";
    for (const p of points) stored.set(p.date, p.close);
    current.splice(tail, Infinity, ...[...stored].map(([date, close]) => ({ date, close })).sort(byDate));
    return "uebernommen";
  }

  for (const event of source.events) {
    if (event.art === "tickerwechsel") applySymbolChanges(event);
    else applyPrices(event);
  }

  /**
   * Abzurufende Symbole, sortiert: die der Trades nach Tickerwechsel am Handelsdatum, dazu `^GSPC` und
   * alle je abgerufenen nach Tickerwechsel ohne Datum (wie ein Trade vor allen Wechseln). So fällt kein
   * Symbol wieder heraus, und ein Symbol, das erst nach seinem Wechsel bekannt wurde, wird nicht
   * weiter abgerufen; ein neu vergebenes kommt über seine Trades hinzu.
   */
  function symbols(trades: readonly TradeSymbol[]): string[] {
    const { resolve } = symbolChanges([...changes.values()]);
    const all = new Set([INDEX_SYMBOL, ...requested].map((symbol) => resolve(symbol)));
    for (const { symbol, transactionDate } of trades)
      if (symbol?.trim()) all.add(resolve(symbol, transactionDate));
    return [...all].sort();
  }

  return {
    symbols,

    /**
     * Tagesabruf der Kurse: erst die Tickerwechsel, dann je Symbol (siehe `symbols`) ab dem letzten Kurstag minus 7 Tage, ohne Reihe ab
     * 2025-01-01. Weicht der Tagesabruf ab, lädt derselbe Lauf die ganze Reihe neu. Hat das Symbol
     * seit dem letzten Vollabruf den Inhaber gewechselt, lädt er sie gleich ganz neu.
     */
    async fetch(laufId: string, trades: readonly TradeSymbol[]): Promise<void> {
      let today = "";
      for (const delivery of await source.fetchChanges(laufId)) {
        applySymbolChanges(delivery);
        today = delivery.abrufzeit.slice(0, 10);
      }
      const fetchFrom = async (symbol: string, from: string) =>
        applyPrices(await source.fetchSeries(laufId, symbol, from));

      for (const symbol of symbols(trades)) {
        const last = series.get(symbol)?.at(-1)?.date;
        const stale = changedSinceFullFetch(symbol, today);
        // Reicht die Überlappung vor 2025-01-01, ist der Abruf ein Vollabruf.
        const from = last && !stale ? addDays(last, -OVERLAP_DAYS) : PRICES_SINCE;
        if ((await fetchFrom(symbol, from)) === "abweichend") {
          await fetchFrom(symbol, PRICES_SINCE);
        }
      }
    },

    /** Kurse für die Lesekopie und Probleme der Eintrittsprüfung. */
    result(): PriceData & { problems: Problem[] } {
      return {
        series,
        changes: [...changes.values()],
        problems: log.list(),
      };
    },
  };
}

/** Symbol und Handelsdatum eines Trades, nach denen sich der Tickerwechsel richtet. */
type TradeSymbol = { symbol?: string | null; transactionDate?: string | null };

const byDate = (a: PricePoint, b: PricePoint) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
