import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { type Ref, useMemo } from "react";
import {
  type Grouping,
  NO_VALUE,
  type TradeListSection,
  type TradeRow,
} from "../../../shared/trade-filter.ts";
import { amountLabel } from "../../../shared/trade-values.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, formatDay, formatPercent, plural } from "../../lib/format.ts";
import { TradeChip, UnassignedBadge } from "../inbox/InboxPage.tsx";

const features = tableFeatures({});
const column = createColumnHelper<typeof features, TradeRow>();
const link = "font-semibold text-accent underline underline-offset-3";

// Spalten der Trade-Tabelle.
const columns = column.columns([
  column.accessor((r) => r.trade.disclosureDate, {
    id: "meldedatum",
    header: "Meldedatum",
    cell: (info) => formatDay(info.getValue()),
  }),
  column.accessor((r) => r.person, {
    id: "person",
    header: "Person",
    cell: ({ row: { original: r } }) =>
      r.trade.bioguide ? (
        <Link to="/abgeordnete/$bioguide" params={{ bioguide: r.trade.bioguide }} className={link}>
          {r.person}
        </Link>
      ) : (
        <span className="flex flex-wrap items-center gap-x-2">
          {r.person} <UnassignedBadge />
        </span>
      ),
  }),
  column.accessor((r) => (r.trade.bioguide ? r.party : "–"), { id: "partei", header: "Partei" }),
  column.accessor((r) => chamberLabel[r.trade.chamber], { id: "kammer", header: "Kammer" }),
  column.accessor((r) => r.trade.symbol, {
    id: "wertpapier",
    header: "Wertpapier",
    cell: ({ row: { original: r } }) => (
      <>
        <Link to="/trades/$tradeId" params={{ tradeId: r.trade.tradeId }} className={link}>
          {r.trade.symbol || "ohne Symbol"}
        </Link>
        <span className="block text-ink-muted text-sm">{r.trade.description}</span>
      </>
    ),
  }),
  column.accessor((r) => r.trade.type, {
    id: "typ",
    header: "Typ",
    cell: (info) => <TradeChip type={info.getValue()} />,
  }),
  column.accessor((r) => r.trade.transactionDate, {
    id: "handelsdatum",
    header: "Handelsdatum",
    cell: (info) => formatDay(info.getValue()),
  }),
  column.accessor((r) => amountLabel(r.trade.amount), { id: "betrag", header: "Betrag" }),
  // Rendite bis zum letzten Kurs nach den Regeln der Trade-Seite, als reine Anzeige; leer, wenn keine
  // berechenbar ist.
  column.accessor((r) => r.returns?.stock ?? null, {
    id: "rendite",
    header: "Rendite",
    cell: ({ row: { original: r } }) =>
      r.returns && (
        <>
          <span className="whitespace-nowrap tabular-nums">{formatPercent(r.returns.stock)}</span>
          <span className="block text-ink-muted text-sm">
            S&amp;P 500{" "}
            <span className="whitespace-nowrap tabular-nums">{formatPercent(r.returns.index)}</span>
          </span>
        </>
      ),
  }),
]);

function groupLabel(
  by: Grouping,
  key: string,
  { person, trade }: TradeRow,
  committeeLabel: (code: string) => string,
) {
  if (by === "person") return person;
  if (by === "meldung") return `${person} · Meldung vom ${formatDay(trade.disclosureDate)}`;
  if (by === "sektor") return key;
  if (by === "ausschuss") return key === NO_VALUE ? "ohne Ausschuss am Handelsdatum" : committeeLabel(key);
  return [trade.symbol, trade.description].filter(Boolean).join(" · ") || NO_VALUE;
}

export type TradeColumn =
  | "meldedatum"
  | "person"
  | "partei"
  | "kammer"
  | "wertpapier"
  | "typ"
  | "handelsdatum"
  | "betrag"
  | "rendite";

