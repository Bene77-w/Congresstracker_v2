import { Link } from "@tanstack/react-router";
import { createColumnHelper, tableFeatures, useTable } from "@tanstack/react-table";
import { type Grouping, groupTrades, type TradeRow } from "../../../shared/trade-filter.ts";
import { cn } from "../../lib/cn.ts";
import { chamberLabel, formatDay, plural } from "../../lib/format.ts";
import { TradeChip, UnassignedBadge } from "../inbox/InboxPage.tsx";

const features = tableFeatures({});
const column = createColumnHelper<typeof features, TradeRow>();
const link = "font-semibold text-accent underline underline-offset-3";

// Spalten der Trade-Tabelle; weitere (etwa Rendite, #34) kommen hier hinzu.
const columns = column.columns([
  column.accessor((r) => r.trade.disclosureDate, {
    id: "meldedatum",
    header: "Meldedatum",
    cell: (info) => formatDay(info.getValue()),
  }),
  column.accessor("person", {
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
        <Link
          to="/posteingang/$ordner/$ptrId/trade/$tradeId"
          params={{ ordner: "alle", ptrId: r.trade.ptrId, tradeId: r.trade.tradeId }}
          className={link}
        >
          {r.trade.symbol || "ohne Symbol"}
        </Link>
        <span className="block text-ink-muted text-sm">{r.trade.assetDescription}</span>
      </>
    ),
  }),
  column.accessor((r) => r.trade.type, {
    id: "typ",
    header: "Typ",
    cell: (info) => <TradeChip type={info.getValue()} label={info.getValue() ?? "–"} />,
  }),
  column.accessor((r) => r.trade.transactionDate, {
    id: "handelsdatum",
    header: "Handelsdatum",
    cell: (info) => formatDay(info.getValue()),
  }),
  column.accessor((r) => r.trade.amount ?? "–", { id: "betrag", header: "Betrag" }),
]);

const groupLabel = (by: Grouping, { person, trade }: TradeRow) => {
  if (by === "person") return person;
  if (by === "meldung") return `${person} · Meldung vom ${formatDay(trade.disclosureDate)}`;
  return [trade.symbol, trade.assetDescription].filter(Boolean).join(" · ") || "ohne Angabe";
};

const cell = "px-3 py-2 align-top";
// Daten und Typ brechen nicht um; der übrige Text darf, damit die Tabelle ab 1280 px ohne Scrollen passt.
const NO_WRAP = new Set(["meldedatum", "typ", "handelsdatum"]);

/** Die Trade-Tabelle, flach oder je Gruppe ein eigener Abschnitt mit Überschrift. */
export function TradeTable({ rows, grouping }: { rows: TradeRow[]; grouping: Grouping | undefined }) {
  const table = useTable({ features, columns, data: rows, getRowId: (r) => r.trade.tradeId });
  const tableRows = table.getRowModel().rows;
  const groups = grouping ? groupTrades(tableRows, grouping, (row) => row.original) : [tableRows];

  return (
    // `relative`: Unsichtbare Texte (sr-only) in der Tabelle scrollen mit, statt die Seite zu verbreitern.
    <div className="relative mt-4 overflow-x-auto rounded-lg border border-line bg-surface shadow-card">
      <table className="w-full border-collapse">
        <caption className="sr-only">Trades</caption>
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
        {groups.map((group) => (
          <tbody key={group[0]?.id}>
            {grouping && group[0] && (
              <tr className="border-line border-b bg-accent-soft">
                <th scope="rowgroup" colSpan={columns.length} className={`${cell} text-left font-semibold`}>
                  {groupLabel(grouping, group[0].original)}
                  <span className="ml-2 font-normal text-ink-muted text-sm">
                    {plural(group.length, "Trade", "Trades")}
                  </span>
                </th>
              </tr>
            )}
            {group.map((row) => (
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
