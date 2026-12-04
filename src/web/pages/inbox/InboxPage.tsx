import { Link, Outlet, useParams } from "@tanstack/react-router";
import type { PtrFiling } from "../../../shared/api.ts";
import { ErrorState, Loading, usePageHeading } from "../../components/Page.tsx";
import { usePtrFilings } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, formatDay, personName, plural, tradeDirection } from "../../lib/format.ts";
import { FOLDERS, type Folder } from "./folders.ts";

/**
 * Posteingang nach Variante D: Liste der PTR-Meldungen nach Meldetag, daneben der Lesebereich.
 * In der schmalen Ansicht stehen Liste und Lesebereich nacheinander: Ist eine Meldung geöffnet,
 * zeigt sie nur den Lesebereich mit einem Link zurück zur Liste.
 */
export function InboxPage() {
  const { ordner, ptrId } = useParams({ strict: false }) as { ordner: Folder; ptrId?: string };
  const heading = usePageHeading(FOLDERS[ordner]);
  const filings = usePtrFilings();

  return (
    <div className="lg:grid lg:h-full lg:grid-cols-[minmax(21rem,25rem)_minmax(0,1fr)]">
      <section
        aria-labelledby="posteingang-titel"
        className={cn(
          "border-line bg-surface lg:flex lg:min-h-0 lg:flex-col lg:border-r",
          ptrId ? "hidden lg:flex" : "block",
        )}
      >
        <div className="px-5 pt-5 pb-3">
          <h1
            id="posteingang-titel"
            ref={heading}
            tabIndex={-1}
            className="font-bold text-2xl tracking-tight"
          >
            {FOLDERS[ordner]}
          </h1>
          {filings.data && (
            <p className="text-ink-subtle text-sm">
              {plural(filings.data.length, "PTR-Meldung", "PTR-Meldungen")}
            </p>
          )}
        </div>
        <div className="border-line border-t lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          {filings.isPending && (
            <div className="p-5">
              <Loading label="PTR-Meldungen werden geladen" />
            </div>
          )}
          {filings.isError && (
            <div className="p-5">
              <ErrorState error={filings.error} />
            </div>
          )}
          {filings.data && <FilingList filings={filings.data} folder={ordner} selected={ptrId} />}
        </div>
      </section>

      <section
        aria-label="Lesebereich"
        className={cn("bg-canvas lg:block lg:min-h-0 lg:overflow-y-auto", ptrId ? "block" : "hidden")}
      >
        {ptrId && (
          <p className="px-5 pt-4 lg:hidden">
            <Link
              to="/posteingang/$ordner"
              params={{ ordner }}
              className="text-accent underline underline-offset-3"
            >
              ← Zur Liste
            </Link>
          </p>
        )}
        <Outlet />
      </section>
    </div>
  );
}

function FilingList({
  filings,
  folder,
  selected,
}: {
  filings: PtrFiling[];
  folder: Folder;
  selected: string | undefined;
}) {
  if (filings.length === 0) {
    return (
      <p role="status" className="p-5 text-ink-muted">
        Noch keine PTR-Meldungen. Sie erscheinen nach dem ersten Abruf.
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
                <FilingCard filing={filing} folder={folder} selected={filing.ptrId === selected} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function FilingCard({ filing, folder, selected }: { filing: PtrFiling; folder: Folder; selected: boolean }) {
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
        <span className="font-semibold">{personName(filing)}</span>
        <span className="text-ink-subtle text-sm">
          {chamberLabel[filing.chamber]}
          {filing.district ? ` · ${filing.district}` : ""}
        </span>
      </span>
      <span className="mt-0.5 block text-ink-muted text-sm">
        {plural(filing.trades.length, "Trade", "Trades")}
      </span>
      <span className="mt-2 flex flex-wrap gap-1.5">
        {filing.trades.slice(0, 6).map((trade) => (
          <TradeChip
            key={trade.tradeId}
            type={trade.type}
            label={trade.symbol || trade.assetDescription || "?"}
          />
        ))}
        {filing.trades.length > 6 && (
          <span className="text-ink-subtle text-sm">+{filing.trades.length - 6}</span>
        )}
      </span>
    </Link>
  );
}

export function TradeChip({ type, label }: { type: string | null; label: string }) {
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
