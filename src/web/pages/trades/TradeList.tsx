import { Link, useSearch } from "@tanstack/react-router";
import { type ReactNode, useRef } from "react";
import type { TradeFilter, TradeListPage } from "../../../shared/trade-filter.ts";
import { QueryState } from "../../components/Page.tsx";
import { Pager, useFocusAfterPaging } from "../../components/Pager.tsx";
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
  const onNavigate = useFocusAfterPaging(page.seite, updating, () => table.current?.focus());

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
        label="Seiten der Trade-Tabelle"
        seite={page.seite}
        seiten={page.seiten}
        onNavigate={onNavigate}
      />
    </>
  );
}
