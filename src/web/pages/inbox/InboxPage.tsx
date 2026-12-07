import { Link, Outlet, useParams } from "@tanstack/react-router";
import { type PtrFilingSummary, personName } from "../../../shared/api.ts";
import { TRADE_TYPE_LABELS, type TradeType } from "../../../shared/trade-values.ts";
import { MasterDetail } from "../../components/MasterDetail.tsx";
import { QueryState } from "../../components/Page.tsx";
import { ListSummary, ReadMarker } from "../../components/ReadToggle.tsx";
import { usePtrFilings, useReadIds } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, formatDay, plural, tradeDirection } from "../../lib/format.ts";
import { FOLDERS, type Folder } from "./folders.ts";

/** Posteingang: „Neu“ zeigt nur ungelesene PTR-Meldungen, „Alle Meldungen“ alle mit Status. */
export function InboxPage() {
  const { ordner, ptrId } = useParams({ strict: false }) as { ordner: Folder; ptrId?: string };
  const filings = usePtrFilings();
  const read = useReadIds("ptr");
  const visible =
    filings.data && read.data
      ? filings.data.filter((f) => ordner === "alle" || !read.data.has(f.ptrId))
      : undefined;
  const unread = visible?.filter((f) => !read.data?.has(f.ptrId)).map((f) => f.ptrId) ?? [];

  return (
    <MasterDetail
      title={FOLDERS[ordner]}
      header={
        visible && (
          <ListSummary
            scope="ptr"
            count={visible.length}
            unread={unread}
            showUnread={ordner === "alle"}
            noun={["PTR-Meldung", "PTR-Meldungen"]}
          />
        )
      }
      list={
        <QueryState
          queries={[filings, read]}
          label="PTR-Meldungen werden geladen"
          render={() =>
            visible &&
            read.data && <FilingList filings={visible} folder={ordner} selected={ptrId} read={read.data} />
          }
        />
      }
      paneOpen={ptrId !== undefined}
      backLink={
        <Link
          to="/posteingang/$ordner"
          params={{ ordner }}
          className="text-accent underline underline-offset-3"
        >
          ← Zur Liste
        </Link>
      }
    >
      <Outlet />
    </MasterDetail>
  );
}

function FilingList({
  filings,
  folder,
  selected,
  read,
}: {
  filings: PtrFilingSummary[];
  folder: Folder;
  selected: string | undefined;
  read: Set<string>;
}) {
  if (filings.length === 0) {
    return (
      <p role="status" className="p-5 text-ink-muted">
        {folder === "neu"
          ? "Keine ungelesenen PTR-Meldungen."
          : "Noch keine PTR-Meldungen. Sie erscheinen nach dem ersten Abruf."}
      </p>
    );
  }
  const byDay = Map.groupBy(filings, (f) => f.disclosureDate);
  return (
    <div>
      {[...byDay].map(([day, dayFilings]) => (
        <section key={day} aria-labelledby={`tag-${day}`}>
          <h2
            id={`tag-${day}`}
            className="sticky top-0 z-10 border-line-subtle border-b bg-surface px-5 pt-2.5 pb-1.5 font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]"
          >
            Gemeldet am {formatDay(day)}
          </h2>
          <ul>
            {dayFilings.map((filing) => (
              <li key={filing.ptrId}>
                <FilingCard
                  filing={filing}
                  folder={folder}
                  selected={filing.ptrId === selected}
                  isRead={read.has(filing.ptrId)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FilingCard({
  filing,
  folder,
  selected,
  isRead,
}: {
  filing: PtrFilingSummary;
  folder: Folder;
  selected: boolean;
  isRead: boolean;
}) {
  // Der Link ist aktiv, solange die Meldung oder ein darin geöffneter Inhalt im Lesebereich steht.
  return (
    <Link
      to="/posteingang/$ordner/$ptrId"
      params={{ ordner: folder, ptrId: filing.ptrId }}
      activeProps={{ "aria-current": "true" }}
      className={cn(
        "mx-2 my-1 block rounded-md px-3.5 py-3 no-underline transition-colors hover:bg-surface-muted",
        selected && "bg-accent-soft shadow-[inset_3px_0_0_var(--color-accent)] hover:bg-accent-soft",
      )}
    >
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className={isRead ? "font-normal" : "font-bold"}>{personName(filing)}</span>
        <ReadMarker isRead={isRead} />
        {filing.bioguide === null && <UnassignedBadge />}
        <span className="text-ink-subtle text-sm">
          {chamberLabel[filing.chamber]}
          {filing.district ? ` · ${filing.district}` : ""}
        </span>
      </span>
      <span className="mt-0.5 block text-ink-muted text-sm">
        {plural(filing.tradeCount, "Trade", "Trades")}
      </span>
      <span className="mt-2 flex flex-wrap gap-1.5">
        {filing.preview.map((trade) => (
          <TradeChip key={trade.tradeId} type={trade.type} label={trade.symbol || trade.description || "?"} />
        ))}
        {filing.tradeCount > filing.preview.length && (
          <span className="text-ink-subtle text-sm">+{filing.tradeCount - filing.preview.length}</span>
        )}
      </span>
    </Link>
  );
}

export function TradeChip({ type, label = TRADE_TYPE_LABELS[type] }: { type: TradeType; label?: string }) {
  const direction = tradeDirection(type);
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-sm px-2 font-semibold text-sm",
        direction === "buy" && "bg-buy-soft text-buy",
        direction === "sell" && "bg-sell-soft text-sell",
        direction === "other" && "bg-line-subtle text-ink-muted",
      )}
    >
      <span aria-hidden="true">{direction === "buy" ? "▲ " : direction === "sell" ? "▼ " : ""}</span>
      <span className="sr-only">
        {direction === "buy" ? "Kauf " : direction === "sell" ? "Verkauf " : ""}
      </span>
      {label.length > 16 ? `${label.slice(0, 15)}…` : label}
    </span>
  );
}

/** Markierung eines Trades ohne zugeordnetes Profil. */
export function UnassignedBadge() {
  return (
    <span className="whitespace-nowrap rounded-sm bg-warn-soft px-2 font-semibold text-sm text-warn">
      nicht zugeordnet
    </span>
  );
}
