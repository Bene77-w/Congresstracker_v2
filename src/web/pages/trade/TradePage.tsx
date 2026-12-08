import { Link, useParams } from "@tanstack/react-router";
import { personName, type Trade, type TradeDetail } from "../../../shared/api.ts";
import { isoDate } from "../../../shared/dates.ts";
import { INDEX_SYMBOL, type PricePoint, type ReturnSpan } from "../../../shared/prices.ts";
import {
  ASSET_TYPE_LABELS,
  amountLabel,
  OWNER_LABELS,
  TRADE_TYPE_LABELS,
} from "../../../shared/trade-values.ts";
import { ClassificationList } from "../../components/ClassificationList.tsx";
import { CorrectionNote } from "../../components/CorrectionNote.tsx";
import { ErrorState, Loading, Page } from "../../components/Page.tsx";
import { PriceChart } from "../../components/PriceChart.tsx";
import { TradeTable } from "../../components/TradeTable.tsx";
import { useSourceLabel, useTrade } from "../../lib/api.ts";
import { cn } from "../../lib/cn.ts";
import {
  chamberLabel,
  formatDay,
  formatPercent,
  formatPoints,
  roleLabel,
  sideLabel,
} from "../../lib/format.ts";
import { UnassignedBadge } from "../inbox/InboxPage.tsx";
import { FILING_COLUMNS } from "../inbox/panes.tsx";

/** Trade-Seite: alle Felder mit Originaltexten der Quelle, PDF-Meldung, Kurschart mit Rendite und die übrigen Trades der PTR-Meldung. */
export function TradePage() {
  const { tradeId } = useParams({ from: "/trades/$tradeId" });
  const detail = useTrade(tradeId);
  if (detail.isPending)
    return (
      <Page title="Trade">
        <Loading label="Trade wird geladen" />
      </Page>
    );
  if (detail.isError)
    return (
      <Page title="Trade">
        <ErrorState error={detail.error} />
      </Page>
    );
  return <TradeView detail={detail.data} />;
}

const card = "rounded-lg border border-line bg-surface shadow-card";
const cell = "px-2 py-2 sm:px-3.5 sm:py-2.5";
const link = "text-accent underline underline-offset-3";

