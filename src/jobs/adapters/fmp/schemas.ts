import { z } from "zod";
import { isoDate } from "../../../shared/dates.ts";

/** Anzeigename von FMP in Statusleiste und Meldungen. */
export const FMP_LABEL = "FMP";

const text = z.string().nullable().optional();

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
