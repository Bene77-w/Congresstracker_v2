import { useOperationsStatus } from "../lib/api.ts";
import { formatDateTime } from "../lib/format.ts";

/** Kopfzeile jeder Seite: letzter vollständiger Abruf und Zustand der Lesekopie. */
export function StatusBar() {
  const { data, isError } = useOperationsStatus();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-line border-b bg-surface-muted px-5 py-2 text-sm text-ink-muted lg:px-10">
      <p>
        Letzter vollständiger Abruf:{" "}
        <span className="font-semibold text-ink">
          {isError
            ? "unbekannt"
            : data
              ? data.lastCompleteFetch
                ? formatDateTime(data.lastCompleteFetch)
                : "noch keiner"
              : "…"}
        </span>
      </p>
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
