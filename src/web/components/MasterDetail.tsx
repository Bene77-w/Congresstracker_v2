import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../lib/cn.ts";
import { usePageHeading } from "./Page.tsx";

interface MasterDetailProps {
  title: string;
  /** Unter der Überschrift: Anzahl und Aktionen der Liste. */
  header?: ReactNode;
  list: ReactNode;
  /** Ein Eintrag ist im Lesebereich geöffnet. */
  paneOpen: boolean;
  /** Link zurück zur Liste, nur in der schmalen Ansicht sichtbar. */
  backLink: ReactNode;
  /** Inhalt des Lesebereichs (die Kindroute). */
  children: ReactNode;
}

/**
 * Liste links, Lesebereich rechts (Variante D), für Posteingang und Meldungen. In der schmalen
 * Ansicht stehen Liste und Lesebereich nacheinander: Ist ein Eintrag geöffnet, zeigt sie nur den
 * Lesebereich mit einem Link zurück zur Liste.
 */
export function MasterDetail({ title, header, list, paneOpen, backLink, children }: MasterDetailProps) {
  const heading = usePageHeading(title);
  // Schließt sich der Lesebereich (etwa über „Zur Liste“), verschwindet der Fokus mit ihm.
  const wasOpen = useRef(paneOpen);
  useEffect(() => {
    if (wasOpen.current && !paneOpen && document.activeElement === document.body) {
      heading.current?.focus({ preventScroll: true });
    }
    wasOpen.current = paneOpen;
  }, [paneOpen, heading]);
  return (
    <div className="[overflow-wrap:anywhere] lg:grid lg:h-full lg:grid-cols-[minmax(21rem,25rem)_minmax(0,1fr)]">
      <section
        aria-labelledby="liste-titel"
        className={cn(
          "border-line bg-surface lg:flex lg:min-h-0 lg:flex-col lg:border-r",
          paneOpen ? "hidden lg:flex" : "block",
        )}
      >
        <div className="px-5 pt-5 pb-3">
          <h1 id="liste-titel" ref={heading} tabIndex={-1} className="font-bold text-2xl tracking-tight">
            {title}
          </h1>
          {header}
        </div>
        {/* `relative`: Unsichtbare Texte (sr-only) scrollen in ihrem Bereich mit, statt das Dokument zu verlängern. */}
        <div className="relative border-line border-t lg:min-h-0 lg:flex-1 lg:overflow-y-auto">{list}</div>
      </section>

      <section
        aria-label="Lesebereich"
        className={cn(
          "relative bg-canvas lg:block lg:min-h-0 lg:overflow-y-auto",
          paneOpen ? "block" : "hidden",
        )}
      >
        {paneOpen && <p className="px-5 pt-4 lg:hidden">{backLink}</p>}
        {children}
      </section>
    </div>
  );
}

/** Ob schon eine Überschrift des Lesebereichs zu sehen war, seit die Seite geladen wurde. */
let paneShownBefore = false;

/**
 * Überschrift des Lesebereichs; erhält beim Öffnen eines neuen Inhalts den Fokus, damit die
 * Tastatur dort weitermacht, auch wenn der angeklickte Link mit dem alten Inhalt verschwindet.
 * Nur ein Direktlink beim Laden der Seite lässt den Fokus am Anfang des Dokuments.
 */
export function PaneHeading({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  // biome-ignore lint/correctness/useExhaustiveDependencies: Fokus nur, wenn ein anderer Inhalt geöffnet wird.
  useEffect(() => {
    if (paneShownBefore || router.history.location.state.__TSR_index > 0) {
      ref.current?.focus({ preventScroll: true });
    }
    paneShownBefore = true;
  }, [id]);
  return (
    <h2 ref={ref} tabIndex={-1} className="font-bold text-2xl leading-tight tracking-tight">
      {children}
    </h2>
  );
}

/** Hinweis im leeren Lesebereich. */
export function EmptyPane({ children }: { children: ReactNode }) {
  return <p className="px-8 pt-10 text-ink-subtle">{children}</p>;
}
