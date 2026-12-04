/** Test-Seam Uhr: heutiges Datum und Warten lassen sich im Test vorgeben. */
export interface Clock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

/** Kalenderdatum (UTC) im Format JJJJ-MM-TT. */
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** Datum einen Kalendermonat früher; fehlt der Tag im Vormonat, gilt dessen letzter Tag. */
export function oneMonthBefore(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const lastOfPrevious = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return isoDay(new Date(Date.UTC(year, month - 2, Math.min(date, lastOfPrevious))));
}
