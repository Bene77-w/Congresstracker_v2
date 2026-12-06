// Filter, Facetten, Gruppierung und Seiten der Trade-Tabelle. Der Filterzustand steht in der URL und
// in gespeicherten Filtern; der Server wendet ihn auf den Bestand an und liefert eine Seite.
import { z } from "zod";
import type { Trade } from "./api.ts";
import { isoDate } from "./fmp.ts";
import type { ReturnSpan } from "./prices.ts";

/**
 * Ein Trade der Tabelle mit den Angaben aus dem Profil, dem Gelesen-Status seiner PTR-Meldung und
 * seinem Kontext (Ausschüsse und Sektor am Handelsdatum, Rendite).
 */
export interface TradeRow {
  trade: Trade;
  /** Name aus dem Profil, ohne Profil aus den FMP-Feldern. */
  person: string;
  /** Partei aus dem Profil; ohne Profil {@link NOT_ASSIGNED}. */
  party: string;
  /** Die PTR-Meldung ist ungelesen („neu“). */
  unread: boolean;
  /**
   * Ausschuss-Codes, in denen die Person am Handelsdatum saß (einschließlich Korrekturen),
   * aufsteigend; leer ohne Profil oder ohne gültiges Handelsdatum.
   */
  committees: string[];
  /** Sektor der Klassifikation am Handelsdatum (vor dem ersten Abruf der erste Stand). */
  sector: string | null;
  /** Rendite bis zum letzten Kurs gegen `^GSPC`; `null`, wenn keine berechenbar ist. */
  returns: ReturnSpan | null;
}

/** Facettenwert der Trades ohne zugeordnetes Profil. */
export const NOT_ASSIGNED = "nicht zugeordnet";
/** Facettenwert, wenn FMP ein Feld leer lässt. */
export const NO_VALUE = "ohne Angabe";

/**
 * Facetten mit Zählern: die Werte eines Trades. Fast alle haben genau einen; beim Ausschuss am
 * Handelsdatum sind es alle Ausschüsse und Unterausschüsse der Person an diesem Tag, auch keiner.
 */
const FACETS = {
  kammer: (row: TradeRow) => [row.trade.chamber],
  partei: (row: TradeRow) => [row.party],
  typ: (row: TradeRow) => [row.trade.type || NO_VALUE],
  betrag: (row: TradeRow) => [row.trade.amount || NO_VALUE],
  sektor: (row: TradeRow) => [row.sector || NO_VALUE],
  ausschuss: (row: TradeRow) => row.committees,
} satisfies Record<string, (row: TradeRow) => readonly string[]>;
export type FacetKey = keyof typeof FACETS;
export const FACET_KEYS = Object.keys(FACETS) as FacetKey[];

export const GROUPINGS = ["person", "wertpapier", "sektor", "ausschuss", "meldung"] as const;
export type Grouping = (typeof GROUPINGS)[number];

const values = z.array(z.string().min(1).max(200)).min(1).max(100);

/**
 * Filterzustand der Trade-Tabelle. Standardwerte fehlen (nur neue Trades, Zeitraum nach Meldedatum,
 * flach), damit jeder Zustand genau eine URL hat. Mehrere Werte einer Facette verknüpft „oder“,
 * verschiedene Facetten „und“.
 */
export const tradeFilterSchema = z.strictObject({
  status: z.literal("alle").optional(),
  kammer: z
    .array(z.enum(["house", "senate"]))
    .min(1)
    .max(2)
    .optional(),
  partei: values.optional(),
  typ: values.optional(),
  betrag: values.optional(),
  sektor: values.optional(),
  /** Ausschuss-Codes; ein Trade passt, wenn die Person am Handelsdatum in einem davon saß. */
  ausschuss: values.optional(),
  /** Zeitraum nach Handelsdatum statt Meldedatum. */
  datum: z.literal("handel").optional(),
  von: z.iso.date().optional(),
  bis: z.iso.date().optional(),
  gruppe: z.enum(GROUPINGS).optional(),
});
export type TradeFilter = z.infer<typeof tradeFilterSchema>;

/** Ein gespeicherter Filter (API); die ID vergibt die SPA, damit Speichern wiederholbar ist. */
export interface SavedFilter {
  id: string;
  name: string;
  filter: TradeFilter;
}

/**
 * Liest einen Filterzustand nachsichtig (etwa aus einer von Hand geänderten URL): Ungültige Angaben
 * fallen weg, der Rest bleibt. Das Ergebnis hat immer dieselbe Reihenfolge der Schlüssel und sortierte
 * Listen, damit gleicher Zustand dieselbe URL ergibt.
 */
