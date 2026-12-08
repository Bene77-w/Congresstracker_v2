// Kurse und Tickerwechsel von FMP: `historical-price-eod/full` (splitbereinigt) und `symbol-change`.
// FMP nutzt schon das neutrale Tickerformat und `^GSPC`; der Adapter liest Antworten und prüft Zeilen.
import { acceptedRows, checkRow, type ProblemLog, parseRows } from "../../entry-check.ts";
import type { PriceEvent, PriceSeries, PricesPort, SymbolChangeDelivery } from "../../sources.ts";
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

export function fmpPrices(client: FmpClient, fmpRaw: string): PricesPort {
  return {
    replay(log: ProblemLog) {
      /** Liegt schon ein erfolgreicher Abruf mit `limit` vor (siehe `SYMBOL_CHANGE_BACKFILL`)? */
      let backfilled = false;

      function changesOf(record: RawRecord): SymbolChangeDelivery {
        const rows = acceptedRows(record, { source: FMP_LABEL, endpoint: SYMBOL_CHANGE_ENDPOINT, log });
        if (rows.length > 0 && new URL(record.url).searchParams.has("limit")) backfilled = true;
        const wechsel: SymbolChangeDelivery["wechsel"] = [];
        for (const row of rows) {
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

      function seriesOf(record: RawRecord): PriceSeries | null {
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

      function* events(): Generator<PriceEvent> {
        for (const run of listRuns(fmpRaw)) {
          for (const record of readRawRecords(rawFileOf(run, SYMBOL_CHANGE_ENDPOINT)))
            yield { art: "tickerwechsel", ...changesOf(record) };
          for (const record of readRawRecords(rawFileOf(run, PRICE_ENDPOINT))) {
            const series = seriesOf(record);
            if (series) yield { art: "kurse", ...series };
          }
        }
      }

      return {
        events: events(),
        /** Bis ein Abruf mit `limit` gelungen ist, zuerst mit `limit`, dann wie üblich ohne. */
        async fetchChanges(laufId) {
          const fetchChanges = async (params: Record<string, string>) =>
            changesOf(
              await client.fetchPage({
                endpoint: SYMBOL_CHANGE_ENDPOINT,
                params,
                rawFile: rawFileOf(runDir(fmpRaw, laufId), SYMBOL_CHANGE_ENDPOINT),
              }),
            );
          const deliveries: SymbolChangeDelivery[] = [];
          const pending = !backfilled;
          if (pending) deliveries.push(await fetchChanges({ limit: SYMBOL_CHANGE_BACKFILL }));
          // Ohne `limit` wie üblich, auch wenn der Abruf mit `limit` scheitert (dann die letzten 100).
          if (!pending || !backfilled) deliveries.push(await fetchChanges({}));
          return deliveries;
        },
        async fetchSeries(laufId, symbol, ab) {
          const record = await client.fetchPage({
            endpoint: PRICE_ENDPOINT,
            params: { symbol, from: ab },
            rawFile: rawFileOf(runDir(fmpRaw, laufId), PRICE_ENDPOINT),
          });
          return seriesOf(record) as PriceSeries;
        },
      };
    },
  };
}
