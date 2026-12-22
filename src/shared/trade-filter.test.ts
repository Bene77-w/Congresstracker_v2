import { describe, expect, test } from "vitest";
import type { Trade } from "./api.ts";
import { PAGE_SIZE, parsePageQuery } from "./paging.ts";
import { fakeNeutralTrade } from "./testing.ts";
import {
  facetCounts,
  filterTrades,
  type Grouping,
  groupTrades,
  NO_VALUE,
  NOT_ASSIGNED,
  parseTradeFilter,
  parseTradeListQuery,
  readSearchParams,
  type TradeFilter,
  type TradeRow,
  tradeFilterSchema,
  tradeListPage,
  tradeListSearch,
} from "./trade-filter.ts";

const row = (id: string, fields: Partial<Trade>, extra: Partial<TradeRow> = {}): TradeRow => ({
  trade: fakeNeutralTrade(id, fields),
  person: "Erika Muster",
  party: "Democrat",
  unread: true,
  committees: [],
  sector: null,
  returns: null,
  ...extra,
});

const rows = [
  row(
    "a",
    { disclosureDate: "2026-12-01", transactionDate: "2026-11-10" },
    { committees: ["119:HSAG", "119:HSAG15"], sector: "Industrials" },
  ),
  row(
    "b",
    {
      disclosureDate: "2026-12-01",
      type: "verkauf",
      amount: { von: 15001, bis: 50000 },
      symbol: "GLBX",
    },
    { committees: ["119:HSAG"] },
  ),
  row(
    "c",
    {
      chamber: "senate",
      bioguide: "Y000002",
      amount: { von: 50001, bis: 100000 },
      transactionDate: "unbekannt",
    },
    { person: "Max Beispiel", party: "Republican", unread: false, sector: "Industrials" },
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
    const filter: TradeFilter = { status: "alle", kammer: ["house"], typ: ["kauf", "verkauf"] };
    expect(ids(filterTrades(rows, filter))).toEqual(["a", "b", "d"]);
    expect(ids(filterTrades(rows, { ...filter, betrag: ["15001-50000"] }))).toEqual(["b"]);
  });

  test("macht Trades „nicht zugeordnet“ und ohne Betrag über eigene Werte filterbar", () => {
    expect(ids(filterTrades(rows, { partei: [NOT_ASSIGNED] }))).toEqual(["d"]);
    expect(ids(filterTrades(rows, { betrag: ["ohne Angabe"] }))).toEqual(["d"]);
  });

  test("Ausschuss am Handelsdatum: ein Trade passt, wenn einer seiner Ausschüsse gewählt ist", () => {
    expect(ids(filterTrades(rows, { ausschuss: ["119:HSAG15"] }))).toEqual(["a"]);
    expect(ids(filterTrades(rows, { ausschuss: ["119:HSAG15", "119:HSAG"] }))).toEqual(["a", "b"]);
    expect(ids(filterTrades(rows, { status: "alle", sektor: [NO_VALUE] }))).toEqual(["b", "d"]);
  });

  test("filtert den Zeitraum nach Melde- oder Handelsdatum, Grenzen eingeschlossen", () => {
    expect(ids(filterTrades(rows, { status: "alle", von: "2026-12-01" }))).toEqual(["a", "b"]);
    expect(ids(filterTrades(rows, { status: "alle", bis: "2026-11-20" }))).toEqual(["c", "d"]);
    // Ein Handelsdatum, das kein Datum ist, liegt in keinem Zeitraum.
    expect(
      ids(filterTrades(rows, { status: "alle", datum: "handel", von: "2026-11-02", bis: "2026-11-02" })),
    ).toEqual(["b", "d"]);
    // Ebenso ein Datum, das es nicht gibt.
    const impossible = rows.map((r) => ({ ...r, trade: { ...r.trade, transactionDate: "2026-11-31" } }));
    expect(filterTrades(impossible, { status: "alle", datum: "handel", von: "2026-11-01" })).toEqual([]);
  });
});