export function parseTradeFilter(search: Record<string, unknown>): TradeFilter {
  const filter: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(tradeFilterSchema.shape)) {
    const value = schema.safeParse(search[key]);
    if (value.success && value.data !== undefined)
      filter[key] = Array.isArray(value.data) ? value.data.toSorted() : value.data; // Klickfolge egal
  }
  return filter as TradeFilter;
}

/** Filterzustand mit Seite, wie er in der URL der Trade-Tabelle steht; die erste Seite fehlt. */
export type TradeListQuery = TradeFilter & { seite?: number };

const pageSchema = z.number().int().min(2);

/** Liest Filter und Seite nachsichtig, wie {@link parseTradeFilter}; die Seite steht zuletzt. */
export function parseTradeListQuery(search: Record<string, unknown>): TradeListQuery {
  const seite = pageSchema.safeParse(search.seite);
  return { ...parseTradeFilter(search), ...(seite.success && { seite: seite.data }) };
}

/** Suchparameter der API zu einer Abfrage: jeder Wert als JSON. */
export const tradeListSearch = (query: TradeListQuery) =>
  new URLSearchParams(Object.entries(query).map(([key, value]) => [key, JSON.stringify(value)])).toString();

/**
 * Suchparameter als Werte: JSON, sonst der Text. So liest der Server dieselbe Form wie der Router
 * der SPA (Listen als JSON, einfache Texte wie `alle` ohne Anführungszeichen).
 */
export const readSearchParams = (params: Record<string, string>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => {
      try {
        return [key, JSON.parse(value)];
      } catch {
        return [key, value];
      }
    }),
  );

/** Gewählte Werte einer Facette (leer: keine Einschränkung). */
export const selectedValues = (filter: TradeFilter, key: FacetKey): readonly string[] => filter[key] ?? [];

const isDay = (value: string | null): value is string => isoDate.safeParse(value).success;

/** Passt der Trade zum Filter? `skip` lässt eine Facette oder den Status außer Acht (für Zähler). */
function matches(row: TradeRow, filter: TradeFilter, skip?: FacetKey | "status"): boolean {
  if (skip !== "status" && filter.status !== "alle" && !row.unread) return false;
  if (filter.von || filter.bis) {
    // Ein Handelsdatum, das kein Datum ist, liegt in keinem Zeitraum.
    const day = filter.datum === "handel" ? row.trade.transactionDate : row.trade.disclosureDate;
    if (!isDay(day) || (filter.von && day < filter.von) || (filter.bis && day > filter.bis)) return false;
  }
  return FACET_KEYS.every((key) => {
    const selected = selectedValues(filter, key);
    return key === skip || selected.length === 0 || FACETS[key](row).some((v) => selected.includes(v));
  });
}

export const filterTrades = (rows: TradeRow[], filter: TradeFilter) =>
  rows.filter((row) => matches(row, filter));

const lowerBound = (amount: string) =>
  Number(/\$([\d,]+)/.exec(amount)?.[1]?.replaceAll(",", "") ?? Infinity);
const lastThen = (last: string) => (a: string, b: string) =>
  Number(a === last) - Number(b === last) || a.localeCompare(b, "en");
const FACET_ORDER: Record<FacetKey, (a: string, b: string) => number> = {
  kammer: (a, b) => a.localeCompare(b),
  partei: lastThen(NOT_ASSIGNED),
  typ: lastThen(NO_VALUE),
  betrag: (a, b) => lowerBound(a) - lowerBound(b) || a.localeCompare(b, "en"),
  sektor: lastThen(NO_VALUE),
  // Nach Code: Unterausschüsse stehen direkt unter ihrem Ausschuss.
  ausschuss: (a, b) => a.localeCompare(b, "en"),
};

export interface FacetCounts {
  /** Trades, die zu allen übrigen Filtern passen: neue und alle. */
  status: { neu: number; alle: number };
  /** Je Facette alle Werte des Bestands (geordnet) mit der Zahl der Trades, die zu den übrigen Filtern passen. */
  facets: Record<FacetKey, [value: string, count: number][]>;
}

