// Filter, Facetten, Gruppierung und Seiten der Trade-Tabelle. Der Filterzustand steht in der URL und
// in gespeicherten Filtern; der Server wendet ihn auf den Bestand an und liefert eine Seite.
import { z } from "zod";
import type { Trade } from "./api.ts";
import { isoDate } from "./dates.ts";
import type { ReturnSpan } from "./prices.ts";
import {
  amountFromPtr,
  amountKey,
  amountOfKey,
  EXACT_AMOUNT,
  TRADE_TYPES,
  type TradeType,
  tradeTypeFromPtr,
} from "./trade-values.ts";

/**
 * Ein Trade der Tabelle mit den Angaben aus dem Profil, dem Gelesen-Status seiner PTR-Meldung und
 * seinem Kontext (Ausschüsse und Sektor am Handelsdatum, Rendite).
 */
export interface TradeRow {
  trade: Trade;
  /** Name aus dem Profil, ohne Profil der Name laut Trade-Quelle. */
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
/** Facettenwert, wenn die Quelle ein Feld leer lässt oder es nicht lesbar ist. */
export const NO_VALUE = "ohne Angabe";

/**
 * Facetten mit Zählern: die Werte eines Trades. Fast alle haben genau einen; beim Ausschuss am
 * Handelsdatum sind es alle Ausschüsse und Unterausschüsse der Person an diesem Tag, auch keiner.
 */
const FACETS = {
  kammer: (row: TradeRow) => [row.trade.chamber],
  partei: (row: TradeRow) => [row.party],
  typ: (row: TradeRow) => [row.trade.type],
  betrag: (row: TradeRow) => [amountKey(row.trade.amount) ?? NO_VALUE],
  sektor: (row: TradeRow) => [row.sector || NO_VALUE],
  ausschuss: (row: TradeRow) => row.committees,
  person: (row: TradeRow) => [row.trade.bioguide ?? NOT_ASSIGNED],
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
  /** BioGuide-IDs; {@link NOT_ASSIGNED} für Trades ohne Profil. */
  person: values.optional(),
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
 * Listen, damit gleicher Zustand dieselbe URL ergibt. Werte aus der Zeit vor den einheitlichen Werten
 * (FMP-Schreibweise in Lesezeichen und gespeicherten Filtern) werden übersetzt.
 */
export function parseTradeFilter(search: Record<string, unknown>): TradeFilter {
  const filter: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(tradeFilterSchema.shape)) {
    const value = schema.safeParse(search[key]);
    if (value.success && value.data !== undefined)
      filter[key] = Array.isArray(value.data) ? normalized(key, value.data) : value.data;
  }
  return filter as TradeFilter;
}

/** Übersetzt alte Werte von Typ und Betrag, ohne Doppelte, sortiert (Klickfolge egal). */
function normalized(key: string, values: readonly string[]): string[] {
  const translate = key === "typ" ? tradeTypeValue : key === "betrag" ? amountValue : (v: string) => v;
  return [...new Set(values.map(translate))].toSorted();
}

/** Typ: einheitlicher Wert oder alte Schreibweise der PTR-Formulare („Purchase“; leer war „ohne Angabe“). */
const tradeTypeValue = (value: string): TradeType =>
  TRADE_TYPES.includes(value as TradeType) ? (value as TradeType) : tradeTypeFromPtr(value);

/** Betrag: Spanne `von-bis`, exakt, ohne Angabe oder alte Schreibweise („$1,001 - $15,000“). */
function amountValue(value: string): string {
  if (value === EXACT_AMOUNT || value === NO_VALUE || amountOfKey(value)) return value;
  return amountKey(amountFromPtr(value)) ?? NO_VALUE;
}

/** Seite einer Trade-Liste in der URL; die erste fehlt. */
export type PageQuery = { seite?: number };

/** Filterzustand mit Seite, wie er in der URL der Trade-Tabelle steht. */
export type TradeListQuery = TradeFilter & PageQuery;

const pageSchema = z.number().int().min(2);

/** Liest die Seite nachsichtig: Eine ungültige Angabe ergibt die erste. */
export function parsePageQuery(search: Record<string, unknown>): PageQuery {
  const seite = pageSchema.safeParse(search.seite);
  return seite.success ? { seite: seite.data } : {};
}

/** Liest Filter und Seite nachsichtig, wie {@link parseTradeFilter}; die Seite steht zuletzt. */
export const parseTradeListQuery = (search: Record<string, unknown>): TradeListQuery => ({
  ...parseTradeFilter(search),
  ...parsePageQuery(search),
});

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

/** Einschränkungen des Filters: Status, Zeitraum und je Facette die gewählten Werte. */
type Constraint = FacetKey | "status" | "zeitraum";

/** Erfüllt der Trade die Einschränkung `key`? */
function satisfies(row: TradeRow, filter: TradeFilter, key: Constraint): boolean {
  if (key === "status") return filter.status === "alle" || row.unread;
  if (key === "zeitraum") {
    if (!filter.von && !filter.bis) return true;
    // Ein Handelsdatum, das kein Datum ist, liegt in keinem Zeitraum.
    const day = filter.datum === "handel" ? row.trade.transactionDate : row.trade.disclosureDate;
    return isDay(day) && !(filter.von && day < filter.von) && !(filter.bis && day > filter.bis);
  }
  const selected = selectedValues(filter, key);
  return selected.length === 0 || FACETS[key](row).some((v) => selected.includes(v));
}

const CONSTRAINTS: readonly Constraint[] = ["status", "zeitraum", ...FACET_KEYS];

/** Passt der Trade zum Filter? */
const matches = (row: TradeRow, filter: TradeFilter) =>
  CONSTRAINTS.every((key) => satisfies(row, filter, key));

export const filterTrades = (rows: TradeRow[], filter: TradeFilter) =>
  rows.filter((row) => matches(row, filter));

/** Spannen aufsteigend nach „von“ und „bis“ (offen zuletzt), dann exakter Betrag, „ohne Angabe“ zuletzt. */
function compareAmounts(a: string, b: string): number {
  const rank = (value: string) => {
    const amount = amountOfKey(value);
    if (amount) return [0, amount.von, amount.bis ?? Number.MAX_VALUE];
    return [value === EXACT_AMOUNT ? 1 : 2, 0, 0];
  };
  const [x, y] = [rank(a), rank(b)];
  return x.map((v, i) => v - (y[i] ?? 0)).find((d) => d !== 0) ?? 0;
}
const lastThen = (last: string) => (a: string, b: string) =>
  Number(a === last) - Number(b === last) || a.localeCompare(b, "en");
const FACET_ORDER: Record<FacetKey, (a: string, b: string) => number> = {
  kammer: (a, b) => a.localeCompare(b),
  partei: lastThen(NOT_ASSIGNED),
  typ: (a, b) => TRADE_TYPES.indexOf(a as TradeType) - TRADE_TYPES.indexOf(b as TradeType),
  betrag: compareAmounts,
  sektor: lastThen(NO_VALUE),
  // Nach Code: Unterausschüsse stehen direkt unter ihrem Ausschuss.
  ausschuss: (a, b) => a.localeCompare(b, "en"),
  // Nach ID; die SPA ordnet nach Namen.
  person: lastThen(NOT_ASSIGNED),
};

export interface FacetCounts {
  /** Trades, die zu allen übrigen Filtern passen: neue und alle. */
  status: { neu: number; alle: number };
  /** Je Facette alle Werte des Bestands (geordnet) mit der Zahl der Trades, die zu den übrigen Filtern passen. */
  facets: Record<FacetKey, [value: string, count: number][]>;
}

/**
 * Zähler zum aktuellen Filter: je Facette ohne deren eigene Auswahl, damit weitere Werte wählbar
 * bleiben. Ein Durchgang über den Bestand: Ein Trade zählt überall, wenn er den Filter erfüllt, und
 * sonst nur dort, wo er an genau einer Einschränkung scheitert.
 */
export function facetCounts(rows: TradeRow[], filter: TradeFilter): FacetCounts {
  const status = { neu: 0, alle: 0 };
  // Gewählte Werte bleiben sichtbar (und abwählbar), auch wenn der Bestand sie nicht mehr enthält.
  const counts = Object.fromEntries(
    FACET_KEYS.map((key) => [key, new Map(selectedValues(filter, key).map((value) => [value, 0]))]),
  ) as Record<FacetKey, Map<string, number>>;
  for (const row of rows) {
    const failed = CONSTRAINTS.filter((key) => !satisfies(row, filter, key));
    const countsFor = (key: Constraint) => failed.length === 0 || (failed.length === 1 && failed[0] === key);
    if (countsFor("status")) {
      status.alle++;
      if (row.unread) status.neu++;
    }
    for (const key of FACET_KEYS) {
      const n = Number(countsFor(key));
      for (const value of FACETS[key](row)) counts[key].set(value, (counts[key].get(value) ?? 0) + n);
    }
  }
  const facets = Object.fromEntries(
    FACET_KEYS.map((key) => [key, [...counts[key]].sort(([a], [b]) => FACET_ORDER[key](a, b))]),
  ) as FacetCounts["facets"];
  return { status, facets };
}

/** Schlüssel der Gruppen eines Trades; nach Ausschuss steht er in jedem seiner Ausschüsse. */
const GROUP_KEYS: Record<Grouping, (row: TradeRow) => readonly string[]> = {
  person: (row) => [row.trade.bioguide ?? `${NOT_ASSIGNED}:${row.person}`],
  wertpapier: (row) => [row.trade.symbol || row.trade.description || NO_VALUE],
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

/** Eine Seite der Trade-Tabelle. */
export interface TradeListPage {
  /** Trades zum Filter; ein Trade in mehreren Gruppen zählt einmal. */
  trades: number;
  seite: number;
  seiten: number;
  /** Gruppierung, zu der die Abschnitte gehören; `null` flach. */
  gruppe: Grouping | null;
  /** Abschnitte der Seite in Reihenfolge; eine Gruppe kann auf der Vorseite beginnen. */
  gruppen: TradeListSection[];
}

/**
 * Eine Seite mit den Zählern über den ganzen Bestand, für die Trade-Tabelle mit Facetten. Fest
 * gefilterte Listen (Profil, Ausschuss) brauchen sie nicht; `/api/trades` liefert sie auf Anfrage.
 */
export type CountedTradeListPage = TradeListPage & { zaehler: FacetCounts };

/**
 * Filtert und gruppiert den Bestand und schneidet die verlangte Seite heraus. Eine Seite hinter der
 * letzten zeigt die letzte.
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
    seite,
    seiten,
    gruppe: query.gruppe ?? null,
    gruppen: sections.map(({ group: _, ...section }) => section),
  };
}