const NO_COLUMNS: readonly TradeColumn[] = [];
const cell = "px-2 py-2 align-top";
// Daten und Typ brechen nicht um; der übrige Text darf, damit die Tabelle ab 1280 px ohne Scrollen passt.
const NO_WRAP = new Set(["meldedatum", "typ", "handelsdatum"]);

/**
 * Eine Seite der Trade-Tabelle, flach oder je Gruppe ein eigener Abschnitt mit Überschrift. Nach
 * Ausschuss steht ein Trade in jedem Ausschuss der Person am Handelsdatum, auch mehrmals auf einer Seite.
 */
export function TradeTable({
  ref,
  sections,
  grouping,
  busy,
  committeeLabel,
  caption,
  hidden = NO_COLUMNS,
}: {
  ref?: Ref<HTMLTableElement>;
  sections: TradeListSection[];
  /** Gruppierung der Abschnitte (aus derselben Antwort), `null` flach. */
  grouping: Grouping | null;
  /** Die Seite wird gerade ersetzt. */
  busy: boolean;
  committeeLabel: (code: string) => string;
  /** Sichtbare Beschriftung; ohne heißt die Tabelle nur für Screenreader „Trades“. */
  caption?: string | undefined;
  /** Ausgeblendete Spalten, etwa die Person auf ihrem Profil. */
  hidden?: readonly TradeColumn[] | undefined;
}) {
  const visible = useMemo(() => columns.filter((c) => !hidden.includes(c.id as TradeColumn)), [hidden]);
  // Jeder Trade einmal als Zeile von TanStack Table; die Abschnitte verweisen über die ID darauf.
  const data = useMemo(
    () => [...new Map(sections.flatMap((s) => s.zeilen).map((r) => [r.trade.tradeId, r])).values()],
    [sections],
  );
  const table = useTable({ features, columns: visible, data, getRowId: (r) => r.trade.tradeId });
  const rowsById = new Map(table.getRowModel().rows.map((row) => [row.id, row]));
  const groups = sections.map(({ schluessel, trades, zeilen }) => ({
    key: schluessel ?? "",
    trades,
    items: zeilen.flatMap((r) => rowsById.get(r.trade.tradeId) ?? []),
  }));

  return (
    // `relative`: Unsichtbare Texte (sr-only) in der Tabelle scrollen mit, statt die Seite zu verbreitern.
    <div className="relative mt-4 overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
      <table
        ref={ref}
        tabIndex={-1}
        aria-busy={busy}
        className={cn("w-full border-collapse", busy && "opacity-60")}
      >
        <caption className={caption ? "px-2 pt-3 pb-2 text-left font-semibold text-lg" : "sr-only"}>
          {caption ?? "Trades"}
        </caption>
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr
              key={headerGroup.id}
              className="border-line border-b bg-surface-muted text-left text-ink-subtle text-sm"
            >
              {headerGroup.headers.map((header) => (
                <th key={header.id} scope="col" className={`${cell} whitespace-nowrap font-semibold`}>
                  <table.FlexRender header={header} />
                </th>
              ))}
            </tr>
          ))}
        </thead>
        {groups.map(({ key, trades, items }) => (
          <tbody key={key}>
            {grouping && items[0] && (
              <tr className="border-line border-b bg-accent-soft">
                <th scope="rowgroup" colSpan={visible.length} className={`${cell} text-left font-semibold`}>
                  {groupLabel(grouping, key, items[0].original, committeeLabel)}
                  <span className="ml-2 font-normal text-ink-muted text-sm">
                    {plural(trades, "Trade", "Trades")}
                  </span>
                </th>
              </tr>
            )}
            {items.map((row) => (
              <tr key={row.id} className="border-line-subtle border-b last:border-b-0">
                {row.getAllCells().map((c) => (
                  <td key={c.id} className={cn(cell, NO_WRAP.has(c.column.id) && "whitespace-nowrap")}>
                    <table.FlexRender cell={c} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
