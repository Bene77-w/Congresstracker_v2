// Seiten langer Listen: Die Seite steht in der URL, der Server schneidet sie heraus.
import { z } from "zod";

/** Seite einer Liste in der URL; die erste fehlt. */
export type PageQuery = { seite?: number };

const pageSchema = z.number().int().min(2);

/** Liest die Seite nachsichtig: Eine ungültige Angabe ergibt die erste. */
export function parsePageQuery(search: Record<string, unknown>): PageQuery {
  const seite = pageSchema.safeParse(search.seite);
  return seite.success ? { seite: seite.data } : {};
}

/** Einträge je Seite; in der Trade-Tabelle nach Ausschuss zählt ein Trade je Gruppe einmal. */
export const PAGE_SIZE = 100;

/** Schneidet die verlangte Seite heraus. Eine Seite hinter der letzten zeigt die letzte. */
export function paginate<T>(items: readonly T[], query: PageQuery) {
  const seiten = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const seite = Math.min(query.seite ?? 1, seiten);
  return { seite, seiten, eintraege: items.slice((seite - 1) * PAGE_SIZE, seite * PAGE_SIZE) };
}