describe("Zähler der Facetten", () => {
  test("zählen je Facette die Trades, die zu den übrigen Filtern passen, mit allen Werten des Bestands", () => {
    const { status, facets } = facetCounts(rows, { kammer: ["house"], typ: ["kauf"] });
    expect(status).toEqual({ neu: 2, alle: 2 });
    // Die eigene Auswahl zählt nicht: Senate bleibt wählbar, der Senats-Trade ist aber nicht neu.
    expect(facets.kammer).toEqual([
      ["house", 2],
      ["senate", 0],
    ]);
    expect(facets.typ).toEqual([
      ["kauf", 2],
      ["verkauf", 1],
    ]);
    expect(facets.partei).toEqual([
      ["Democrat", 1],
      ["Republican", 0],
      [NOT_ASSIGNED, 1],
    ]);
  });

  test("lassen den Zeitraum nie aus: Trades außerhalb zählen in keiner Facette", () => {
    // c und d sind am 20.11. gemeldet; c ist der einzige Senats-Trade.
    const { status, facets } = facetCounts(rows, { status: "alle", von: "2026-12-01", kammer: ["senate"] });
    expect(status).toEqual({ neu: 0, alle: 0 });
    expect(facets.kammer).toEqual([
      ["house", 2],
      ["senate", 0],
    ]);
  });

  test("führen gewählte Werte auch dann, wenn der Bestand sie nicht enthält", () => {
    expect(facetCounts(rows, { typ: ["tausch"] }).facets.typ).toEqual([
      ["kauf", 2],
      ["verkauf", 1],
      ["tausch", 0],
    ]);
  });

  test("zählen beim Ausschuss am Handelsdatum jeden Ausschuss eines Trades, beim Sektor fehlende als „ohne Angabe“", () => {
    const { facets } = facetCounts(rows, { status: "alle", sektor: ["Industrials"] });
    expect(facets.ausschuss).toEqual([
      ["119:HSAG", 1],
      ["119:HSAG15", 1],
    ]);
    expect(facets.sektor).toEqual([
      ["Industrials", 2],
      [NO_VALUE, 2],
    ]);
  });

  test("ordnen Betragsspannen nach ihrer Untergrenze, dann exakter Betrag, ohne Angabe zuletzt", () => {
    const amounts = [
      ...rows,
      row("e", { amount: { von: 823.45, bis: 823.45 } }),
      row("f", { amount: { von: 50_000_001, bis: null } }),
      row("g", { amount: { von: 5_000_001, bis: 25_000_000 } }),
      row("h", { amount: { von: 10_000_001, bis: 25_000_000 } }),
    ];
    expect(facetCounts(amounts, { status: "alle" }).facets.betrag.map(([value]) => value)).toEqual([
      "1001-15000",
      "15001-50000",
      "50001-100000",
      "5000001-25000000",
      "10000001-25000000",
      "50000001-",
      "exakt",
      "ohne Angabe",
    ]);
  });

  test("ordnen Typen in fester Reihenfolge", () => {
    const types = (["sonstiges", "tausch", "teilverkauf", "verkauf", "kauf"] as const).map((type) =>
      row(type, { type }),
    );
    expect(facetCounts(types, {}).facets.typ.map(([value]) => value)).toEqual([
      "kauf",
      "verkauf",
      "teilverkauf",
      "tausch",
      "sonstiges",
    ]);
  });
});

