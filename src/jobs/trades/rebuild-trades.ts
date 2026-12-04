import type { Trade } from "../../shared/api.ts";
import { TRADES_SINCE, tradeRowSchema, type ValidTradeRow } from "../../shared/fmp.ts";
import { numberTrades, ptrId, TRADE_FIELDS } from "../../shared/trade-id.ts";
import { readRawRecords } from "../fmp/raw-data.ts";
import { rawFileOf, readProtocols } from "../fmp/runs.ts";
import { parseRows } from "./fetch-trades.ts";

/**
 * Berechnet den Trade-Bestand allein aus den Rohdaten: je Lauf und Kammer die Seiten des
 * angenommenen Versuchs in Lieferreihenfolge, gültige Zeilen mit laufender Nummer. Trades, die vor
 * dem Beginn des Bestands gemeldet wurden, liefert FMP auf der letzten Seite mit; sie bleiben draußen.
 */
export function rebuildTrades(fmpRaw: string): Trade[] {
  const trades = new Map<string, Trade>();
  for (const { run, protocol } of readProtocols(fmpRaw)) {
    if (protocol.angenommenerVersuch === null) continue;
    const pages = new Map<number, string>();
    for (const record of readRawRecords(rawFileOf(run, protocol.endpunkt))) {
      if (
        record.versuch !== protocol.angenommenerVersuch ||
        record.rolle !== "seite" ||
        record.status !== 200
      )
        continue;
      pages.set(record.seite, record.body); // bei Wiederholung zählt die letzte Antwort der Seite
    }
    const rows: ValidTradeRow[] = [];
    for (const [, body] of [...pages].sort(([a], [b]) => a - b)) {
      for (const row of parseRows(body) ?? []) {
        const parsed = tradeRowSchema.safeParse(row);
        if (parsed.success) rows.push(parsed.data as ValidTradeRow);
      }
    }
    const chamber = protocol.kammer;
    for (const { row, tradeId } of numberTrades(chamber, rows)) {
      if (row.disclosureDate < TRADES_SINCE) continue;
      const fields = Object.fromEntries(TRADE_FIELDS[chamber].map((field) => [field, row[field] ?? null]));
      trades.set(tradeId, { tradeId, ptrId: ptrId(row.link), chamber, link: row.link, ...fields } as Trade);
    }
  }
  return [...trades.values()];
}
