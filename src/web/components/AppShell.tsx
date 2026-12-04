import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useSavedFilters } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { StatusBar } from "./StatusBar.tsx";
import { Button } from "./ui/button.tsx";

/**
 * App-Hülle nach Variante D: linke Navigation ab 1024 px, darunter (Mobil, Reflow bei 400 % Zoom)
 * eine Kopfzeile mit aufklappbarer Navigation über dem Inhalt.
 */
export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navId = useId();

  // Nach einem Seitenwechsel ist das Menü der schmalen Ansicht wieder zu.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reagiert bewusst nur auf den Pfad.
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <a
        href="#inhalt"
        className="sr-only z-50 rounded-md bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Zum Inhalt springen
      </a>

      <header className="flex items-center justify-between border-line border-b bg-sidebar px-4 py-2.5 lg:hidden">
        <Brand />
        <Button aria-expanded={menuOpen} aria-controls={navId} onClick={() => setMenuOpen((open) => !open)}>
          Menü
        </Button>
      </header>

      <nav
        id={navId}
        aria-label="Hauptnavigation"
        className={cn(
          "border-line border-b bg-sidebar px-3 pt-3 pb-6 lg:sticky lg:top-0 lg:block lg:h-screen lg:overflow-y-auto lg:border-r lg:border-b-0 lg:pt-5",
          menuOpen ? "block" : "hidden",
        )}
      >
        <div className="hidden px-3 pb-4 lg:block">
          <Brand />
        </div>
        <NavSection title="Posteingang">
          <li>
            <Link to="/posteingang/$ordner" params={{ ordner: "neu" }} className={navLinkClass}>
              Neu
            </Link>
          </li>
          <li>
            <Link to="/posteingang/$ordner" params={{ ordner: "alle" }} className={navLinkClass}>
              Alle Meldungen
            </Link>
          </li>
        </NavSection>
        <NavSection title="Daten">
          <NavItem to="/meldungen">Meldungen</NavItem>
          <li>
            {/* Aktiv bei jedem Filterzustand der Tabelle. */}
            <Link to="/trades" activeOptions={{ includeSearch: false }} className={navLinkClass}>
              Trades
            </Link>
          </li>
          <NavItem to="/filter">Gespeicherte Filter</NavItem>
          <SavedFilterLinks />
          <NavItem to="/abgeordnete">Abgeordnete</NavItem>
          <NavItem to="/ausschuesse">Ausschüsse</NavItem>
        </NavSection>
      </nav>

      <main id="inhalt" className="min-w-0 lg:flex lg:h-screen lg:flex-col">
        <StatusBar />
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

function Brand() {
  return (
    <Link
      to="/posteingang/$ordner"
      params={{ ordner: "neu" }}
      className="font-bold text-lg tracking-tight no-underline"
    >
      Congresstracker
    </Link>
  );
}

function NavSection({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-3 first-of-type:mt-0 lg:mt-5">
      <h2
        id={headingId}
        className="mx-3 mb-1.5 font-semibold text-ink-subtle text-xs uppercase tracking-[0.08em]"
      >
        {title}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

type NavTarget = "/meldungen" | "/filter" | "/abgeordnete" | "/ausschuesse";

const navLinkClass =
  "mb-0.5 flex items-center justify-between gap-2 rounded-md px-3 py-2 font-medium text-ink-muted no-underline transition-colors hover:bg-sidebar-hover hover:text-ink data-[status=active]:bg-surface data-[status=active]:font-semibold data-[status=active]:text-accent-strong data-[status=active]:shadow-[inset_3px_0_0_var(--color-accent)]";

function NavItem({ to, children }: { to: NavTarget; children: ReactNode }) {
  return (
    <li>
      <Link to={to} className={navLinkClass}>
        {children}
      </Link>
    </li>
  );
}

/** Gespeicherte Filter öffnen die Trade-Tabelle mit ihrem Filterzustand. */
function SavedFilterLinks() {
  const filters = useSavedFilters();
  if (!filters.data?.length) return null;
  return (
    <li>
      <ul aria-label="Gespeicherte Filter" className="ml-3 border-line border-l pl-2">
        {filters.data.map((f) => (
          <li key={f.id}>
            <Link
              to="/trades"
              search={f.filter}
              activeOptions={{ exact: true, includeSearch: true }}
              className={cn(navLinkClass, "py-1.5 text-sm")}
            >
              {f.name}
            </Link>
          </li>
        ))}
      </ul>
    </li>
  );
}
