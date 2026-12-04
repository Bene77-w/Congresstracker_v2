import { Link, useParams } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { PtrFiling } from "../../../shared/api.ts";
import { EmptyPane, PaneHeading } from "../../components/MasterDetail.tsx";
import { ErrorState, Loading } from "../../components/Page.tsx";
import { ReadToggle } from "../../components/ReadToggle.tsx";
import { type TradeColumn, TradeTable } from "../../components/TradeTable.tsx";
import { usePtrFilings } from "../../lib/api.ts";
import { chamberLabel, formatDay, personName } from "../../lib/format.ts";
import { UnassignedBadge } from "./InboxPage.tsx";

/** Spalten der Trades einer PTR-Meldung, auch auf der Trade-Seite. */
export const FILING_COLUMNS: TradeColumn[] = ["wertpapier", "typ", "handelsdatum", "betrag", "eigentuemer"];

/** Lädt die geöffnete PTR-Meldung aus dem Bestand des Posteingangs. */
function useOpenFiling(render: (filing: PtrFiling) => ReactNode) {
  const { ptrId } = useParams({ strict: false }) as { ptrId: string };
  const filings = usePtrFilings();
  if (filings.isPending) return <Loading label="PTR-Meldung wird geladen" />;
  if (filings.isError) return <ErrorState error={filings.error} />;
  const filing = filings.data.find((f) => f.ptrId === ptrId);
  if (!filing) return <p role="status">Diese PTR-Meldung gibt es in der Lesekopie nicht.</p>;
  return render(filing);
}

export function EmptyInboxPane() {
  return <EmptyPane>Eine PTR-Meldung aus der Liste öffnet sich hier.</EmptyPane>;
}

export function FilingPane() {
  const content = useOpenFiling((filing) => (
    <article className="px-5 pt-5 pb-16 lg:px-8 lg:pt-8">
      <p className="font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]">
        PTR-Meldung · {chamberLabel[filing.chamber]}
      </p>
      <PaneHeading id={filing.ptrId}>{personName(filing)}</PaneHeading>
      <p className="mt-1">
        {filing.bioguide ? (
          <Link
            to="/abgeordnete/$bioguide"
            params={{ bioguide: filing.bioguide }}
            className="text-accent underline underline-offset-3"
          >
            Profil von {personName(filing)}
          </Link>
        ) : (
          <UnassignedBadge />
        )}
      </p>
      <p className="mt-1 text-ink-muted">
        Gemeldet am {formatDay(filing.disclosureDate)}
        {filing.district ? ` · ${filing.district}` : ""} ·{" "}
        <a
          href={filing.link}
          target="_blank"
          rel="noopener noreferrer"
          className="text-accent underline underline-offset-3"
        >
          Meldung als PDF<span aria-hidden="true"> ↗</span>
          <span className="sr-only"> (öffnet in neuem Tab)</span>
        </a>
      </p>
      <ReadToggle scope="ptr" id={filing.ptrId} />

      <TradeTable
        trades={filing.trades}
        caption="Trades dieser PTR-Meldung"
        empty="Keine Trades."
        columns={FILING_COLUMNS}
        hideCaption
      />
    </article>
  ));
  return content;
}
