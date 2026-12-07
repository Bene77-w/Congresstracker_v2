import { isoDate } from "./dates.ts";

/**
 * Klassifikation eines Wertpapiers: aus `profile` Sektor, Industry, Kennzeichen und Kennungen, aus
 * `sec-profile` SIC-Code und SIC-Beschreibung. Werte wie FMP sie liefert, fehlende Felder `null`.
 */
export interface Classification {
  sector: string | null;
  industry: string | null;
  sicCode: string | null;
  sicDescription: string | null;
  isEtf: boolean | null;
  isFund: boolean | null;
  isAdr: boolean | null;
  isActivelyTrading: boolean | null;
  cik: string | null;
  cusip: string | null;
  isin: string | null;
}

/** Feste Reihenfolge der Felder; gleiche Klassifikation ergibt dieselbe Serialisierung. */
export const CLASSIFICATION_FIELDS = [
  "sector",
  "industry",
  "sicCode",
  "sicDescription",
  "isEtf",
  "isFund",
  "isAdr",
  "isActivelyTrading",
  "cik",
  "cusip",
  "isin",
] as const satisfies readonly (keyof Classification)[];

/** Eine Änderung im Verlauf: gilt ab dem Abruf `seit` (ISO-Zeitpunkt) bis zur nächsten Änderung. */
export interface ClassificationChange {
  seit: string;
  wert: Classification;
}

/**
 * Klassifikation an einem Tag (etwa dem Handelsdatum): die letzte Änderung bis zu diesem Tag. Für
 * Tage vor dem ersten Abruf gilt der erste Stand. `null` ohne Verlauf oder ohne gültiges Datum.
 * Der Verlauf ist aufsteigend nach `seit` sortiert.
 */
export function classificationOn(
  history: readonly ClassificationChange[],
  day: string | null,
): Classification | null {
  if (!isoDate.safeParse(day).success) return null;
  const until = history.filter((change) => change.seit.slice(0, 10) <= (day as string)).at(-1);
  return (until ?? history[0])?.wert ?? null;
}
