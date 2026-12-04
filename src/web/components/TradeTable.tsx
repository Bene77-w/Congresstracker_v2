import { Link } from "@tanstack/react-router";
import type { Trade } from "../../shared/api.ts";
import { formatDay, personName } from "../lib/format.ts";
import { TradeChip } from "../pages/inbox/InboxPage.tsx";

const cell = "px-3.5 py-2.5";

/** Trades als Tabelle, neueste zuerst; jeder führt zu seiner Ansicht im Posteingang. */
export function TradeTable({
  trades,
  caption,
  empty,
  withPerson = false,
}: {
  trades: Trade[];
  caption: string;
  empty: string;
  withPerson?: boolean;
}) {
  const columns = [
    "Meldedatum",
    ...(withPerson ? ["Person"] : []),
    "Wertpapier",
    "Typ",
    "Handelsdatum",
    "Betrag",
  ];
  return (
    <section
      aria-label={caption}
      className="mt-6 overflow-x-auto rounded-lg border border-line bg-surface shadow-card"
    >
      <table className="w-full border-collapse">
        <caption className="px-3.5 pt-3 pb-2 text-left font-semibold text-lg">{caption}</caption>
        {trades.length > 0 && (
          <thead>
            <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
              {columns.map((label) => (
                <th key={label} scope="col" className={`${cell} font-semibold`}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {trades.length === 0 && (
            <tr>
              <td className={`${cell} text-ink-muted`}>{empty}</td>
            </tr>
          )}
          {trades.map((trade) => (
            <tr key={trade.tradeId} className="border-line-subtle border-b last:border-b-0">
              <td className={`${cell} whitespace-nowrap`}>{formatDay(trade.disclosureDate)}</td>
              {withPerson && (
                <td className={cell}>
                  {trade.bioguide ? (
                    <Link
                      to="/abgeordnete/$bioguide"
                      params={{ bioguide: trade.bioguide }}
                      className="text-accent underline underline-offset-3"
                    >
                      {personName(trade)}
                    </Link>
                  ) : (
                    personName(trade)
                  )}
                </td>
              )}
              <td className={cell}>
                <Link
                  to="/posteingang/$ordner/$ptrId/trade/$tradeId"
                  params={{ ordner: "alle", ptrId: trade.ptrId, tradeId: trade.tradeId }}
                  className="font-semibold text-accent underline underline-offset-3"
                >
                  {trade.symbol || "ohne Symbol"}
                </Link>
                <span className="block text-ink-muted text-sm">{trade.assetDescription}</span>
              </td>
              <td className={cell}>
                <TradeChip type={trade.type} label={trade.type ?? "–"} />
              </td>
              <td className={`${cell} whitespace-nowrap`}>{formatDay(trade.transactionDate)}</td>
              <td className={`${cell} whitespace-nowrap`}>{trade.amount ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
