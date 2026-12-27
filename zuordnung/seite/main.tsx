import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRouter,
  Link,
  RouterProvider,
  useNavigate,
  useSearch,
} from "@tanstack/react-router";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { cn } from "../../src/web/lib/cn.ts";
import { SCHRITTE, type Schritt, schritte, TITEL } from "./ablauf.ts";
import { Fehler, Kopf } from "./bausteine.tsx";
import { useKongresse, useStand } from "./daten.ts";
import { Eingabe } from "./schritte/Eingabe.tsx";
import { Freigabe } from "./schritte/Freigabe.tsx";
import { Modellvergleich } from "./schritte/Modellvergleich.tsx";
import { Musterloesung } from "./schritte/Musterloesung.tsx";
import { Zuordnung } from "./schritte/Zuordnung.tsx";
import "./styles.css";

/** Alles, was man sieht, steht in der Adresse. */
export interface Suche {
  kongress?: number;
  schritt?: Schritt;
  /** Geöffneter Ausschuss in Musterlösung und Freigabe. */
  code?: string;
  filter?: string;
  /** Suchtext der Freigabe. */
  suche?: string;
  /** Im Modellvergleich nur Fälle zeigen, in denen ein Modell abweicht. */
  abweichung?: true;
}

const rootRoute = createRootRoute({
  component: App,
  notFoundComponent: App,
  validateSearch: (s: Record<string, unknown>): Suche => ({
    ...(/^\d{3}$/.test(String(s.kongress)) && { kongress: Number(s.kongress) }),
    ...(SCHRITTE.includes(s.schritt as Schritt) && { schritt: s.schritt as Schritt }),
    ...(typeof s.code === "string" && { code: s.code }),
    ...(typeof s.filter === "string" && { filter: s.filter }),
    ...(s.suche !== undefined && s.suche !== "" && { suche: String(s.suche) }),
    ...(s.abweichung === true && { abweichung: true }),
  }),
});
const router = createRouter({ routeTree: rootRoute });
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function App() {
  const suche = useSearch({ strict: false }) as Suche;
  const navigate = useNavigate();
  const kongresse = useKongresse();
  const kongress = suche.kongress ?? kongresse.data?.[0];
  const { data: stand, error } = useStand(kongress);
  const liste = schritte(stand);
  const schritt = suche.schritt ?? SCHRITTE.find((s) => !liste[s].fertig) ?? "freigabe";
  const { gesperrt } = liste[schritt];
  useEffect(() => {
    document.title = `${TITEL[schritt]} · Zuordnung`;
  }, [schritt]);

  const laedt = kongresse.isPending || (kongress !== undefined && !stand && !error);
  return (
    <div className="flex min-h-dvh flex-col [overflow-wrap:anywhere] lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-line border-b bg-sidebar px-4 py-2 lg:px-5">
        <span className="font-bold text-lg">Zuordnung</span>
        {!!kongresse.data?.length && (
          <label className="flex items-center gap-2">
            Kongress
            <select
              value={kongress}
              onChange={(e) => navigate({ to: "/", search: { kongress: Number(e.target.value) } })}
              className="rounded-md border border-control-line bg-surface px-2 py-1"
            >
              {[...new Set([...(kongress ? [kongress] : []), ...kongresse.data])].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        )}
      </header>
      <div className="flex-1 lg:grid lg:min-h-0 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav
          aria-label="Schritte"
          className="border-line border-b bg-sidebar px-2.5 py-2 lg:border-r lg:border-b-0 lg:py-3"
        >
          <ol className="flex flex-wrap gap-1 lg:block lg:space-y-1">
            {SCHRITTE.map((s, i) => (
              <li key={s}>
                <Link
                  to="/"
                  search={{ ...(kongress && { kongress }), schritt: s }}
                  aria-current={s === schritt ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-ink-muted hover:bg-sidebar-hover lg:items-start lg:py-2",
                    s === schritt && "bg-surface text-accent-strong hover:bg-surface",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border-[1.5px] border-current font-bold text-sm",
                      liste[s].fertig && "border-buy bg-buy text-on-accent",
                    )}
                  >
                    {liste[s].fertig ? "✓" : i + 1}
                  </span>
                  <span className={cn("lg:block", s !== schritt && "sr-only lg:not-sr-only")}>
                    <span className="block font-semibold">{TITEL[s]}</span>
                    <span className="hidden text-ink-subtle text-sm lg:block">{liste[s].text}</span>
                    {liste[s].fertig && <span className="sr-only">, erledigt</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </nav>
        <main className="flex min-w-0 flex-col lg:min-h-0">
          {error || kongresse.error ? (
            <div className="p-6">
              <Fehler von={[error, kongresse.error]} />
            </div>
          ) : laedt ? (
            <p role="status" className="p-6 text-ink-muted">
              Lädt …
            </p>
          ) : schritt === "eingabe" || !stand ? (
            <Eingabe stand={stand} />
          ) : gesperrt ? (
            <Kopf titel={TITEL[schritt]} satz={gesperrt} />
          ) : schritt === "muster" ? (
            <Musterloesung key={stand.kongress} stand={stand} code={suche.code} />
          ) : schritt === "vergleich" ? (
            <Modellvergleich key={stand.kongress} stand={stand} nurAbweichung={!!suche.abweichung} />
          ) : schritt === "zuordnung" ? (
            <Zuordnung stand={stand} />
          ) : (
            <Freigabe key={stand.kongress} stand={stand} {...suche} />
          )}
        </main>
      </div>
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Element #root fehlt in index.html");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
