import { describe, expect, test } from "vitest";
import type { Trade } from "./api.ts";
import {
  facetCounts,
  filterTrades,
  groupTrades,
  NOT_ASSIGNED,
  parseTradeFilter,
  type TradeFilter,
  type TradeRow,
  tradeFilterSchema,
} from "./trade-filter.ts";

const trade = (id: string, fields: Partial<Trade>): Trade => ({
  tradeId: id,
  ptrId: `ptr-${id}`,
  chamber: "house",
  link: `https://example.org/${id}.pdf`,
  bioguide: "X000001",
  symbol: "ACME",
  senateID: "X000001",
  disclosureDate: "2026-11-20",
  transactionDate: "2026-11-02",
  firstName: "Erika",
  lastName: "Muster",
  office: "Erika Muster",
  district: "XX01",
  owner: "",
  assetDescription: "Acme Corp",
  assetType: "Stock",
  type: "Purchase",
  amount: "$1,001 - $15,000",
  capitalGainsOver200USD: "False",
  comment: "",
  ...fields,
});
const row = (id: string, fields: Partial<Trade>, extra: Partial<TradeRow> = {}): TradeRow => ({
  trade: trade(id, fields),
  person: "Erika Muster",
  party: "Democrat",
  unread: true,
  ...extra,
});

const rows = [
  row("a", { disclosureDate: "2026-12-01", transactionDate: "2026-11-10" }),
  row("b", {
    disclosureDate: "2026-12-01",
    type: "Sale (Full)",
    amount: "$15,001 - $50,000",
    symbol: "GLBX",
  }),
  row(
    "c",
    { chamber: "senate", bioguide: "Y000002", amount: "$50,001 - $100,000", transactionDate: "unbekannt" },
    { person: "Max Beispiel", party: "Republican", unread: false },
  ),
  row("d", { bioguide: null, symbol: "", amount: null }, { person: "Lena Probe", party: NOT_ASSIGNED }),
];
const ids = (list: TradeRow[]) => list.map((r) => r.trade.tradeId);

describe("Filter der Trade-Tabelle", () => {
  test("zeigt ohne Angabe nur neue Trades, mit Status „alle“ den ganzen Bestand", () => {
    expect(ids(filterTrades(rows, {}))).toEqual(["a", "b", "d"]);
    expect(ids(filterTrades(rows, { status: "alle" }))).toEqual(["a", "b", "c", "d"]);
  });

  test("verknüpft Werte einer Facette mit „oder“ und Facetten mit „und“", () => {
    const filter: TradeFilter = { status: "alle", kammer: ["house"], typ: ["Purchase", "Sale (Full)"] };
    expect(ids(filterTrades(rows, filter))).toEqual(["a", "b", "d"]);
    expect(ids(filterTrades(rows, { ...filter, betrag: ["$15,001 - $50,000"] }))).toEqual(["b"]);
  });

  test("macht Trades „nicht zugeordnet“ und ohne Betrag über eigene Werte filterbar", () => {
    expect(ids(filterTrades(rows, { partei: [NOT_ASSIGNED] }))).toEqual(["d"]);
    expect(ids(filterTrades(rows, { betrag: ["ohne Angabe"] }))).toEqual(["d"]);
  });

  test("filtert den Zeitraum nach Melde- oder Handelsdatum, Grenzen eingeschlossen", () => {
    expect(ids(filterTrades(rows, { status: "alle", von: "2026-12-01" }))).toEqual(["a", "b"]);
    expect(ids(filterTrades(rows, { status: "alle", bis: "2026-11-20" }))).toEqual(["c", "d"]);
    // Ein Handelsdatum, das kein Datum ist, liegt in keinem Zeitraum.
    expect(
      ids(filterTrades(rows, { status: "alle", datum: "handel", von: "2026-11-02", bis: "2026-11-02" })),
    ).toEqual(["b", "d"]);
  });
});

describe("Zähler der Facetten", () => {
  test("zählen je Facette die Trades, die zu den übrigen Filtern passen, mit allen Werten des Bestands", () => {
    const { status, facets } = facetCounts(rows, { kammer: ["house"], typ: ["Purchase"] });
    expect(status).toEqual({ neu: 2, alle: 2 });
    // Die eigene Auswahl zählt nicht: Senate bleibt wählbar, der Senats-Trade ist aber nicht neu.
    expect(facets.kammer).toEqual([
      ["house", 2],
      ["senate", 0],
    ]);
    expect(facets.typ).toEqual([
      ["Purchase", 2],
      ["Sale (Full)", 1],
    ]);
    expect(facets.partei).toEqual([
      ["Democrat", 1],
      ["Republican", 0],
      [NOT_ASSIGNED, 1],
    ]);
  });

  test("führen gewählte Werte auch dann, wenn der Bestand sie nicht enthält", () => {
    expect(facetCounts(rows, { typ: ["Exchange"] }).facets.typ).toEqual([
      ["Exchange", 0],
      ["Purchase", 2],
      ["Sale (Full)", 1],
    ]);
  });

  test("ordnen Betragsklassen nach ihrer Untergrenze, ohne Angabe zuletzt", () => {
    expect(facetCounts(rows, { status: "alle" }).facets.betrag.map(([value]) => value)).toEqual([
      "$1,001 - $15,000",
      "$15,001 - $50,000",
      "$50,001 - $100,000",
      "ohne Angabe",
    ]);
  });
});

describe("Gruppierung", () => {
  test("gruppiert nach Person, Wertpapier oder PTR-Meldung in der Reihenfolge des ersten Trades", () => {
    const byPerson = groupTrades(rows, "person", (r) => r);
    expect(byPerson.map(ids)).toEqual([["a", "b"], ["c"], ["d"]]);
    const bySecurity = groupTrades(rows, "wertpapier", (r) => r);
    expect(bySecurity.map(ids)).toEqual([["a", "c"], ["b"], ["d"]]);
    expect(groupTrades(rows, "meldung", (r) => r).map(ids)).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });
});

describe("Filterzustand", () => {
  test("lässt ungültige Angaben einer URL weg und behält den Rest", () => {
    expect(
      parseTradeFilter({ kammer: ["house", "mond"], typ: ["Purchase"], von: "2026-02-30", gruppe: "sektor" }),
    ).toEqual({ typ: ["Purchase"] });
    expect(parseTradeFilter({ status: "neu", datum: "melde", partei: [] })).toEqual({});
  });

  test("ordnet die Schlüssel immer gleich, damit derselbe Zustand dieselbe URL ergibt", () => {
    const filter = parseTradeFilter({ gruppe: "person", typ: ["Purchase"], status: "alle" });
    expect(Object.keys(filter)).toEqual(["status", "typ", "gruppe"]);
  });

  test("lehnt beim Speichern unbekannte Schlüssel ab", () => {
    expect(tradeFilterSchema.safeParse({ typ: ["Purchase"], sonstwas: 1 }).success).toBe(false);
  });
});