/** Zähler zum aktuellen Filter: je Facette ohne deren eigene Auswahl, damit weitere Werte wählbar bleiben. */
export function facetCounts(rows: TradeRow[], filter: TradeFilter): FacetCounts {
  const status = { neu: 0, alle: 0 };
  for (const row of rows) {
    if (!matches(row, filter, "status")) continue;
    status.alle++;
    if (row.unread) status.neu++;
  }
  const facets = {} as FacetCounts["facets"];
  for (const key of FACET_KEYS) {
    // Gewählte Werte bleiben sichtbar (und abwählbar), auch wenn der Bestand sie nicht mehr enthält.
    const counts = new Map(selectedValues(filter, key).map((value) => [value, 0]));
    for (const row of rows) {
      const match = Number(matches(row, filter, key));
      for (const value of FACETS[key](row)) counts.set(value, (counts.get(value) ?? 0) + match);
    }
    facets[key] = [...counts].sort(([a], [b]) => FACET_ORDER[key](a, b));
  }
  return { status, facets };
}

/** Schlüssel der Gruppen eines Trades; nach Ausschuss steht er in jedem seiner Ausschüsse. */
const GROUP_KEYS: Record<Grouping, (row: TradeRow) => readonly string[]> = {
  person: (row) => [row.trade.bioguide ?? `${NOT_ASSIGNED}:${row.person}`],
  wertpapier: (row) => [row.trade.symbol || row.trade.assetDescription || NO_VALUE],
  sektor: FACETS.sektor,
  ausschuss: (row) => (row.committees.length > 0 ? row.committees : [NO_VALUE]),
  meldung: (row) => [row.trade.ptrId],
};

/**
 * Gruppen in der Reihenfolge ihres ersten Trades, „ohne Angabe“ zuletzt; innerhalb einer Gruppe
 * bleibt die Reihenfolge.
 */
export function groupTrades<T>(
  items: T[],
  by: Grouping,
  rowOf: (item: T) => TradeRow,
): { key: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    for (const key of GROUP_KEYS[by](rowOf(item))) {
      const group = groups.get(key);
      if (group) group.push(item);
      else groups.set(key, [item]);
    }
  }
  const ordered = [...groups].map(([key, items]) => ({ key, items }));
  return ordered.toSorted((a, b) => Number(a.key === NO_VALUE) - Number(b.key === NO_VALUE));
}

/** Einträge der Trade-Tabelle je Seite; nach Ausschuss zählt ein Trade je Gruppe einmal. */
export const PAGE_SIZE = 100;

/** Abschnitt einer Seite: eine Gruppe oder, ohne Gruppierung, die flache Liste (`schluessel` `null`). */
export interface TradeListSection {
  schluessel: string | null;
  /** Trades der ganzen Gruppe, auch auf anderen Seiten. */
  trades: number;
  zeilen: TradeRow[];
}

/** Eine Seite der Trade-Tabelle mit den Zählern über den ganzen Bestand. */
export interface TradeListPage {
  /** Trades zum Filter; ein Trade in mehreren Gruppen zählt einmal. */
  trades: number;
  zaehler: FacetCounts;
  seite: number;
  seiten: number;
  /** Gruppierung, zu der die Abschnitte gehören; `null` flach. */
  gruppe: Grouping | null;
  /** Abschnitte der Seite in Reihenfolge; eine Gruppe kann auf der Vorseite beginnen. */
  gruppen: TradeListSection[];
}

/**
 * Filtert, zählt und gruppiert den Bestand und schneidet die verlangte Seite heraus. Eine Seite
 * hinter der letzten zeigt die letzte.
 */
export function tradeListPage(rows: TradeRow[], query: TradeListQuery): TradeListPage {
  const visible = filterTrades(rows, query);
  const groups: { key: string | null; items: TradeRow[] }[] = query.gruppe
    ? groupTrades(visible, query.gruppe, (row) => row)
    : [{ key: null, items: visible }];
  const entries = groups.flatMap((group) => group.items.map((row) => ({ group, row })));
  const seiten = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const seite = Math.min(query.seite ?? 1, seiten);
  const sections: (TradeListSection & { group: unknown })[] = [];
  for (const { group, row } of entries.slice((seite - 1) * PAGE_SIZE, seite * PAGE_SIZE)) {
    const last = sections.at(-1);
    if (last?.group === group) last.zeilen.push(row);
    else sections.push({ group, schluessel: group.key, trades: group.items.length, zeilen: [row] });
  }
  return {
    trades: visible.length,
    zaehler: facetCounts(rows, query),
    seite,
    seiten,
    gruppe: query.gruppe ?? null,
    gruppen: sections.map(({ group: _, ...section }) => section),
  };
}
