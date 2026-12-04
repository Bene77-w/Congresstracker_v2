import { type ReactNode, useEffect, useRef } from "react";

interface PageProps {
  title: string;
  children?: ReactNode;
}

/**
 * Rahmen einer Seite: setzt den Dokumenttitel und legt den Fokus nach einem Seitenwechsel
 * auf die Überschrift, damit Tastatur- und Screenreader-Nutzer am Seitenanfang weiterlesen.
 */
export function Page({ title, children }: PageProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = `${title} · Congresstracker`;
    if (document.activeElement !== document.body) heading.current?.focus({ preventScroll: true });
  }, [title]);

  return (
    <div className="px-5 pt-6 pb-24 lg:px-10 lg:pt-9">
      <h1 ref={heading} tabIndex={-1} className="mb-4 font-bold text-[1.75rem] leading-tight tracking-tight">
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