function TradeView({ detail }: { detail: TradeDetail }) {
  const { trade, otherTrades } = detail;
  const name = personName(trade);
  return (
    <Page title={`${trade.symbol || "ohne Symbol"} · ${trade.description ?? "–"}`}>
      <p className="-mt-2 mb-6 flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-muted">
        <span>Trade · {chamberLabel[trade.chamber]} ·</span>
        {trade.bioguide ? (
          <Link to="/abgeordnete/$bioguide" params={{ bioguide: trade.bioguide }} className={link}>
            {name}
          </Link>
        ) : (
          <>
            {name} <UnassignedBadge />
          </>
        )}
        <span>· Gemeldet am {formatDay(trade.disclosureDate)} ·</span>
        <a href={trade.link} target="_blank" rel="noopener noreferrer" className={link}>
          Meldung als PDF<span aria-hidden="true"> ↗</span>
          <span className="sr-only"> (öffnet in neuem Tab)</span>
        </a>
        <span>·</span>
        <Link
          to="/posteingang/$ordner/$ptrId"
          params={{ ordner: "alle", ptrId: trade.ptrId }}
          className={link}
        >
          PTR-Meldung im Posteingang
        </Link>
      </p>

      <section aria-labelledby="kurs" className={`${card} px-3 py-4 sm:px-5`}>
        <h2 id="kurs" className="mb-3 font-semibold text-lg">
          Kurs und Rendite
        </h2>
        <Prices detail={detail} />
      </section>

      <section aria-labelledby="ausschuesse" className={`${card} mt-6 px-5 py-4`}>
        <h2 id="ausschuesse" className="font-semibold text-lg">
          Ausschüsse und Rollen am Handelsdatum
        </h2>
        <Memberships detail={detail} />
      </section>

      {trade.symbol?.trim() && (
        <section aria-labelledby="wertpapier" className={`${card} mt-6 px-5 py-4`}>
          <h2 id="wertpapier" className="font-semibold text-lg">
            Wertpapier
          </h2>
          <p className="mt-1">
            <Link to="/wertpapiere/$symbol" params={{ symbol: trade.symbol }} className={link}>
              Wertpapier-Seite von {trade.symbol}
            </Link>{" "}
            <span className="text-ink-muted">mit Klassifikationsverlauf und allen Trades</span>
          </p>
          {detail.classification ? (
            <>
              <h3 className="mt-3 font-semibold">Klassifikation am Handelsdatum</h3>
              <ClassificationList
                value={detail.classification}
                fields={["sector", "industry", "sicCode", "sicDescription"]}
              />
            </>
          ) : (
            <p className="mt-2 text-ink-muted">Für dieses Wertpapier liegt keine Klassifikation vor.</p>
          )}
        </section>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="felder" className={`${card} px-5 py-4`}>
          <h2 id="felder" className="font-semibold text-lg">
            Alle Felder
          </h2>
          <dl className="mt-2 grid grid-cols-1 sm:grid-cols-[minmax(10rem,14rem)_1fr]">
            {tradeFields(trade).map(({ label, value, original }) => (
              <div key={label} className="contents">
                <dt className="border-line-subtle pt-2 text-ink-muted sm:border-b sm:py-2">{label}</dt>
                <dd className="wrap-anywhere border-line-subtle border-b pb-2 sm:py-2">
                  {value}
                  {original !== undefined && (
                    <span className="block text-ink-muted text-sm">
                      laut Quelle: {original === null ? "leer" : <q>{original}</q>}
                    </span>
                  )}
                </dd>
              </div>
            ))}
            <dt className="pt-2 text-ink-muted sm:py-2">Trade-ID</dt>
            <dd className="pb-2 font-mono text-sm sm:py-2">{trade.tradeId}</dd>
          </dl>
        </section>

        <section aria-labelledby="weitere" className="min-w-0">
          <h2 id="weitere" className="font-semibold text-lg">
            Weitere Trades dieser PTR-Meldung
          </h2>
          {otherTrades.length > 0 ? (
            <TradeTable
              trades={otherTrades}
              caption="Weitere Trades dieser PTR-Meldung"
              empty=""
              columns={FILING_COLUMNS}
              hideCaption
            />
          ) : (
            <p className="mt-2 text-ink-muted">Die PTR-Meldung enthält nur diesen Trade.</p>
          )}
        </section>
      </div>
    </Page>
  );
}

/** Mitgliedschaften der Person am Handelsdatum; ein Unterausschuss steht eingerückt unter seinem Ausschuss. */
function Memberships({ detail: { trade, mitgliedschaften } }: { detail: TradeDetail }) {
  if (!trade.bioguide)
    return (
      <p className="mt-1 text-ink-muted">Ohne zugeordnetes Profil sind keine Mitgliedschaften bekannt.</p>
    );
  if (mitgliedschaften.length === 0)
    return (
      <p className="mt-1 text-ink-muted">
        {isoDate.safeParse(trade.transactionDate).success
          ? `Am Handelsdatum (${formatDay(trade.transactionDate)}) in keinem Ausschuss.`
          : "Ohne gültiges Handelsdatum lassen sich keine Ausschüsse zuordnen."}
      </p>
    );
  return (
    <ul className="mt-2 grid gap-1.5">
      {mitgliedschaften.map(({ committee, seat, korrektur }) => {
        const sub = committee.oberausschuss !== null;
        return (
          <li key={committee.code} className={cn(sub && "pl-4")}>
            <Link to="/ausschuesse/$code" params={{ code: committee.code }} className={link}>
              {committee.name}
            </Link>
            <span className="text-ink-muted">
              {" "}
              · {roleLabel(seat, sub)}
              {seat.title ? ` („${seat.title}“)` : ""}, {sideLabel[seat.side]}
              {seat.rank ? `, Rang ${seat.rank}` : ""}
            </span>
            {korrektur && (
              <span className="ml-2">
                <CorrectionNote korrektur={korrektur} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Prices({ detail: { trade, noPriceReason, prices } }: { detail: TradeDetail }) {
  const priceSource = useSourceLabel("kurse");
  if (!prices) return <p className="text-ink-muted">{noPriceReason}</p>;
  if (prices.stock.length === 0)
    return (
      <p className="text-ink-muted">
        Für {prices.symbol} liefert {priceSource} keine Kurse.
      </p>
    );
  const { returns } = prices;
  // Der Chart beginnt 90 Tage vor dem Handelstag, damit der Zeitraum ab dem Trade lesbar bleibt.
  // Ohne Startkurs (Handelstag vor der Reihe oder kein Datum) zeigt er die ganze Reihe.
  const baseDate = returns?.startDate ?? (prices.stock[0] as PricePoint).date;
  const chartFrom = returns
    ? new Date(Date.parse(`${baseDate}T00:00:00Z`) - 90 * 86_400_000).toISOString().slice(0, 10)
    : "";
  const symbol = prices.symbol === trade.symbol ? prices.symbol : `${prices.symbol} (früher ${trade.symbol})`;
  return (
    <>
      <PriceChart
        symbol={prices.symbol}
        stock={prices.stock.filter((p) => p.date >= chartFrom)}
        index={prices.index.filter((p) => p.date >= chartFrom)}
        baseDate={baseDate}
        markers={[
          { label: "Handelsdatum", date: trade.transactionDate ?? "" },
          { label: "Meldedatum", date: trade.disclosureDate ?? "" },
        ]}
      />
      {returns ? (
        // Schmal (320 px) passt die Tabelle nicht in die Breite; der Bereich scrollt waagrecht und ist
        // deshalb per Tastatur erreichbar (WCAG 2.1.1, axe „scrollable-region-focusable“).
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollbarer Bereich muss fokussierbar sein.
        <section aria-labelledby="rendite" tabIndex={0} className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-sm sm:text-base">
            <caption id="rendite" className="pb-2 text-left font-semibold">
              Rendite ab Schlusskurs vom {formatDay(returns.startDate)}
            </caption>
            <thead>
              <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
                {["Zeitraum", symbol, `S&P 500 (${INDEX_SYMBOL})`, "Differenz"].map((label) => (
                  <th key={label} scope="col" className={`${cell} font-semibold`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {returns.horizons.map(({ days, span }) => (
                <ReturnRow key={days} label={`${days} Tage`} span={span} />
              ))}
              <ReturnRow label="Bis zum letzten Kurs" span={returns.untilLatest} />
            </tbody>
          </table>
        </section>
      ) : (
        <p className="mt-4 text-ink-muted">
          Für den Handelstag gibt es keinen Kurs (Kurse liegen ab {formatDay(prices.stock[0]?.date ?? null)}{" "}
          vor).
        </p>
      )}
    </>
  );
}

function ReturnRow({ label, span }: { label: string; span: ReturnSpan | null }) {
  return (
    <tr className="border-line-subtle border-b last:border-b-0">
      <th scope="row" className={`${cell} text-left font-normal`}>
        {label}
        <span className="block text-ink-subtle text-sm">
          {span ? `bis ${formatDay(span.endDate)}` : "noch nicht erreicht"}
        </span>
      </th>
      <td className={cell}>{span ? formatPercent(span.stock) : "–"}</td>
      <td className={cell}>{span ? formatPercent(span.index) : "–"}</td>
      <td className={cell}>{span ? formatPoints(span.difference) : "–"}</td>
    </tr>
  );
}

/** Felder der Trade-Seite: einheitlicher Wert und, wo die Quelle ihn anders schreibt, ihr Originaltext. */
function tradeFields(trade: Trade): { label: string; value: string; original?: string | null }[] {
  const yesNo = (value: boolean | null) => (value === null ? "–" : value ? "ja" : "nein");
  return [
    { label: "Symbol", value: trade.symbol ?? "–" },
    { label: "Wertpapier", value: trade.description ?? "–" },
    { label: "Wertpapierart", value: ASSET_TYPE_LABELS[trade.assetType], original: trade.original.assetType },
    { label: "Typ", value: TRADE_TYPE_LABELS[trade.type], original: trade.original.type },
    { label: "Betrag", value: amountLabel(trade.amount), original: trade.original.amount },
    {
      label: "Eigentümer",
      value: trade.owner ? OWNER_LABELS[trade.owner] : "ohne Angabe",
      original: trade.original.owner,
    },
    { label: "Meldedatum", value: formatDay(trade.disclosureDate) },
    { label: "Handelsdatum", value: formatDay(trade.transactionDate) },
    { label: "Name laut Quelle", value: trade.name ?? "–" },
    { label: "Politiker-ID", value: trade.politicianId ?? "–" },
    { label: "Wahlkreis", value: trade.district ?? "–" },
    { label: "Kapitalertrag über 200 $", value: yesNo(trade.capitalGainsOver200) },
    { label: "Kommentar", value: trade.comment ?? "–" },
  ];
}
