import type { Problem, Trade } from "../../shared/api.ts";
import { TRADES_SINCE, tradeRowSchema, type ValidTradeRow } from "../../shared/fmp.ts";
import { hash16, numberTrades, ptrId, TRADE_FIELDS } from "../../shared/trade-id.ts";
import { readRawRecords } from "../fmp/raw-data.ts";
import { rawFileOf, readProtocols } from "../fmp/runs.ts";
import { parseRows } from "./fetch-trades.ts";

/**
 * Berechnet Trade-Bestand und Probleme allein aus den Rohdaten: je Lauf und Kammer die Seiten des
 * angenommenen Versuchs in Lieferreihenfolge, gültige Zeilen mit laufender Nummer. Trades, die vor
 * dem Beginn des Bestands gemeldet wurden, liefert FMP auf der letzten Seite mit; sie bleiben draußen.
 * Fehlerhafte Zeilen und unbekannte Felder werden zu Problemen, die gültigen Zeilen zählen trotzdem.
 * Ein Problem steht einmal da, mit dem Zeitpunkt seines ersten Auftretens.
 */
export function rebuildTrades(fmpRaw: string): { trades: Trade[]; problems: Problem[] } {
  const trades = new Map<string, Trade>();
  const problems = new Map<string, Problem>();
  const report = (problem: Problem) => {
    if (!problems.has(problem.schluessel)) problems.set(problem.schluessel, problem);
  };

  for (const { run, protocol } of readProtocols(fmpRaw)) {
    if (protocol.angenommenerVersuch === null) continue;
    const { endpunkt, kammer: chamber } = protocol;
    const known = new Set<string>(["link", ...TRADE_FIELDS[chamber]]);
    const pages = new Map<number, { body: string; abrufzeit: string }>();
    for (const record of readRawRecords(rawFileOf(run, endpunkt))) {
      if (
        record.versuch !== protocol.angenommenerVersuch ||
        record.rolle !== "seite" ||
        record.status !== 200
      )
        continue;
      pages.set(record.seite, record); // bei Wiederholung zählt die letzte Antwort der Seite
    }
    const rows: ValidTradeRow[] = [];
    for (const [, { body, abrufzeit }] of [...pages].sort(([a], [b]) => a - b)) {
      for (const row of parseRows(body) ?? []) {
        for (const field of Object.keys(row).filter((key) => !known.has(key))) {
          report({
            schluessel: `neues-feld:${endpunkt}:${field}`,
            zeitpunkt: abrufzeit,
            titel: `Neues Feld „${field}“ von ${endpunkt}`,
            text: `FMP liefert ein Feld, das nicht zur festen Feldliste gehört. Es ändert keine Trade-ID und erscheint nicht in der Lesekopie, bis die Feldliste es aufnimmt.\n\nErster Wert: ${JSON.stringify(row[field])}`,
          });
        }
        const parsed = tradeRowSchema.safeParse(row);
        if (parsed.success) {
          rows.push(parsed.data as ValidTradeRow);
          continue;
        }
        const raw = JSON.stringify(row);
        report({
          schluessel: `fehlerhafte-zeile:${endpunkt}:${hash16(raw)}`,
          zeitpunkt: abrufzeit,
          titel: `Fehlerhafte Zeile von ${endpunkt}`,
          text: `${parsed.error.issues.map((i) => `${i.path.join(".") || "Zeile"}: ${i.message}`).join("\n")}\n\n${JSON.stringify(row, null, 2)}`,
        });
      }
    }
    for (const { row, tradeId } of numberTrades(chamber, rows)) {
      if (row.disclosureDate < TRADES_SINCE) continue;
      const fields = Object.fromEntries(TRADE_FIELDS[chamber].map((field) => [field, row[field] ?? null]));
      trades.set(tradeId, { tradeId, ptrId: ptrId(row.link), chamber, link: row.link, ...fields } as Trade);
    }
  }
  return { trades: [...trades.values()], problems: [...problems.values()] };
}
