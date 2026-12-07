import { z } from "zod";
import { type Chamber, TRADE_FIELDS, type TradeField } from "./trade-id.ts";

/** Trade-Endpunkte von FMP je Kammer. */
export const TRADE_ENDPOINTS = { house: "house-latest", senate: "senate-latest" } as const satisfies Record<
  Chamber,
  string
>;

/** Beginn des Bestands (119. Kongress): ältere Trades gehören nicht dazu. */
export const TRADES_SINCE = "2025-01-01";

/** Name einer Person aus den FMP-Feldern. */
export const personName = (p: { firstName: string | null; lastName: string | null; office: string | null }) =>
  [p.firstName, p.lastName].filter(Boolean).join(" ") || p.office || "Unbekannt";

/** Gültiges Kalenderdatum JJJJ-MM-TT. */
export const isoDate = z.iso.date();

/** Kalenderdatum JJJJ-MM-TT um `days` Tage verschoben (UTC). */
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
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
/** Eintrittsprüfung eines Tickerwechsels: Pflicht sind Tag, altes und neues Symbol. */
export const symbolChangeSchema = z.looseObject({
  date: isoDate,
  oldSymbol: z.string().min(1),
  newSymbol: z.string().min(1),
});

/** Klassifikation eines Wertpapiers, wöchentlich je Symbol abgerufen (Spec #20, Wertpapiere). */
export const PROFILE_ENDPOINT = "profile";
export const SEC_PROFILE_ENDPOINT = "sec-profile";

/** Felder von `profile` laut FMP-Doku; die Inbetriebnahme (#37) prüft sie an echten Antworten. */
export const PROFILE_FIELDS = [
  "symbol",
  "price",
  "marketCap",
  "beta",
  "lastDividend",
  "range",
  "change",
  "changePercentage",
  "volume",
  "averageVolume",
  "companyName",
  "currency",
  "cik",
  "isin",
  "cusip",
  "exchangeFullName",
  "exchange",
  "industry",
  "website",
  "description",
  "ceo",
  "sector",
  "country",
  "fullTimeEmployees",
  "phone",
  "address",
  "city",
  "state",
  "zip",
  "image",
  "ipoDate",
  "defaultImage",
  "isEtf",
  "isActivelyTrading",
  "isAdr",
  "isFund",
] as const;

/** Felder von `sec-profile` laut FMP-Doku; die Inbetriebnahme (#37) prüft sie an echten Antworten. */
export const SEC_PROFILE_FIELDS = [
  "symbol",
  "cik",
  "registrantName",
  "sicCode",
  "sicDescription",
  "sicGroup",
  "isin",
  "businessAddress",
  "mailingAddress",
  "phoneNumber",
  "postalCode",
  "city",
  "state",
  "country",
  "description",
  "ceo",
  "website",
  "exchange",
  "stateLocation",
  "stateOfIncorporation",
  "fiscalYearEnd",
  "ipoDate",
  "employees",
  "secFilingsUrl",
  "taxIdentificationNumber",
  "fiftyTwoWeekRange",
  "isActive",
  "assetType",
  "openFigiComposite",
  "priceCurrency",
  "marketSector",
  "securityType",
  "isEtf",
  "isAdr",
  "isFund",
] as const;

const flag = z.boolean().nullable().optional();

/** Eintrittsprüfung einer `profile`-Zeile: Pflicht ist das Symbol, die übernommenen Felder sind Text bzw. Kennzeichen oder fehlen. */
export const profileRowSchema = z.looseObject({
  symbol: z.string().min(1),
  sector: text,
  industry: text,
  cik: text,
  cusip: text,
  isin: text,
  isEtf: flag,
  isFund: flag,
  isAdr: flag,
  isActivelyTrading: flag,
});

/** Eintrittsprüfung einer `sec-profile`-Zeile: Pflicht ist das Symbol, SIC-Code und -Beschreibung sind Text oder fehlen. */
export const secProfileRowSchema = z.looseObject({
  symbol: z.string().min(1),
  sicCode: text,
  sicDescription: text,
});
