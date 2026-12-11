import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { personName, type Trade } from "../../shared/api.ts";
import { amountLabel, OWNER_LABELS } from "../../shared/trade-values.ts";
import { cn } from "../lib/cn.ts";
import { formatDay } from "../lib/format.ts";
import { TradeChip } from "../pages/inbox/InboxPage.tsx";

const cell = "px-3.5 py-2.5";
const link = "text-accent underline underline-offset-3";

const COLUMNS = {
  meldedatum: { label: "Meldedatum", nowrap: true, render: (t: Trade) => formatDay(t.disclosureDate) },
  person: {
    label: "Person",
    nowrap: false,
    render: (t: Trade) =>
      t.bioguide ? (
        <Link to="/abgeordnete/$bioguide" params={{ bioguide: t.bioguide }} className={link}>
          {personName(t)}
        </Link>
      ) : (
        personName(t)
      ),
  },
  wertpapier: {
    label: "Wertpapier",
    nowrap: false,
    render: (t: Trade) => <Security trade={t} linkSecurity />,
  },
  // Auf der Wertpapier-Seite selbst: ohne Link auf dieselbe Seite.
  symbol: { label: "Symbol", nowrap: false, render: (t: Trade) => <Security trade={t} /> },
  typ: {
    label: "Typ",
    nowrap: false,
    render: (t: Trade) => <TradeChip type={t.type} />,
  },
  handelsdatum: { label: "Handelsdatum", nowrap: true, render: (t: Trade) => formatDay(t.transactionDate) },
  betrag: { label: "Betrag", nowrap: true, render: (t: Trade) => amountLabel(t.amount) },
  eigentuemer: {
    label: "Eigentümer",
    nowrap: false,
    render: (t: Trade) => (t.owner ? OWNER_LABELS[t.owner] : "–"),
  },
} satisfies Record<string, { label: string; nowrap: boolean; render: (t: Trade) => ReactNode }>;

export type TradeColumn = keyof typeof COLUMNS;

/** Symbol mit Link zur Trade-Seite, darunter die Bezeichnung, auf Wunsch mit Link zur Wertpapier-Seite. */
export function Security({ trade: t, linkSecurity = false }: { trade: Trade; linkSecurity?: boolean }) {
  return (
    <>
      <Link to="/trades/$tradeId" params={{ tradeId: t.tradeId }} className={`font-semibold ${link}`}>
        {t.symbol || "ohne Symbol"}
      </Link>
      {linkSecurity && t.symbol?.trim() ? (
        // Zwei Links übereinander: Mindesthöhe 24 px je Ziel (WCAG 2.5.8).
        <Link
          to="/wertpapiere/$symbol"
          params={{ symbol: t.symbol }}
          className="mt-1 flex min-h-6 items-center text-ink-muted text-sm underline underline-offset-3"
        >
          {t.description || t.symbol}
          <span className="sr-only"> (Wertpapier-Seite)</span>
        </Link>
      ) : (
        <span className="block text-ink-muted text-sm">{t.description}</span>
      )}
    </>
  );
}

/** Trades als einfache Tabelle in gegebener Reihenfolge; jeder führt zu seiner Trade-Seite. */
export function TradeTable({
  trades,
  caption,
  empty,
  columns,
  hideCaption = false,
}: {
  trades: Trade[];
  caption: string;
  empty: string;
  columns: TradeColumn[];
  /** Die Beschriftung nur für Screenreader, wenn eine Überschrift sie schon sichtbar trägt. */
  hideCaption?: boolean;
}) {
  // `relative`: Unsichtbare Texte (`sr-only`, absolut positioniert) bleiben im scrollbaren Bereich,
  // statt die Seite in der schmalen Ansicht seitlich zu verbreitern.
  return (
    <div className="relative mt-6 overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
      <table className="w-full border-collapse">
        <caption className={hideCaption ? "sr-only" : "px-3.5 pt-3 pb-2 text-left font-semibold text-lg"}>
          {caption}
        </caption>
        {trades.length > 0 && (
          <thead>
            <tr className="border-line border-y bg-surface-muted text-left text-ink-subtle text-sm">
              {columns.map((key) => (
                <th key={key} scope="col" className={`${cell} font-semibold`}>
                  {COLUMNS[key].label}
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
              {columns.map((key) => (
                <td key={key} className={cn(cell, COLUMNS[key].nowrap && "whitespace-nowrap")}>
                  {COLUMNS[key].render(trade)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
