import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export type Chamber = "house" | "senate";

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

/** Eine Trade-Zeile, wie FMP sie liefert: `link` und beliebige weitere Felder. */
export type TradeRow = { link: string } & Record<string, unknown>;

/** Erste 16 Hex-Zeichen von SHA-256, als kurzer stabiler Schlüssel. */
export const hash16 = (text: string) => bytesToHex(sha256(utf8ToBytes(text))).slice(0, 16);

/** `link` und die Werte der festen Feldliste unverändert, fehlende als `null`. */
function identity(chamber: Chamber, row: TradeRow): unknown[] {
  return [row.link, ...TRADE_FIELDS[chamber].map((field) => row[field] ?? null)];
}

/** Erste 16 Hex-Zeichen von SHA-256 über `[link, …feste Feldliste, laufende Nummer]` ohne Leerzeichen. */
export function tradeId(chamber: Chamber, row: TradeRow, seq: number): string {
  return hash16(JSON.stringify([...identity(chamber, row), seq]));
}

/** ID einer PTR-Meldung: Hash ihres `link`. */
export function ptrId(link: string): string {
  return hash16(link);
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
