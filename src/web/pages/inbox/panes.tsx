import { Link, useCanGoBack, useParams, useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import type { PtrFiling, Trade } from "../../../shared/api.ts";
import { TRADE_FIELDS } from "../../../shared/trade-id.ts";
import { ErrorState, Loading } from "../../components/Page.tsx";
import { Button } from "../../components/ui/button.tsx";
import { usePtrFilings, useReadIds, useSetRead } from "../../lib/api.ts";
import { chamberLabel, formatDay, personName } from "../../lib/format.ts";
import type { Folder } from "./folders.ts";
import { TradeChip } from "./InboxPage.tsx";

type PaneParams = { ordner: Folder; ptrId: string; tradeId?: string };

/** Lädt die geöffnete PTR-Meldung aus dem Bestand des Posteingangs. */
function useOpenFiling(render: (filing: PtrFiling, params: PaneParams) => ReactNode) {
  const params = useParams({ strict: false }) as PaneParams;
  const filings = usePtrFilings();
  if (filings.isPending) return <Loading label="PTR-Meldung wird geladen" />;
  if (filings.isError) return <ErrorState error={filings.error} />;
  const filing = filings.data.find((f) => f.ptrId === params.ptrId);
  if (!filing) return <p role="status">Diese PTR-Meldung gibt es in der Lesekopie nicht.</p>;
  return render(filing, params);
}

/** Ob schon eine Überschrift des Lesebereichs zu sehen war, seit die Seite geladen wurde. */
let paneShownBefore = false;

/**
 * Überschrift des Lesebereichs; erhält beim Öffnen eines neuen Inhalts den Fokus, damit die
 * Tastatur dort weitermacht, auch wenn der angeklickte Link mit dem alten Inhalt verschwindet.
 * Nur ein Direktlink beim Laden der Seite lässt den Fokus am Anfang des Dokuments.
 */
function PaneHeading({ id, children }: { id: string; children: ReactNode }) {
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

export function EmptyPane() {
  return <p className="px-8 pt-10 text-ink-subtle">Eine PTR-Meldung aus der Liste öffnet sich hier.</p>;
}

export function FilingPane() {
  const content = useOpenFiling((filing, { ordner }) => (
    <article className="px-5 pt-5 pb-16 lg:px-8 lg:pt-8">
      <p className="font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]">
        PTR-Meldung · {chamberLabel[filing.chamber]}
      </p>
      <PaneHeading id={filing.ptrId}>{personName(filing)}</PaneHeading>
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
      <ReadToggle ptrId={filing.ptrId} />

      <div className="mt-6 overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
        <table className="w-full border-collapse">
          <caption className="sr-only">Trades dieser PTR-Meldung</caption>
          <thead>
            <tr className="border-line border-b bg-surface-muted text-left text-ink-subtle text-sm">
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                Wertpapier
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                Typ
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                Handelsdatum
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                Betrag
              </th>
              <th scope="col" className="px-3.5 py-2.5 font-semibold">
                Eigentümer
              </th>
            </tr>
          </thead>
          <tbody>
            {filing.trades.map((trade) => (
              <tr key={trade.tradeId} className="border-line-subtle border-b last:border-b-0">
                <td className="px-3.5 py-2.5">
                  <Link
                    to="/posteingang/$ordner/$ptrId/trade/$tradeId"
                    params={{ ordner, ptrId: filing.ptrId, tradeId: trade.tradeId }}
                    className="font-semibold text-accent underline underline-offset-3"
                  >
                    {trade.symbol || "ohne Symbol"}
                  </Link>
                  <span className="block text-ink-muted text-sm">{trade.assetDescription}</span>
                </td>
                <td className="px-3.5 py-2.5">
                  <TradeChip type={trade.type} label={trade.type ?? "–"} />
                </td>
                <td className="whitespace-nowrap px-3.5 py-2.5">{formatDay(trade.transactionDate)}</td>
                <td className="whitespace-nowrap px-3.5 py-2.5">{trade.amount ?? "–"}</td>
                <td className="px-3.5 py-2.5">{trade.owner || "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  ));
  return content;
}

/** Setzt oder entfernt „gelesen“ für die geöffnete PTR-Meldung. */
function ReadToggle({ ptrId }: { ptrId: string }) {
  const read = useReadIds("ptr");
  const setRead = useSetRead("ptr");
  if (!read.data) return null;
  const isRead = read.data.has(ptrId);
  return (
    <p className="mt-4 flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={() => setRead.mutate({ ids: [ptrId], gelesen: !isRead })}>
        {isRead ? "Als ungelesen markieren" : "Als gelesen markieren"}
      </Button>
      <span role="status" className="text-ink-subtle text-sm">
        {isRead ? "Gelesen" : "Ungelesen"}
      </span>
      {setRead.isError && (
        <span role="alert" className="text-danger text-sm">
          Nicht gespeichert: {setRead.error.message}
        </span>
      )}
    </p>
  );
}

const FIELD_LABELS: Record<(typeof TRADE_FIELDS)["house"][number], string> = {
  symbol: "Symbol",
  senateID: "Politiker-ID",
  disclosureDate: "Meldedatum",
  transactionDate: "Handelsdatum",
  firstName: "Vorname",
  lastName: "Nachname",
  office: "Büro",
  district: "Distrikt",
  owner: "Eigentümer",
  assetDescription: "Wertpapier",
  assetType: "Asset-Typ",
  type: "Typ",
  amount: "Betrag",
  capitalGainsOver200USD: "Kursgewinn über 200 USD",
  comment: "Kommentar",
};

export function TradePane() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const content = useOpenFiling((filing, { ordner, tradeId }) => {
    const trade = filing.trades.find((t) => t.tradeId === tradeId);
    return (
      <article className="px-5 pt-5 pb-16 lg:px-8 lg:pt-6">
        <nav aria-label="Pfad im Lesebereich" className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          {canGoBack && (
            <Button size="sm" onClick={() => router.history.back()}>
              ← Zurück
            </Button>
          )}
          <Link
            to="/posteingang/$ordner/$ptrId"
            params={{ ordner, ptrId: filing.ptrId }}
            className="text-accent underline underline-offset-3"
          >
            PTR-Meldung {personName(filing)}
          </Link>
        </nav>
        {trade ? (
          <TradeDetails trade={trade} />
        ) : (
          <p role="status">Diesen Trade gibt es in der Meldung nicht.</p>
        )}
      </article>
    );
  });
  return content;
}

function TradeDetails({ trade }: { trade: Trade }) {
  return (
    <>
      <p className="font-semibold text-ink-subtle text-xs uppercase tracking-[0.07em]">
        Trade · {chamberLabel[trade.chamber]}
      </p>
      <PaneHeading id={trade.tradeId}>
        {trade.symbol || "ohne Symbol"} · {trade.assetDescription ?? "–"}
      </PaneHeading>
      <dl className="mt-5 grid grid-cols-1 rounded-lg border border-line bg-surface px-5 py-1.5 shadow-card sm:grid-cols-[minmax(10rem,16rem)_1fr]">
        {TRADE_FIELDS[trade.chamber].map((field) => (
          <div key={field} className="contents">
            <dt className="border-line-subtle pt-2 text-ink-muted sm:border-b sm:py-2">
              {FIELD_LABELS[field]} <code className="font-mono text-ink-subtle text-xs">{field}</code>
            </dt>
            <dd className="border-line-subtle border-b pb-2 [overflow-wrap:anywhere] sm:py-2">
              {trade[field] || "–"}
            </dd>
          </div>
        ))}
        <dt className="pt-2 text-ink-muted sm:py-2">Trade-ID</dt>
        <dd className="pb-2 font-mono text-sm sm:py-2">{trade.tradeId}</dd>
      </dl>
    </>
  );
}
