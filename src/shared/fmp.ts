import { z } from "zod";
import { type Chamber, TRADE_FIELDS, type TradeField } from "./trade-id.ts";

/** Trade-Endpunkte von FMP je Kammer. */
export const TRADE_ENDPOINTS = { house: "house-latest", senate: "senate-latest" } as const satisfies Record<
  Chamber,
  string
>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Datum im Format JJJJ-MM-TT erwartet");
const text = z.string().nullable().optional();

/**
 * Eintrittsprüfung einer Trade-Zeile von `house-latest`/`senate-latest`. Pflicht sind `link`
 * (Schlüssel der PTR-Meldung) und `disclosureDate` (Zeitgrenze des Abrufs); die übrigen Felder der
 * festen Feldliste sind Text oder fehlen. Unbekannte Felder bleiben erhalten und werden gemeldet.
 */
export const tradeRowSchema = z.looseObject({
  link: z.string().min(1),
  disclosureDate: isoDate,
  transactionDate: isoDate.nullable().optional(),
  ...Object.fromEntries(
    [...new Set([...TRADE_FIELDS.house, ...TRADE_FIELDS.senate])]
      .filter((field) => !["disclosureDate", "transactionDate"].includes(field))
      .map((field) => [field, text]),
  ),
});

export type TradeRowFields = { [K in TradeField]?: string | null };
export type ValidTradeRow = { link: string; disclosureDate: string } & TradeRowFields &
  Record<string, unknown>;

/** Die Antwort eines Trade-Endpunkts ist ein JSON-Array von Objekten. */
export const tradePageSchema = z.array(z.unknown());
