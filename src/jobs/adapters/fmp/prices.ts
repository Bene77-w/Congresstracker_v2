// Kurse und Tickerwechsel von FMP: `historical-price-eod/full` (splitbereinigt) und `symbol-change`.
// FMP nutzt schon das neutrale Tickerformat und `^GSPC`; der Adapter liest Antworten und prüft Zeilen.
import { acceptedRows, checkRow, type ProblemLog, parseRows } from "../../entry-check.ts";
import type { PriceSeries, PricesPort, SymbolChangeDelivery } from "../../sources.ts";
import type { FmpClient } from "./client.ts";
import { type RawRecord, readRawRecords } from "./raw-data.ts";
import { listRuns, rawFileOf, runDir } from "./runs.ts";
import {
  FMP_LABEL,
  PRICE_ENDPOINT,
  PRICE_FIELDS,
  priceRowSchema,
  SYMBOL_CHANGE_ENDPOINT,
  SYMBOL_CHANGE_FIELDS,
  symbolChangeSchema,
} from "./schemas.ts";

/**
 * Ohne Parameter liefert `symbol-change` nur die letzten 100 Wechsel. Einmal so viele, dass die Liste
 * bis vor 2025-01-01 reicht; danach genügen die letzten 100 je Tag.
 */
const SYMBOL_CHANGE_BACKFILL = "2000";

const PRICE_KNOWN = new Set<string>(PRICE_FIELDS);
const CHANGE_KNOWN = new Set<string>(SYMBOL_CHANGE_FIELDS);

/** Ein erfolgreicher Abruf der Tickerwechsel mit `limit` und mindestens einer Zeile. */
const isBackfill = (record: RawRecord) =>
  new URL(record.url).searchParams.has("limit") &&
  record.status === 200 &&
  (parseRows(record.body)?.length ?? 0) > 0;

export function fmpPrices(client: FmpClient, fmpRaw: string): PricesPort {
  /**
   * Liegt schon ein Abruf mit `limit` vor (siehe `SYMBOL_CHANGE_BACKFILL`)? `replay` merkt es sich beim
   * Lesen der Rohdaten; ohne vorheriges Abspielen sucht `fetchChanges` selbst, bis zum ersten Treffer.
   */
  let backfilled: boolean | undefined;

  function changesOf(record: RawRecord, log: ProblemLog): SymbolChangeDelivery {
    const wechsel: SymbolChangeDelivery["wechsel"] = [];
    for (const row of acceptedRows(record, { source: FMP_LABEL, endpoint: SYMBOL_CHANGE_ENDPOINT, log })) {
      const change = checkRow(row, {
        source: FMP_LABEL,
        endpoint: SYMBOL_CHANGE_ENDPOINT,
        fields: CHANGE_KNOWN,
        schema: symbolChangeSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (change) wechsel.push({ alt: change.oldSymbol, neu: change.newSymbol, datum: change.date });
    }
    return { abrufzeit: record.abrufzeit, wechsel };
  }

  function seriesOf(record: RawRecord, log: ProblemLog): PriceSeries | null {
    const params = new URL(record.url).searchParams;
    const symbol = params.get("symbol");
    if (!symbol) return null;
    const kurse = new Map<string, number>();
    for (const row of acceptedRows(record, { source: FMP_LABEL, endpoint: PRICE_ENDPOINT, log })) {
      const point = checkRow(row, {
        source: FMP_LABEL,
        endpoint: PRICE_ENDPOINT,
        fields: PRICE_KNOWN,
        schema: priceRowSchema,
        abrufzeit: record.abrufzeit,
        log,
      });
      if (point) kurse.set(point.date, point.close);
    }
    return {
      symbol,
      ab: params.get("from"),
      abrufzeit: record.abrufzeit,
      beantwortet: record.status === 200 && parseRows(record.body) !== null,
      kurse: [...kurse].map(([date, close]) => ({ date, close })),
    };
  }

  return {
    *replay(log) {
      let seen = false;
      for (const run of listRuns(fmpRaw)) {
        for (const record of readRawRecords(rawFileOf(run, SYMBOL_CHANGE_ENDPOINT))) {
          if (isBackfill(record)) seen = true;
          yield { art: "tickerwechsel", ...changesOf(record, log) };
        }
        for (const record of readRawRecords(rawFileOf(run, PRICE_ENDPOINT))) {
          const series = seriesOf(record, log);
          if (series) yield { art: "kurse", ...series };
        }
      }
      backfilled = seen;
    },

    /** Bis ein Abruf mit `limit` gelungen ist, zuerst mit `limit`, dann wie üblich ohne. */
    async fetchChanges(laufId, log) {
      backfilled ??= listRuns(fmpRaw).some((run) =>
        readRawRecords(rawFileOf(run, SYMBOL_CHANGE_ENDPOINT)).some(isBackfill),
      );
      const fetchChanges = (params: Record<string, string>) =>
        client.fetchPage({
          endpoint: SYMBOL_CHANGE_ENDPOINT,
          params,
          rawFile: rawFileOf(runDir(fmpRaw, laufId), SYMBOL_CHANGE_ENDPOINT),
        });
      const deliveries: SymbolChangeDelivery[] = [];
      const pending = !backfilled;
      if (pending) {
        const record = await fetchChanges({ limit: SYMBOL_CHANGE_BACKFILL });
        if (isBackfill(record)) backfilled = true;
        deliveries.push(changesOf(record, log));
      }
      // Ohne `limit` wie üblich, auch wenn der Abruf mit `limit` scheitert (dann die letzten 100).
      if (!pending || !backfilled) deliveries.push(changesOf(await fetchChanges({}), log));
      return deliveries;
    },

    async fetchSeries(laufId, symbol, ab, log) {
      const record = await client.fetchPage({
        endpoint: PRICE_ENDPOINT,
        params: { symbol, from: ab },
        rawFile: rawFileOf(runDir(fmpRaw, laufId), PRICE_ENDPOINT),
      });
      return seriesOf(record, log) as PriceSeries;
    },
  };
}