describe("Gruppierung", () => {
  test("gruppiert nach Person, Wertpapier oder PTR-Meldung in der Reihenfolge des ersten Trades", () => {
    const groups = (by: Grouping) => groupTrades(rows, by, (r) => r).map((g) => ids(g.items));
    expect(groups("person")).toEqual([["a", "b"], ["c"], ["d"]]);
    expect(groups("wertpapier")).toEqual([["a", "c"], ["b"], ["d"]]);
    expect(groups("meldung")).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  test("nach Sektor und Ausschuss: ein Trade steht in jedem seiner Ausschüsse, ohne Wert in „ohne Angabe“", () => {
    const groups = (by: Grouping) =>
      groupTrades(rows, by, (r) => r).map(({ key, items }) => [key, ids(items)]);
    expect(groups("sektor")).toEqual([
      ["Industrials", ["a", "c"]],
      [NO_VALUE, ["b", "d"]],
    ]);
    expect(groups("ausschuss")).toEqual([
      ["119:HSAG", ["a", "b"]],
      ["119:HSAG15", ["a"]],
      [NO_VALUE, ["c", "d"]],
    ]);
  });
});

describe("Filterzustand", () => {
  test("lässt ungültige Angaben einer URL weg und behält den Rest", () => {
    expect(
      parseTradeFilter({
        kammer: ["house", "mond"],
        typ: ["kauf"],
        von: "2026-02-30",
        gruppe: "branche",
      }),
    ).toEqual({ typ: ["kauf"] });
    expect(parseTradeFilter({ status: "neu", datum: "melde", partei: [] })).toEqual({});
  });

  test("ordnet die Schlüssel immer gleich, damit derselbe Zustand dieselbe URL ergibt", () => {
    const filter = parseTradeFilter({ gruppe: "person", typ: ["kauf"], status: "alle" });
    expect(Object.keys(filter)).toEqual(["status", "typ", "gruppe"]);
  });

  test("lehnt beim Speichern unbekannte Schlüssel ab", () => {
    expect(tradeFilterSchema.safeParse({ typ: ["kauf"], sonstwas: 1 }).success).toBe(false);
  });

  test("übersetzt alte Werte von Typ und Betrag in die einheitlichen Werte", () => {
    expect(
      parseTradeFilter({
        typ: ["Purchase", "Sale", "Sale (Full)", "Sale (Partial)", "Exchange", "receive", "ohne Angabe"],
        betrag: ["$1,001 - $15,000", "Over $50,000,000", "$823.45", "ohne Angabe", "kaputt", "15001-50000"],
      }),
    ).toEqual({
      typ: ["kauf", "sonstiges", "tausch", "teilverkauf", "verkauf"],
      betrag: ["1001-15000", "15001-50000", "50000001-", "exakt", "ohne Angabe"],
    });
  });

  test("alte Werte treffen dieselben Trades, Sale und Sale (Full) gemeinsam, receive unter Sonstiges", () => {
    const old = [
      row("p", { type: "kauf" }),
      row("s", { type: "verkauf", original: { type: "Sale", amount: null, assetType: null, owner: null } }),
      row("f", {
        type: "verkauf",
        original: { type: "Sale (Full)", amount: null, assetType: null, owner: null },
      }),
      row("r", { type: "sonstiges", amount: { von: 823.45, bis: 823.45 } }),
    ];
    const hits = (search: Record<string, unknown>) => ids(filterTrades(old, parseTradeFilter(search)));
    expect(hits({ typ: ["Purchase"] })).toEqual(["p"]);
    expect(hits({ typ: ["Sale (Full)"] })).toEqual(["s", "f"]);
    expect(hits({ typ: ["receive"] })).toEqual(["r"]);
    expect(hits({ betrag: ["$1,001 - $15,000"] })).toEqual(["p", "s", "f"]);
    expect(hits({ betrag: ["$12,345.67"] })).toEqual(["r"]);
  });
});

describe("Person", () => {
  test("filtert nach BioGuide-ID, Trades ohne Profil unter „nicht zugeordnet“", () => {
    expect(ids(filterTrades(rows, { status: "alle", person: ["Y000002"] }))).toEqual(["c"]);
    expect(ids(filterTrades(rows, { status: "alle", person: [NOT_ASSIGNED, "Y000002"] }))).toEqual([
      "c",
      "d",
    ]);
  });

  test("zählt je Person, „nicht zugeordnet“ zuletzt", () => {
    expect(facetCounts(rows, { status: "alle" }).facets.person).toEqual([
      ["X000001", 2],
      ["Y000002", 1],
      [NOT_ASSIGNED, 1],
    ]);
  });
});

describe("Seite in der URL", () => {
  test("liest nur Seiten ab 2; alles andere ist die erste", () => {
    expect(parsePageQuery({ seite: 3 })).toEqual({ seite: 3 });
    for (const seite of [1, 0, -2, 2.5, "x", undefined]) expect(parsePageQuery({ seite })).toEqual({});
  });
});

describe("Seiten der Trade-Tabelle", () => {
  // 150 Trades von zwei Personen: 120 von Muster, danach 30 von Probe.
  const many = Array.from({ length: 150 }, (_, i) =>
    row(String(i).padStart(3, "0"), {}, { person: i < 120 ? "Erika Muster" : "Lena Probe" }),
  );
  const bioguideOf = (r: TradeRow) => ({ ...r, trade: { ...r.trade, bioguide: r.person } });
  const grouped = many.map(bioguideOf);

  test("flach: Seiten zu je 100 Trades, eine Seite hinter der letzten zeigt die letzte", () => {
    const first = tradeListPage(many, {});
    expect(first).toMatchObject({ trades: 150, seite: 1, seiten: 2 });
    expect(first.gruppen).toHaveLength(1);
    expect(first.gruppen[0]?.zeilen).toHaveLength(PAGE_SIZE);
    expect(tradeListPage(many, { seite: 9 }).gruppen[0]?.zeilen.map((r) => r.trade.tradeId)).toEqual(
      many.slice(100).map((r) => r.trade.tradeId),
    );
  });

  test("eine Gruppe über die Seitengrenze nennt auf beiden Seiten die Zahl aller ihrer Trades", () => {
    const sections = (seite: number) =>
      tradeListPage(grouped, { gruppe: "person", seite }).gruppen.map((g) => [
        g.schluessel,
        g.trades,
        g.zeilen.length,
      ]);
    expect(sections(1)).toEqual([["Erika Muster", 120, 100]]);
    expect(sections(2)).toEqual([
      ["Erika Muster", 120, 20],
      ["Lena Probe", 30, 30],
    ]);
  });

  test("nach Ausschuss zählt ein Trade je Gruppe einen Platz auf der Seite, aber nur einmal im Ergebnis", () => {
    // 60 Trades, jeder in zwei Ausschüssen: 120 Einträge, also zwei Seiten.
    const both = many.slice(0, 60).map((r) => ({ ...r, committees: ["119:HSAG", "119:HSAG15"] }));
    const page = (seite: number) => tradeListPage(both, { gruppe: "ausschuss", seite });
    expect(page(1)).toMatchObject({ trades: 60, seiten: 2, gruppe: "ausschuss" });
    const sections = (seite: number) =>
      page(seite).gruppen.map((g) => [g.schluessel, g.trades, g.zeilen.length]);
    expect(sections(1)).toEqual([
      ["119:HSAG", 60, 60],
      ["119:HSAG15", 60, 40],
    ]);
    expect(sections(2)).toEqual([["119:HSAG15", 60, 20]]);
  });

  test("ohne Treffer gibt es eine leere erste Seite, die Zähler bleiben", () => {
    const empty = tradeListPage(many, { typ: ["tausch"] });
    expect(empty).toMatchObject({ trades: 0, seite: 1, seiten: 1, gruppen: [] });
    expect(facetCounts(many, { typ: ["tausch"] }).facets.typ).toEqual([
      ["kauf", 150],
      ["tausch", 0],
    ]);
  });

  test("die Abfrage geht als Suchparameter zum Server und kommt dort gleich an", () => {
    const query = { status: "alle" as const, kammer: ["senate" as const], von: "2026-01-01", seite: 3 };
    const params = Object.fromEntries(new URLSearchParams(tradeListSearch(query)));
    expect(parseTradeListQuery(readSearchParams(params))).toEqual(query);
    // So schreibt der Router der SPA: einfache Texte ohne Anführungszeichen.
    expect(parseTradeListQuery(readSearchParams({ status: "alle", seite: "2", von: "2026-01-01" }))).toEqual({
      status: "alle",
      von: "2026-01-01",
      seite: 2,
    });
    expect(parseTradeListQuery({ seite: 1 })).toEqual({});
    expect(parseTradeListQuery({ seite: 2.5 })).toEqual({});
  });
});
