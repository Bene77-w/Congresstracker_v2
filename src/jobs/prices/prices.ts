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
import { type SymbolChange, symbolChanges } from "../../shared/symbol-changes.ts";
import type { PriceData } from "../../storage/read-copy.ts";
import type { FmpClient } from "../fmp/client.ts";
import { acceptedRows, checkRow, createProblemLog, parseRows } from "../fmp/entry-check.ts";
import { type RawRecord, readRawRecords } from "../fmp/raw-data.ts";
import { listRuns, type RunDir, rawFileOf } from "../fmp/runs.ts";

/** Erstes Nachladen ab hier; ein Abruf ab diesem Tag ist ein Vollabruf. */
const PRICES_SINCE = TRADES_SINCE;
/** Der Tagesabruf überlappt die gespeicherte Reihe um so viele Tage. */
const OVERLAP_DAYS = 7;
/**
 * Ohne Parameter liefert `symbol-change` nur die letzten 100 Wechsel. Einmal so viele, dass die Liste
 * bis vor 2025-01-01 reicht; danach genügen die letzten 100 je Tag.
 */
const SYMBOL_CHANGE_BACKFILL = "2000";

const PRICE_KNOWN = new Set<string>(PRICE_FIELDS);
const CHANGE_KNOWN = new Set<string>(SYMBOL_CHANGE_FIELDS);

/**
 * Kurse aus den Rohdaten (ADR zu Kursen): Je Symbol gilt der jüngste erfolgreiche Vollabruf,
 * fortgeschrieben mit späteren Tagesabrufen, die im Überlappungsfenster mit ihm übereinstimmen. Ein
 * abweichender Tagesabruf zählt nie; erst ein späterer Vollabruf ersetzt die Reihe. Ein Vollabruf
 * ohne Kurse (delistet, unbekannt) ersetzt nichts, außer das Symbol hat seit dem letzten Vollabruf
 * den Inhaber gewechselt: Dann gehören die Kurse dem vorigen Inhaber und fallen weg. Der Tagesjob
 * wendet seine Antworten in derselben Reihenfolge an, wie sie in den Rohdaten stehen; so ist das
 * Ergebnis dasselbe wie beim Neubau.
 */
export function replayPrices(fmpRaw: string) {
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
  /** Liegt schon ein erfolgreicher Abruf mit `limit` vor (siehe `SYMBOL_CHANGE_BACKFILL`)? */
  let backfilled = false;
  const log = createProblemLog();

  function applySymbolChanges(record: RawRecord) {
    const rows = acceptedRows(record, SYMBOL_CHANGE_ENDPOINT, log);
    if (rows.length > 0 && new URL(record.url).searchParams.has("limit")) backfilled = true;
    for (const row of rows) {
      const change = checkRow(row, {
        endpoint: SYMBOL_CHANGE_ENDPOINT,
        fields: CHANGE_KNOWN,
        schema: symbolChangeSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (change && change.oldSymbol !== change.newSymbol) {
        changes.set(`${change.oldSymbol} ${change.date}`, {
          alt: change.oldSymbol,
          neu: change.newSymbol,
          datum: change.date,
        });
        ownChanges.set(change.oldSymbol, (ownChanges.get(change.oldSymbol) ?? new Set()).add(change.date));
      }
    }
  }

  /** Übernimmt eine Kursantwort; `abweichend` heißt: Der Tagesabruf weicht von der Reihe ab. */
  function applyPrices(record: RawRecord): "uebernommen" | "abweichend" | "ohne kurse" {
    const params = new URL(record.url).searchParams;
    const symbol = params.get("symbol");
    if (!symbol) return "ohne kurse";
    requested.add(symbol);
    const byDay = new Map<string, number>();
    for (const row of acceptedRows(record, PRICE_ENDPOINT, log)) {
      const point = checkRow(row, {
        endpoint: PRICE_ENDPOINT,
        fields: PRICE_KNOWN,
        schema: priceRowSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (point) byDay.set(point.date, point.close);
    }
    const full = (params.get("from") ?? PRICES_SINCE) <= PRICES_SINCE;
    const day = record.abrufzeit.slice(0, 10);
    if (full && record.status === 200 && parseRows(record.body)) {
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

  for (const run of listRuns(fmpRaw)) {
    for (const record of readRawRecords(rawFileOf(run, SYMBOL_CHANGE_ENDPOINT))) applySymbolChanges(record);
    for (const record of readRawRecords(rawFileOf(run, PRICE_ENDPOINT))) applyPrices(record);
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
     * Tagesabruf der Kurse: erst die Tickerwechsel (bis ein Abruf mit `limit` gelungen ist, zuerst mit
     * `limit`), dann je Symbol (siehe `symbols`) ab dem letzten Kurstag minus 7 Tage, ohne Reihe ab
     * 2025-01-01. Weicht der Tagesabruf ab, lädt derselbe Lauf die ganze Reihe neu. Hat das Symbol
     * seit dem letzten Vollabruf den Inhaber gewechselt, lädt er sie gleich ganz neu.
     */
    async fetch(client: FmpClient, run: RunDir, trades: readonly TradeSymbol[]): Promise<void> {
      /** Holt Tickerwechsel und liefert den Tag des Abrufs. */
      const fetchChanges = async (params: Record<string, string>) => {
        const record = await client.fetchPage({
          endpoint: SYMBOL_CHANGE_ENDPOINT,
          params,
          rawFile: rawFileOf(run, SYMBOL_CHANGE_ENDPOINT),
        });
        applySymbolChanges(record);
        return record.abrufzeit.slice(0, 10);
      };
      const pending = !backfilled;
      let today = pending ? await fetchChanges({ limit: SYMBOL_CHANGE_BACKFILL }) : "";
      // Ohne `limit` wie üblich, auch wenn der Abruf mit `limit` scheitert (dann die letzten 100).
      if (!pending || !backfilled) today = await fetchChanges({});
      const rawFile = rawFileOf(run, PRICE_ENDPOINT);
      const fetchFrom = async (symbol: string, from: string) =>
        applyPrices(await client.fetchPage({ endpoint: PRICE_ENDPOINT, params: { symbol, from }, rawFile }));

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

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
