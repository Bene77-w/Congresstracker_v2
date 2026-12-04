// Filter, Facetten und Gruppierung der Trade-Tabelle. Der Filterzustand steht in der URL und in
// gespeicherten Filtern; die SPA wendet ihn lokal auf den Gesamtbestand an.
import { z } from "zod";
import type { Trade } from "./api.ts";

/** Ein Trade der Tabelle mit den Angaben aus dem Profil und dem Gelesen-Status seiner PTR-Meldung. */
export interface TradeRow {
  trade: Trade;
  /** Name aus dem Profil, ohne Profil aus den FMP-Feldern. */
  person: string;
  /** Partei aus dem Profil; ohne Profil {@link NOT_ASSIGNED}. */
  party: string;
  /** Die PTR-Meldung ist ungelesen („neu“). */
  unread: boolean;
}

/** Facettenwert der Trades ohne zugeordnetes Profil. */
export const NOT_ASSIGNED = "nicht zugeordnet";
/** Facettenwert, wenn FMP ein Feld leer lässt. */
export const NO_VALUE = "ohne Angabe";

/** Facetten mit Zählern: je Trade genau ein Wert. Weitere Facetten (#34) kommen hier hinzu. */
const FACETS = {
  kammer: (row: TradeRow) => row.trade.chamber,
  partei: (row: TradeRow) => row.party,
  typ: (row: TradeRow) => row.trade.type || NO_VALUE,
  betrag: (row: TradeRow) => row.trade.amount || NO_VALUE,
};
export type FacetKey = keyof typeof FACETS;
export const FACET_KEYS = Object.keys(FACETS) as FacetKey[];

export const GROUPINGS = ["person", "wertpapier", "meldung"] as const;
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

/** Gewählte Werte einer Facette (leer: keine Einschränkung). */
export const selectedValues = (filter: TradeFilter, key: FacetKey): readonly string[] => filter[key] ?? [];

const isDay = (value: string | null): value is string => value !== null && /^\d{4}-\d{2}-\d{2}$/.test(value);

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
    return key === skip || selected.length === 0 || selected.includes(FACETS[key](row));
  });
}

export const filterTrades = (rows: TradeRow[], filter: TradeFilter) =>
  rows.filter((row) => matches(row, filter));

const lowerBound = (amount: string) =>
  Number(/\$([\d,]+)/.exec(amount)?.[1]?.replaceAll(",", "") ?? Infinity);
const FACET_ORDER: Record<FacetKey, (a: string, b: string) => number> = {
  kammer: (a, b) => a.localeCompare(b),
  partei: (a, b) => Number(a === NOT_ASSIGNED) - Number(b === NOT_ASSIGNED) || a.localeCompare(b, "en"),
  typ: (a, b) => Number(a === NO_VALUE) - Number(b === NO_VALUE) || a.localeCompare(b, "en"),
  betrag: (a, b) => lowerBound(a) - lowerBound(b) || a.localeCompare(b, "en"),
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
      const value = FACETS[key](row);
      counts.set(value, (counts.get(value) ?? 0) + Number(matches(row, filter, key)));
    }
    facets[key] = [...counts].sort(([a], [b]) => FACET_ORDER[key](a, b));
  }
  return { status, facets };
}

const GROUP_KEYS: Record<Grouping, (row: TradeRow) => string> = {
  person: (row) => row.trade.bioguide ?? `${NOT_ASSIGNED}:${row.person}`,
  wertpapier: (row) => row.trade.symbol || row.trade.assetDescription || NO_VALUE,
  meldung: (row) => row.trade.ptrId,
};

/** Gruppen in der Reihenfolge ihres ersten Trades; innerhalb einer Gruppe bleibt die Reihenfolge. */
export function groupTrades<T>(items: T[], by: Grouping, rowOf: (item: T) => TradeRow): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = GROUP_KEYS[by](rowOf(item));
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return [...groups.values()];
}
