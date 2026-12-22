import { Link, Outlet, useParams, useSearch } from "@tanstack/react-router";
import { useRef } from "react";
import {
  type InboxFolder,
  type InboxPage as InboxPageData,
  type PtrFilingSummary,
  personName,
} from "../../../shared/api.ts";
import { TRADE_TYPE_LABELS, type TradeType, tradeDirection } from "../../../shared/trade-values.ts";
import { MasterDetail } from "../../components/MasterDetail.tsx";
import { QueryState } from "../../components/Page.tsx";
import { Pager, useFocusAfterPaging } from "../../components/Pager.tsx";
import { ListSummary, ReadMarker } from "../../components/ReadToggle.tsx";
import { useInbox, useMarkInboxRead, useReadIds } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, formatDay, plural } from "../../lib/format.ts";
import { FOLDER_TITLES } from "./folders.ts";

/** Posteingang: „Neu“ zeigt nur ungelesene PTR-Meldungen, „Alle Meldungen“ alle mit Status; seitenweise. */
export function InboxPage() {
  const { ordner, ptrId } = useParams({ strict: false }) as { ordner: InboxFolder; ptrId?: string };
  const { seite } = useSearch({ from: "/posteingang/$ordner" });
  const inbox = useInbox(ordner, { ...(seite !== undefined && { seite }) });
  const read = useReadIds("ptr");
  const markAll = useMarkInboxRead();

  return (
    <MasterDetail
      title={FOLDER_TITLES[ordner]}
      header={
        inbox.data && (
          <ListSummary
            count={inbox.data.meldungen}
            unread={inbox.data.ungelesen}
            showUnread={ordner === "alle"}
            noun={["PTR-Meldung", "PTR-Meldungen"]}
            onMarkAll={() => inbox.data && markAll.mutate({ stand: inbox.data.stand })}
            markAll={markAll}
          />
        )
      }
      list={
        <QueryState
          queries={[inbox, read]}
          label="PTR-Meldungen werden geladen"
          render={() =>
            inbox.data &&
            read.data && (
              <FilingList
                page={inbox.data}
                updating={inbox.isPlaceholderData}
                folder={ordner}
                selected={ptrId}
                read={read.data}
              />
            )
          }
        />
      }
      paneOpen={ptrId !== undefined}
      backLink={
        <Link
          to="/posteingang/$ordner"
          params={{ ordner }}
          search={true}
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
  page,
  updating,
  folder,
  selected,
  read,
}: {
  page: InboxPageData;
  /** Die angezeigte Seite ist noch die vorige. */
  updating: boolean;
  folder: InboxFolder;
  selected: string | undefined;
  read: Set<string>;
}) {
  const list = useRef<HTMLElement>(null);
  const onNavigate = useFocusAfterPaging(page.seite, updating, () => {
    list.current?.scrollIntoView({ block: "start" });
    list.current?.focus({ preventScroll: true });
  });
  if (page.meldungen === 0) {
    return (
      <p role="status" className="p-5 text-ink-muted">
        {folder === "neu"
          ? "Keine ungelesenen PTR-Meldungen."
          : "Noch keine PTR-Meldungen. Sie erscheinen nach dem ersten Abruf."}
      </p>
    );
  }
  // Eben gelesene verschwinden sofort aus „Neu“, nicht erst mit der nächsten Antwort des Servers.
  const visible = page.eintraege.filter((f) => folder === "alle" || !read.has(f.ptrId));
  const byDay = Map.groupBy(visible, (f) => f.disclosureDate);
  return (
    <section
      ref={list}
      tabIndex={-1}
      aria-label="PTR-Meldungen"
      aria-busy={updating}
      className={cn(updating && "opacity-60")}
    >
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
      <div className="px-5 pb-5">
        <Pager
          label="Seiten des Posteingangs"
          seite={page.seite}
          seiten={page.seiten}
          onNavigate={onNavigate}
        />
      </div>
    </section>
  );
}

function FilingCard({
  filing,
  folder,
  selected,
  isRead,
}: {
  filing: PtrFilingSummary;
  folder: InboxFolder;
  selected: boolean;
  isRead: boolean;
}) {
  // Der Link ist aktiv, solange die Meldung oder ein darin geöffneter Inhalt im Lesebereich steht.
  return (
    <Link
      to="/posteingang/$ordner/$ptrId"
      params={{ ordner: folder, ptrId: filing.ptrId }}
      search={true}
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
