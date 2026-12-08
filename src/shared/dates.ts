import { z } from "zod";

/** Beginn des Bestands (119. Kongress): ältere Trades gehören nicht dazu. */
export const TRADES_SINCE = "2025-01-01";

/** Gültiges Kalenderdatum JJJJ-MM-TT. */
export const isoDate = z.iso.date();

/** Kalenderdatum JJJJ-MM-TT um `days` Tage verschoben (UTC). */
export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Der spätere zweier Kalendertage JJJJ-MM-TT (als Text vergleichbar). */
export const laterDay = (a: string, b: string): string => (a > b ? a : b);
