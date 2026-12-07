// Trade-Zeilen von FMP: Endpunkte, feste Feldliste, Eintrittsprüfung und Trade-ID (ADR „Trade-ID ist ein
// Hash über Meldung, feste Feldliste und laufende Nummer“, gilt für FMP).
import { z } from "zod";
import { isoDate } from "../../../shared/dates.ts";
import { type Chamber, hash16 } from "../../../shared/trade-id.ts";

/** Trade-Endpunkte von FMP je Kammer. */
export const TRADE_ENDPOINTS = { house: "house-latest", senate: "senate-latest" } as const satisfies Record<
  Chamber,
  string
>;

/**
 * Feste Feldliste je Kammer für die Trade-ID (ADR „Trade-ID ist ein Hash über Meldung, feste
 * Feldliste und laufende Nummer“). Grundlage sind die Felder der FMP-Doku; die Inbetriebnahme (#37)
 * gleicht sie mit echten Antworten ab. `link` steht in der Serialisierung vorn und fehlt deshalb hier.
 * Ein neues FMP-Feld ändert keine ID, weil nur diese Felder eingehen.
 */
export const TRADE_FIELDS = {
  house: [
    "symbol",
    "senateID",
    "disclosureDate",
    "transactionDate",
    "firstName",
    "lastName",
    "office",
    "district",
    "owner",
    "assetDescription",
    "assetType",
    "type",
    "amount",
    "capitalGainsOver200USD",
    "comment",
  ],
  senate: [
    "symbol",
    "senateID",
    "disclosureDate",
    "transactionDate",
    "firstName",
    "lastName",
    "office",
    "district",
    "owner",
    "assetDescription",
    "assetType",
    "type",
    "amount",
    "capitalGainsOver200USD",
    "comment",
  ],
} as const satisfies Record<Chamber, readonly string[]>;

export type TradeField = (typeof TRADE_FIELDS)[Chamber][number];

const text = z.string().nullable().optional();

/**
 * Eintrittsprüfung einer Trade-Zeile von `house-latest`/`senate-latest`. Pflicht sind `link`
 * (Schlüssel der PTR-Meldung) und `disclosureDate` (Zeitgrenze des Abrufs); die übrigen Felder der
 * festen Feldliste sind Text oder fehlen. Unbekannte Felder bleiben erhalten und werden gemeldet.
 */
export const tradeRowSchema = z.looseObject({
  link: z.string().min(1),
  disclosureDate: isoDate,
  ...Object.fromEntries(
    [...new Set([...TRADE_FIELDS.house, ...TRADE_FIELDS.senate])]
      .filter((field) => field !== "disclosureDate")
      .map((field) => [field, text]),
  ),
});

export type TradeRowFields = { [K in TradeField]?: string | null };
export type ValidTradeRow = { link: string; disclosureDate: string } & TradeRowFields &
  Record<string, unknown>;

/** Eine Trade-Zeile, wie FMP sie liefert: `link` und beliebige weitere Felder. */
export type TradeRow = { link: string } & Record<string, unknown>;

/** `link` und die Werte der festen Feldliste unverändert, fehlende als `null`. */
function identity(chamber: Chamber, row: TradeRow): unknown[] {
  return [row.link, ...TRADE_FIELDS[chamber].map((field) => row[field] ?? null)];
}

/** Erste 16 Hex-Zeichen von SHA-256 über `[link, …feste Feldliste, laufende Nummer]` ohne Leerzeichen. */
export function tradeId(chamber: Chamber, row: TradeRow, seq: number): string {
  return hash16(JSON.stringify([...identity(chamber, row), seq]));
}

export interface NumberedTrade<Row extends TradeRow> {
  row: Row;
  seq: number;
  tradeId: string;
}

/**
 * Vergibt die laufende Nummer: identische Zeilen derselben PTR-Meldung werden in Lieferreihenfolge
 * ab 1 gezählt. Die Zeilen müssen alle Seiten eines Abrufs einer Kammer in Lieferreihenfolge sein.
 */
export function numberTrades<Row extends TradeRow>(
  chamber: Chamber,
  rows: readonly Row[],
): NumberedTrade<Row>[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const key = JSON.stringify(identity(chamber, row));
    const seq = (seen.get(key) ?? 0) + 1;
    seen.set(key, seq);
    return { row, seq, tradeId: tradeId(chamber, row, seq) };
  });
}
