import type { Problem } from "../../shared/api.ts";
import {
  PRICE_ENDPOINT,
  PRICE_FIELDS,
  priceRowSchema,
  SYMBOL_CHANGE_ENDPOINT,
  SYMBOL_CHANGE_FIELDS,
  symbolChangeSchema,
  TRADES_SINCE,
} from "../../shared/fmp.ts";
import { INDEX_SYMBOL, type PricePoint } from "../../shared/prices.ts";
import type { PriceData } from "../../storage/read-copy.ts";
import type { FmpClient } from "../fmp/client.ts";
import { checkRow, createProblemLog, parseRows } from "../fmp/entry-check.ts";
import { type RawRecord, readRawRecords } from "../fmp/raw-data.ts";
import { listRuns, type RunDir, rawFileOf } from "../fmp/runs.ts";

/** Erstes Nachladen ab hier; ein Abruf ab diesem Tag ist ein Vollabruf. */
const PRICES_SINCE = TRADES_SINCE;
/** Der Tagesabruf überlappt die gespeicherte Reihe um so viele Tage. */
const OVERLAP_DAYS = 7;

const PRICE_KNOWN = new Set<string>(PRICE_FIELDS);
const CHANGE_KNOWN = new Set<string>(SYMBOL_CHANGE_FIELDS);

/**
 * Kurse aus den Rohdaten (ADR zu Kursen): Je Symbol gilt der jüngste erfolgreiche Vollabruf,
 * fortgeschrieben mit späteren Tagesabrufen, die im Überlappungsfenster mit ihm übereinstimmen. Ein
 * abweichender Tagesabruf zählt nie; erst ein späterer Vollabruf ersetzt die Reihe. Ein Vollabruf
 * ohne Kurse (delistet, unbekannt) ersetzt nichts. Der Tagesjob wendet seine Antworten in derselben
 * Reihenfolge an, wie sie in den Rohdaten stehen; so ist das Ergebnis dasselbe wie beim Neubau.
 */
export function replayPrices(fmpRaw: string) {
  const series = new Map<string, PricePoint[]>();
  const changes = new Map<string, string>();
  /** Jedes je abgerufene Symbol: Keines fällt wieder heraus. */
  const requested = new Set<string>();
  const log = createProblemLog();

  const resolve = (symbol: string) => {
    const seen = new Set<string>();
    let current = symbol;
    while (changes.has(current) && !seen.has(current)) {
      seen.add(current);
      current = changes.get(current) as string;
    }
    return current;
  };

  const rowsOf = (record: RawRecord) => (record.status === 200 ? parseRows(record.body) : null);

  function applySymbolChanges(record: RawRecord) {
    for (const row of rowsOf(record) ?? []) {
      const change = checkRow(row, {
        endpoint: SYMBOL_CHANGE_ENDPOINT,
        fields: CHANGE_KNOWN,
        schema: symbolChangeSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (change && change.oldSymbol !== change.newSymbol) changes.set(change.oldSymbol, change.newSymbol);
    }
  }

  /** Übernimmt eine Kursantwort; `abweichend` heißt: Der Tagesabruf weicht von der Reihe ab. */
  function applyPrices(record: RawRecord): "uebernommen" | "abweichend" | "ohne kurse" {
    const params = new URL(record.url).searchParams;
    const symbol = params.get("symbol");
    if (!symbol) return "ohne kurse";
    requested.add(symbol);
    const byDay = new Map<string, number>();
    for (const row of rowsOf(record) ?? []) {
      const point = checkRow(row, {
        endpoint: PRICE_ENDPOINT,
        fields: PRICE_KNOWN,
        schema: priceRowSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (point) byDay.set(point.date, point.close);
    }
    if (byDay.size === 0) return "ohne kurse";
    const points = [...byDay].map(([date, close]) => ({ date, close })).sort(byDate);

    const current = series.get(symbol);
    if ((params.get("from") ?? PRICES_SINCE) <= PRICES_SINCE || !current) {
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

  for (const run of listRuns(fmpRaw)) {
    for (const record of readRawRecords(rawFileOf(run, SYMBOL_CHANGE_ENDPOINT))) applySymbolChanges(record);
    for (const record of readRawRecords(rawFileOf(run, PRICE_ENDPOINT))) applyPrices(record);
  }

  /**
   * Abzurufende Symbole: die der Trades, alle je abgerufenen und `^GSPC`, jeweils nach Tickerwechsel,
   * sortiert. So fällt kein Symbol wieder heraus.
   */
  function symbols(tradeSymbols: readonly (string | null)[]): string[] {
    const all = new Set([INDEX_SYMBOL, ...requested]);
    for (const symbol of tradeSymbols) if (symbol?.trim()) all.add(symbol);
    return [...new Set([...all].map(resolve))].sort();
  }

  return {
    symbols,

    /**
     * Tagesabruf der Kurse: erst die Tickerwechsel, dann je Symbol (siehe `symbols`) ab dem letzten
     * Kurstag minus 7 Tage, ohne Reihe ab 2025-01-01. Weicht der Tagesabruf ab, lädt derselbe Lauf
     * die ganze Reihe neu.
     */
    async fetch(client: FmpClient, run: RunDir, tradeSymbols: readonly (string | null)[]): Promise<void> {
      applySymbolChanges(
        await client.fetchPage({
          endpoint: SYMBOL_CHANGE_ENDPOINT,
          params: {},
          rawFile: rawFileOf(run, SYMBOL_CHANGE_ENDPOINT),
        }),
      );
      const rawFile = rawFileOf(run, PRICE_ENDPOINT);
      const fetchFrom = async (symbol: string, from: string) =>
        applyPrices(await client.fetchPage({ endpoint: PRICE_ENDPOINT, params: { symbol, from }, rawFile }));

      for (const symbol of symbols(tradeSymbols)) {
        const last = series.get(symbol)?.at(-1)?.date;
        // Reicht die Überlappung vor 2025-01-01, ist der Abruf ein Vollabruf.
        const from = last ? addDays(last, -OVERLAP_DAYS) : PRICES_SINCE;
        if ((await fetchFrom(symbol, from)) === "abweichend") {
          await fetchFrom(symbol, PRICES_SINCE);
        }
      }
    },

    /** Kurse für die Lesekopie und Probleme der Eintrittsprüfung. */
    result(): PriceData & { problems: Problem[] } {
      return {
        series,
        changes: new Map([...changes.keys()].map((old) => [old, resolve(old)])),
        problems: log.list(),
      };
    },
  };
}

const byDate = (a: PricePoint, b: PricePoint) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
