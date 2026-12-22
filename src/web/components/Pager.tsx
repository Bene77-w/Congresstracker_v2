import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { PageQuery } from "../../shared/paging.ts";

/**
 * Ruft `focus` nach dem Blättern auf, sobald die angesteuerte Seite da ist (`updating` ist falsch).
 * Liefert den Handler für {@link Pager}.
 */
export function useFocusAfterPaging(seite: number, updating: boolean, focus: () => void) {
  const target = useRef<number | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: nur wenn eine andere Seite angezeigt wird.
  useEffect(() => {
    if (updating || target.current !== seite) return;
    target.current = null;
    focus();
  }, [seite, updating]);
  return (seite: number) => {
    target.current = seite;
  };
}

/** Blättern in der Liste der aktuellen Route; die erste Seite fehlt in der URL. */
export function Pager({
  label,
  seite,
  seiten,
  onNavigate,
}: {
  label: string;
  seite: number;
  seiten: number;
  /** Blättern in diesem Tab (nicht in einem neuen) auf Seite `seite`. */
  onNavigate: (seite: number) => void;
}) {
  if (seiten < 2) return null;
  const to = (n: number, text: string, rel?: string) => (
    <Link
      to="."
      search={(prev: PageQuery) => ({ ...prev, seite: n > 1 ? n : undefined })}
      rel={rel}
      // Sonst gälte Seite 1 (ohne `seite` in der URL) auf jeder Seite als die aktuelle.
      activeOptions={{ exact: true, includeSearch: true }}
      onClick={(e) => {
        if (e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) onNavigate(n);
      }}
      className="inline-flex min-h-6 items-center rounded-md border border-control-line bg-surface px-2.5 py-1 text-accent text-sm underline-offset-3 hover:underline"
    >
      {text}
    </Link>
  );
  return (
    <nav aria-label={label} className="mt-4 flex flex-wrap items-center gap-2">
      {seite > 1 && (
        <>
          {to(1, "Erste Seite")}
          {to(seite - 1, "Vorherige Seite", "prev")}
        </>
      )}
      <span className="px-2 text-ink-muted text-sm">
        Seite {seite} von {seiten}
      </span>
      {seite < seiten && (
        <>
          {to(seite + 1, "Nächste Seite", "next")}
          {to(seiten, "Letzte Seite")}
        </>
      )}
    </nav>
  );
}
