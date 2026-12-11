import { useParams } from "@tanstack/react-router";
import type { SecurityDetail } from "../../../shared/api.ts";
import {
  CLASSIFICATION_FIELDS,
  type Classification,
  type ClassificationChange,
} from "../../../shared/classification.ts";
import { ASSET_TYPE_LABELS, tradeDirection } from "../../../shared/trade-values.ts";
import {
  CLASSIFICATION_LABELS,
  ClassificationList,
  formatClassification,
} from "../../components/ClassificationList.tsx";
import { ErrorState, Loading, Page } from "../../components/Page.tsx";
import { PriceChart } from "../../components/PriceChart.tsx";
import { TradeTable } from "../../components/TradeTable.tsx";
import { useSecurity, useSourceLabel } from "../../lib/api.ts";
import { formatDay, plural } from "../../lib/format.ts";

/** Wertpapier-Seite: Klassifikation mit ihren Änderungen, Kurschart seit 2025 mit allen Trades, Liste der Trades. */
export function SecurityPage() {
  const { symbol } = useParams({ from: "/wertpapiere/$symbol" });
  const detail = useSecurity(symbol);
  if (detail.isPending)
    return (
      <Page title={symbol}>
        <Loading label="Wertpapier wird geladen" />
      </Page>
    );
  if (detail.isError)
    return (
      <Page title={symbol}>
        <ErrorState error={detail.error} />
      </Page>
    );
  return <SecurityView detail={detail.data} />;
}

const card = "rounded-lg border border-line bg-surface shadow-card";
const DIRECTION_LABELS = { buy: "Kauf", sell: "Verkauf", other: "Sonstiger Trade" } as const;

function SecurityView({ detail }: { detail: SecurityDetail }) {
  const { symbol, fetchedSymbol, classification, trades } = detail;
  const description = trades.find((t) => t.description)?.description;
  const assetTypes = [...new Set(trades.map((t) => ASSET_TYPE_LABELS[t.assetType]))].join(", ") || "–";
  const current = classification.at(-1);
  const sectorSource = useSourceLabel("sektor");
  const priceSource = useSourceLabel("kurse");
  return (
    <Page title={description ? `${symbol} · ${description}` : symbol}>
      <p className="-mt-2 mb-6 text-ink-muted">
        Wertpapier · {plural(trades.length, "Trade", "Trades")} seit 2025
        {fetchedSymbol !== symbol && ` · Kurse und Klassifikation von ${fetchedSymbol} (Tickerwechsel)`}
      </p>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-labelledby="klassifikation" className={`${card} px-5 py-4`}>
          <h2 id="klassifikation" className="font-semibold text-lg">
            Klassifikation
          </h2>
          {current ? (
            <>
              <p className="mt-1 text-ink-muted text-sm">Stand seit {formatDay(current.seit.slice(0, 10))}</p>
              <ClassificationList
                value={current.wert}
                extra={
                  <>
                    <dt className="pt-2 text-ink-muted sm:py-2">
                      Wertpapierart <span className="text-ink-subtle text-xs">laut Trades</span>
                    </dt>
                    <dd className="pb-2 sm:py-2">{assetTypes}</dd>
                  </>
                }
              />
            </>
          ) : (
            <p className="mt-2 text-ink-muted">
              Für {fetchedSymbol} liefert {sectorSource} keine Klassifikation. Wertpapierart laut Trades:{" "}
              {assetTypes}.
            </p>
          )}
        </section>

        <section aria-labelledby="aenderungen" className={`${card} px-5 py-4`}>
          <h2 id="aenderungen" className="font-semibold text-lg">
            Änderungen der Klassifikation
          </h2>
          <Changes history={classification} />
        </section>
      </div>

      <section aria-labelledby="kurs" className={`${card} mt-6 px-3 py-4 sm:px-5`}>
        <h2 id="kurs" className="mb-3 font-semibold text-lg">
          Kurs seit 2025
        </h2>
        {detail.stock.length > 0 ? (
          <PriceChart
            symbol={fetchedSymbol}
            stock={detail.stock}
            index={detail.index}
            baseDate={(detail.stock[0] as { date: string }).date}
            markers={[...trades]
              .filter((t) => t.transactionDate)
              .sort((a, b) => (a.transactionDate as string).localeCompare(b.transactionDate as string))
              .map((t) => ({
                label: DIRECTION_LABELS[tradeDirection(t.type)],
                date: t.transactionDate as string,
              }))}
          />
        ) : (
          <p className="text-ink-muted">
            Für {fetchedSymbol} liefert {priceSource} keine Kurse.
          </p>
        )}
      </section>

      <section aria-labelledby="trades" className="mt-6">
        <h2 id="trades" className="font-semibold text-lg">
          Trades
        </h2>
        <TradeTable
          trades={trades}
          caption="Trades dieses Wertpapiers"
          empty=""
          columns={["meldedatum", "person", "symbol", "typ", "handelsdatum", "betrag"]}
          hideCaption
        />
      </section>
    </Page>
  );
}

/** Verlauf neueste zuerst: je Abruf die geänderten Felder mit altem und neuem Wert. */
function Changes({ history }: { history: ClassificationChange[] }) {
  if (history.length === 0) return <p className="mt-2 text-ink-muted">Noch kein Abruf.</p>;
  const changedFields = (before: Classification, after: Classification) =>
    CLASSIFICATION_FIELDS.filter((field) => before[field] !== after[field]);
  return (
    <ol className="mt-2">
      {history
        .map((change, i) => ({ change, before: history[i - 1]?.wert }))
        .reverse()
        .map(({ change, before }) => (
          <li key={change.seit} className="border-line-subtle border-b py-2 last:border-b-0">
            <p className="font-semibold">{formatDay(change.seit.slice(0, 10))}</p>
            {before ? (
              <ul className="text-sm">
                {changedFields(before, change.wert).map((field) => (
                  <li key={field}>
                    {CLASSIFICATION_LABELS[field]}: {formatClassification(before[field])} →{" "}
                    {formatClassification(change.wert[field])}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-muted text-sm">Erster Abruf. Er gilt auch für frühere Trades.</p>
            )}
          </li>
        ))}
    </ol>
  );
}
