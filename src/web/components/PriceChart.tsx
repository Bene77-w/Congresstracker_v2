import { isoDate } from "../../shared/dates.ts";
import { closeOnOrBefore, INDEX_SYMBOL, type PricePoint } from "../../shared/prices.ts";
import { formatDay } from "../lib/format.ts";

interface Marker {
  label: string;
  date: string;
}

interface PriceChartProps {
  symbol: string;
  stock: readonly PricePoint[];
  index: readonly PricePoint[];
  /** Beide Reihen stehen an diesem Tag (oder dem letzten Kurstag davor) auf 100. */
  baseDate: string;
  /**
   * Senkrechte Marker; gezeichnet und in der Legende stehen nur die im Kurszeitraum. Marker mit gleicher Beschriftung teilen ihre Linienart (die erste Beschriftung
   * durchgezogen, weitere gestrichelt bzw. gepunktet), etwa alle Käufe eines Wertpapiers.
   */
  markers: readonly Marker[];
}

const WIDTH = 1000;
const HEIGHT = 300;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const MARKER_DASH = [undefined, "6 4", "2 3"];

/**
 * Kurschart als eigenes SVG: normierte Linie für Wertpapier und `^GSPC` (gestrichelt) mit Markern.
 * Die Linienstärke bleibt beim Strecken gleich; Text steht außerhalb des SVG, damit er bei jeder
 * Breite lesbar bleibt. Die Textalternative fasst Zeitraum, Endstände und Marker zusammen.
 */
export function PriceChart({ symbol, stock, index, baseDate, markers }: PriceChartProps) {
  const first = stock[0] as PricePoint;
  const last = stock.at(-1) as PricePoint;
  const normalize = (series: readonly PricePoint[]) => {
    const base = closeOnOrBefore(series, baseDate) ?? series[0];
    return base
      ? series
          .filter((p) => p.date >= first.date && p.date <= last.date)
          .map((p) => ({ date: p.date, value: (p.close / base.close) * 100 }))
      : [];
  };
  const lines = { stock: normalize(stock), index: normalize(index) };
  const values = [...lines.stock, ...lines.index].map((p) => p.value);
  const [min, max] = [Math.min(100, ...values), Math.max(100, ...values)];
  const span = Math.max(toTime(last.date) - toTime(first.date), 1);
  const x = (day: string) => ((toTime(day) - toTime(first.date)) / span) * WIDTH;
  const y = (value: number) => HEIGHT - ((value - min) / (max - min || 1)) * HEIGHT;
  const path = (points: { date: string; value: number }[]) =>
    points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const end = (points: { value: number }[]) => points.at(-1)?.value.toFixed(0) ?? "–";
  // Gleiche Marker am selben Tag (etwa identische Lots) liegen übereinander; einer genügt.
  const visible = [...new Map(markers.map((m) => [`${m.label} ${m.date}`, m])).entries()].filter(
    ([, m]) => isoDate.safeParse(m.date).success && m.date >= first.date && m.date <= last.date,
  );
  const kinds = [...new Set(visible.map(([, m]) => m.label))];
  const dashOf = (label: string) => MARKER_DASH[kinds.indexOf(label)];
  const named = [...new Set(visible.map(([, m]) => `${m.label} ${formatDay(m.date)}`))];

  const description = `Kursverlauf von ${symbol} und S&P 500 (${INDEX_SYMBOL}) vom ${formatDay(first.date)} bis ${formatDay(last.date)}, normiert auf 100 am ${formatDay(baseDate)}. Zuletzt ${symbol} bei ${end(lines.stock)}, ${INDEX_SYMBOL} bei ${end(lines.index)}. Markiert: ${named.join(", ")}.`;

  return (
    <figure>
      <div className="flex gap-2">
        <div className="flex flex-col justify-between text-ink-subtle text-sm" aria-hidden="true">
          <span>{max.toFixed(0)}</span>
          <span>{min.toFixed(0)}</span>
        </div>
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={description}
          className="h-56 min-w-0 flex-1 border-line border-b border-l lg:h-72"
        >
          <line
            x1={0}
            x2={WIDTH}
            y1={y(100)}
            y2={y(100)}
            className="stroke-line"
            vectorEffect="non-scaling-stroke"
          />
          {visible.map(([key, m]) => (
            <line
              key={key}
              x1={x(m.date)}
              x2={x(m.date)}
              y1={0}
              y2={HEIGHT}
              className="stroke-warn"
              strokeWidth={1.5}
              strokeDasharray={dashOf(m.label)}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polyline
            points={path(lines.index)}
            fill="none"
            className="stroke-ink-subtle"
            strokeWidth={1.5}
            strokeDasharray="5 3"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={path(lines.stock)}
            fill="none"
            className="stroke-accent"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
      <div className="mt-1 flex justify-between pl-8 text-ink-subtle text-sm" aria-hidden="true">
        <span>{formatDay(first.date)}</span>
        <span>{formatDay(last.date)}</span>
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <LegendItem dash={undefined} className="stroke-accent" label={symbol} />
        <LegendItem dash="5 3" className="stroke-ink-subtle" label={`S&P 500 (${INDEX_SYMBOL})`} />
        {kinds.map((label) => {
          const ofKind = visible.filter(([, m]) => m.label === label).map(([, m]) => m);
          return (
            <LegendItem
              key={label}
              dash={dashOf(label)}
              className="stroke-warn"
              label={
                ofKind.length === 1
                  ? `${label} ${formatDay(ofKind[0]?.date ?? null)}`
                  : `${label} (${ofKind.length})`
              }
            />
          );
        })}
        <span className="text-ink-subtle">Normiert auf 100 am {formatDay(baseDate)}</span>
      </figcaption>
    </figure>
  );
}

function LegendItem({
  dash,
  className,
  label,
}: {
  dash: string | undefined;
  className: string;
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="24" height="8" aria-hidden="true">
        <line x1={0} x2={24} y1={4} y2={4} className={className} strokeWidth={2} strokeDasharray={dash} />
      </svg>
      {label}
    </span>
  );
}
