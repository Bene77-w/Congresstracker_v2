import { isoDate } from "./fmp.ts";

/** Vergleichsindex für die Rendite (ADR zu Kursen). */
export const INDEX_SYMBOL = "^GSPC";

/** Schlusskurs eines Kurstags aus der splitbereinigten Reihe `historical-price-eod/full`. */
export interface PricePoint {
  date: string;
  close: number;
}

/**
 * Warum ein Trade keinen Kurschart und keine Rendite hat: ohne Symbol, bei Anleihen und bei Optionen
 * (der Kurs des Basiswerts wäre nicht die Rendite des Trades). `null`: Kurse sind sinnvoll.
 */
export function noPriceReason(trade: { symbol: string | null; assetType: string | null }): string | null {
  if (!trade.symbol?.trim()) return "Trade ohne Symbol: Es gibt keine Kurse.";
  if (/bond|municipal|treasur/i.test(trade.assetType ?? ""))
    return `Anleihe (${trade.assetType}): Kurse und Rendite werden nicht gezeigt.`;
  if (/option/i.test(trade.assetType ?? ""))
    return `Option (${trade.assetType}): Der Kurs des Basiswerts ist nicht die Rendite des Trades.`;
  return null;
}

export const RETURN_HORIZONS = [30, 90, 180] as const;

/** Rendite zwischen Start- und Endkurs als Anteil (0,1 = 10 %); Differenz Aktie minus `^GSPC`. */
export interface ReturnSpan {
  /** Kurstag des Endkurses der Aktie. */
  endDate: string;
  stock: number;
  index: number | null;
  difference: number | null;
}

export interface TradeReturns {
  /** Kurstag des Startkurses: der Handelstag oder der letzte Kurstag davor. */
  startDate: string;
  /** Je Horizont in Kalendertagen; `null`, solange der Zieltag nach dem letzten Kurs liegt. */
  horizons: { days: (typeof RETURN_HORIZONS)[number]; span: ReturnSpan | null }[];
  /** Bis zum letzten Kurs der Aktie; bei delisteten Wertpapieren endet auch `^GSPC` dort. */
  untilLatest: ReturnSpan;
}

/** Letzter Schlusskurs am oder vor `day` in einer aufsteigend sortierten Reihe. */
export function closeOnOrBefore(series: readonly PricePoint[], day: string): PricePoint | null {
  let low = 0;
  let high = series.length - 1;
  let found: PricePoint | null = null;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const point = series[mid] as PricePoint;
    if (point.date <= day) {
      found = point;
      low = mid + 1;
    } else high = mid - 1;
  }
  return found;
}

const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Rendite eines Trades für Aktie und `^GSPC` (Spec #20, Kurse). Start ist der Schlusskurs am
 * Handelstag, ohne Handel der letzte davor; für `^GSPC` gilt derselbe Tag. Ein Horizont endet am
 * Handelstag plus so viele Kalendertage, ohne Handel am letzten Schlusskurs davor, und bleibt leer,
 * solange dieser Tag nach dem letzten Kurs der Aktie liegt. Reihen aufsteigend nach Datum.
 * `null` ohne gültiges Handelsdatum oder ohne Kurs am oder vor ihm.
 */
export function tradeReturns(
  stock: readonly PricePoint[],
  index: readonly PricePoint[],
  transactionDate: string | null,
): TradeReturns | null {
  if (!isoDate.safeParse(transactionDate).success) return null;
  const day = transactionDate as string;
  const start = closeOnOrBefore(stock, day);
  const last = stock.at(-1);
  if (!start || !last) return null;
  // Beide Reihen messen denselben Zeitraum: `^GSPC` von Start- bis Endtag der Aktie.
  const indexStart = closeOnOrBefore(index, start.date);

  // Endet `^GSPC` früher (etwa nach einem gescheiterten Abruf), enden beide Reihen dort.
  const indexLast = index.at(-1)?.date;
  const span = (target: string): ReturnSpan => {
    const end = indexLast && indexLast >= start.date && indexLast < target ? indexLast : target;
    const stockEnd = closeOnOrBefore(stock, end) as PricePoint;
    const indexEnd = closeOnOrBefore(index, stockEnd.date);
    const stockReturn = stockEnd.close / start.close - 1;
    const indexReturn = indexStart && indexEnd ? indexEnd.close / indexStart.close - 1 : null;
    return {
      endDate: stockEnd.date,
      stock: stockReturn,
      index: indexReturn,
      difference: indexReturn === null ? null : stockReturn - indexReturn,
    };
  };

  return {
    startDate: start.date,
    horizons: RETURN_HORIZONS.map((days) => {
      const target = addDays(day, days);
      return { days, span: target <= last.date ? span(target) : null };
    }),
    untilLatest: span(last.date),
  };
}
