import { FETCH_OVERDUE_HOURS } from "../../shared/api.ts";
import { type ActiveSources, PART_LABELS, PARTS } from "../../shared/sources.ts";
import { useOperationsStatus } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { formatDateTime } from "../lib/format.ts";

/** Quellen der Lesekopie, je Quelle ihre Teile: „FMP (Trades, Kurse, Sektor), congress-legislators (Kongress)“. */
function sourcesLabel(sources: ActiveSources): string {
  const parts = new Map<string, string[]>();
  for (const part of PARTS)
    parts.set(sources[part].label, [...(parts.get(sources[part].label) ?? []), PART_LABELS[part]]);
  return [...parts].map(([label, names]) => `${label} (${names.join(", ")})`).join(", ");
}

/**
 * Kopfzeile jeder Seite: letzter vollständiger Abruf, Quellen je Teil, laufender Image-Tag und Zustand der Lesekopie.
 * Ist der Abruf älter als 168 Stunden, wird sie rot und sagt es auch in Worten. Der Abruf zählt nur Läufe der
 * Trade-Quelle der Lesekopie.
 */
export function StatusBar() {
  const { data, isError } = useOperationsStatus();
  const overdue = data?.fetchOverdue ?? false;
  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1 border-line border-b px-5 py-2 text-sm lg:px-10",
        overdue ? "bg-danger-soft text-danger" : "bg-surface-muted text-ink-muted",
      )}
    >
      <p>
        Letzter vollständiger Abruf:{" "}
        <span className={cn("font-semibold", !overdue && "text-ink")}>
          {isError
            ? "unbekannt"
            : data
              ? data.lastCompleteFetch
                ? formatDateTime(data.lastCompleteFetch)
                : "noch keiner"
              : "…"}
        </span>
        {overdue && <strong> – älter als {FETCH_OVERDUE_HOURS} Stunden</strong>}
      </p>
      {data?.sources && (
        <p>
          Quellen: <span className="text-ink">{sourcesLabel(data.sources)}</span>
        </p>
      )}
      {data && (
        <p>
          Image: <span className="break-all font-mono text-ink">{data.image.tag}</span>
        </p>
      )}
      {data && data.readCopy.state !== "ok" && (
        <p className="font-semibold text-warn">
          {data.readCopy.state === "missing"
            ? "Noch keine Lesekopie"
            : "Lesekopie passt nicht zu dieser Version"}
        </p>
      )}
    </div>
  );
}
