import { z } from "zod";
import { type Chamber, TRADE_FIELDS, type TradeField } from "./trade-id.ts";

/** Trade-Endpunkte von FMP je Kammer. */
export const TRADE_ENDPOINTS = { house: "house-latest", senate: "senate-latest" } as const satisfies Record<
  Chamber,
  string
>;

/** Beginn des Bestands (119. Kongress): ältere Trades gehören nicht dazu. */
export const TRADES_SINCE = "2025-01-01";

/** Gültiges Kalenderdatum JJJJ-MM-TT. */
export const isoDate = z.iso.date();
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

/** Kursreihe (splitbereinigt, ohne Dividenden) und Tickerwechsel (ADR zu Kursen). */
export const PRICE_ENDPOINT = "historical-price-eod/full";
export const SYMBOL_CHANGE_ENDPOINT = "symbol-change";

/** Felder einer Kurszeile laut FMP-Doku; die Inbetriebnahme (#37) prüft sie an echten Antworten. */
export const PRICE_FIELDS = [
  "symbol",
  "date",
  "open",
  "high",
  "low",
  "close",
  "volume",
  "change",
  "changePercent",
  "vwap",
] as const;
/** Eintrittsprüfung einer Kurszeile: Pflicht sind Kurstag und Schlusskurs. */
export const priceRowSchema = z.looseObject({ date: isoDate, close: z.number().positive() });

export const SYMBOL_CHANGE_FIELDS = ["date", "companyName", "oldSymbol", "newSymbol"] as const;
export const symbolChangeSchema = z.looseObject({
  oldSymbol: z.string().min(1),
  newSymbol: z.string().min(1),
});
