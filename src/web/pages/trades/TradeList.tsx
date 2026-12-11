import { Link, useSearch } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import type { PageQuery, TradeFilter, TradeListPage } from "../../../shared/trade-filter.ts";
import { QueryState } from "../../components/Page.tsx";
import { useTradeList } from "../../lib/api.ts";
import { type TradeColumn, TradeTable } from "./TradeTable.tsx";

/**
 * Alle Trades (gelesene wie neue) zu einem festen Filter, etwa einer Person oder einem Ausschuss,
 * seitenweise; die Seite steht in der URL der aktuellen Route. Weiter filtern lässt sich unter „Trades“.
 */
export function FixedTradeList({
  filter,
  caption,
  empty,
  hidden,
}: {
  filter: Omit<TradeFilter, "status">;
  caption: string;
  empty: string;
  hidden?: readonly TradeColumn[] | undefined;
}) {
  const { seite } = useSearch({ strict: false });
  const fixed: TradeFilter = { status: "alle", ...filter };
  const list = useTradeList({ ...fixed, ...(seite !== undefined && { seite }) });
  return (
    <section aria-label={caption} className="mt-6">
      <QueryState
        queries={[list]}
        label="Trades werden geladen"
        render={() =>
          list.data && (
            <>
              <TradeList
                page={list.data}
                updating={list.isPlaceholderData}
                empty={<p>{empty}</p>}
                caption={caption}
                hidden={hidden}
              />
              {list.data.trades > 0 && (
                <p className="mt-3 text-sm">
                  <Link to="/trades" search={fixed} className="text-accent underline underline-offset-3">
                    Unter „Trades“ weiter filtern
                  </Link>
                </p>
              )}
            </>
          )
        }
      />
    </section>
  );
}

/**
 * Eine Seite der Trade-Liste mit Blättern; die Seite steht in der URL der aktuellen Route. Nach dem
 * Blättern liegt der Fokus auf der Tabelle, sobald die angesteuerte Seite da ist.
 */
export function TradeList({
  page,
  updating,
  empty,
  caption,
  hidden,
  committeeLabel = (code) => code,
}: {
  page: TradeListPage;
  /** Die angezeigte Seite gehört noch zum vorigen Filter oder zur vorigen Seite. */
  updating: boolean;
  /** Anzeige ohne Trades. */
  empty: ReactNode;
  caption?: string;
  hidden?: readonly TradeColumn[] | undefined;
  /** Name eines Ausschusses, nur für die Gruppierung nach Ausschuss nötig. */
  committeeLabel?: (code: string) => string;
}) {
  const table = useRef<HTMLTableElement>(null);
  const focusOnPage = useRef<number | null>(null);
  useEffect(() => {
    if (updating || focusOnPage.current !== page.seite) return;
    focusOnPage.current = null;
    table.current?.focus();
  }, [page.seite, updating]);

  if (page.trades === 0)
    return (
      <div className="mt-4 rounded-lg border border-line bg-surface p-6 text-ink-muted shadow-card">
        {caption && <h2 className="mb-1 font-semibold text-ink text-lg">{caption}</h2>}
        {empty}
      </div>
    );
  return (
    <>
      <TradeTable
        ref={table}
        sections={page.gruppen}
        grouping={page.gruppe}
        busy={updating}
        committeeLabel={committeeLabel}
        caption={caption}
        hidden={hidden}
      />
      <Pager
        seite={page.seite}
        seiten={page.seiten}
        onNavigate={(seite) => {
          focusOnPage.current = seite;
        }}
      />
    </>
  );
}

/** Blättern in der Trade-Liste der aktuellen Route; die erste Seite fehlt in der URL. */
function Pager({
  seite,
  seiten,
  onNavigate,
}: {
  seite: number;
  seiten: number;
  /** Blättern in diesem Tab (nicht in einem neuen) auf Seite `seite`. */
  onNavigate: (seite: number) => void;
}) {
  if (seiten < 2) return null;
  const to = (n: number, label: string, rel?: string) => (
    <Link
      to="."
      search={(prev: PageQuery) => ({ ...prev, seite: n > 1 ? n : undefined })}
      rel={rel}
      onClick={(e) => {
        if (e.button === 0 && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) onNavigate(n);
      }}
      className="inline-flex min-h-6 items-center rounded-md border border-control-line bg-surface px-2.5 py-1 text-accent text-sm underline-offset-3 hover:underline"
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Seiten der Trade-Tabelle" className="mt-4 flex flex-wrap items-center gap-2">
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
