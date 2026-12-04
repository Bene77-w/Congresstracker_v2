import { type ReactNode, type RefObject, useEffect, useRef } from "react";

/**
 * Setzt den Dokumenttitel und legt den Fokus nach einem Seitenwechsel auf die Überschrift,
 * damit Tastatur- und Screenreader-Nutzer am Seitenanfang weiterlesen. Beim ersten Laden bleibt
 * der Fokus, wo er ist. Mit `afterNavigation` gilt das auch, wenn der geklickte Link mit der alten
 * Seite verschwunden ist (der Fokus liegt dann auf `body`), sobald in der SPA navigiert wurde.
 */
let firstPath: string | undefined;
let firstPage = true;

export function usePageHeading(title: string, afterNavigation = false): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Fokus nur bei neuem Titel.
  useEffect(() => {
    document.title = `${title} · Congresstracker`;
    // Jede Seite nach der ersten kam per Navigation, auch Zurück bis zum ersten Eintrag der Historie.
    // Maßgeblich ist der Pfad: Der Ladezustand einer Seite und die Seite selbst sind dieselbe Seite.
    firstPath ??= location.pathname;
    if (location.pathname !== firstPath) firstPage = false;
    const navigated = afterNavigation && !firstPage;
    if (navigated || document.activeElement !== document.body)
      heading.current?.focus({ preventScroll: true });
  }, [title]);
  return heading;
}

interface PageProps {
  title: string;
  children?: ReactNode;
}

/** Rahmen einer ganzen Seite mit Überschrift. */
export function Page({ title, children }: PageProps) {
  const heading = usePageHeading(title, true);
  return (
    <div className="px-5 pt-6 pb-24 lg:px-10 lg:pt-9">
      <h1 ref={heading} tabIndex={-1} className="mb-4 font-bold text-2xl leading-tight tracking-tight">
        {title}
      </h1>
      {children}
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  children: ReactNode;
}

/** Leerzustand: sagt, warum nichts da ist und was als Nächstes kommt. */
export function EmptyState({ title, children }: EmptyStateProps) {
  return (
    <div role="status" className="max-w-xl rounded-lg border border-line bg-surface p-6 shadow-card">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-ink-muted">{children}</p>
    </div>
  );
}

/** Fehlerzustand mit der Meldung des Servers. */
export function ErrorState({ error }: { error: Error }) {
  return (
    <div role="alert" className="max-w-xl rounded-lg border border-line bg-danger-soft p-6">
      <p className="font-semibold text-danger">Daten konnten nicht geladen werden</p>
      <p className="mt-1 text-ink">{error.message}</p>
    </div>
  );
}

/** Lade- und Fehlerzustand eines Listenbereichs über mehrere Abfragen, sonst `render()`. */
export function QueryState({
  queries,
  label,
  render,
}: {
  queries: { isPending: boolean; error: Error | null }[];
  label: string;
  render: () => ReactNode;
}) {
  const error = queries.find((q) => q.error)?.error;
  if (error)
    return (
      <div className="p-5">
        <ErrorState error={error} />
      </div>
    );
  if (queries.some((q) => q.isPending))
    return (
      <div className="p-5">
        <Loading label={label} />
      </div>
    );
  return render();
}

/** Ladezustand eines Bereichs. */
export function Loading({ label }: { label: string }) {
  return (
    <p role="status" aria-busy="true" className="text-ink-subtle">
      {label} …
    </p>
  );
}
