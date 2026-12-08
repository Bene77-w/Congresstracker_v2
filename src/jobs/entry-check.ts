import type { z } from "zod";
import type { Problem } from "../shared/api.ts";
import { hash16 } from "../shared/trade-id.ts";

/** Eine Antwort mit Zeilen ist ein JSON-Array von Objekten; sonst `null` (unerwartetes Format). */
export function parseRows(body: string): Record<string, unknown>[] | null {
  try {
    const parsed: unknown = JSON.parse(body);
    const isRow = (row: unknown) => row !== null && typeof row === "object" && !Array.isArray(row);
    return Array.isArray(parsed) && parsed.every(isRow) ? (parsed as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}

/** Sammelt Probleme für „Meldungen“: je Schlüssel einmal, mit dem Zeitpunkt des ersten Auftretens. */
export function createProblemLog() {
  const problems = new Map<string, Problem>();
  return {
    report(problem: Problem) {
      if (!problems.has(problem.schluessel)) problems.set(problem.schluessel, problem);
    },
    list: () => [...problems.values()],
  };
}

export type ProblemLog = ReturnType<typeof createProblemLog>;

/** Herkunft geprüfter Zeilen für die Meldungen: Anzeigename der Quelle und Name des Abrufs. */
export interface RowOrigin {
  source: string;
  endpoint: string;
  log: Pick<ProblemLog, "report">;
}

/**
 * Zeilen einer angenommenen Antwort (Status 200), ohne eigenes Protokoll wie bei Kursen und
 * Klassifikation. Ein anderes Format meldet sie je Endpunkt einmal; die Daten bleiben beim letzten Stand.
 */
export function acceptedRows(
  record: { status: number; body: string; abrufzeit: string },
  { source, endpoint, log }: RowOrigin,
): Record<string, unknown>[] {
  if (record.status !== 200) return [];
  const rows = parseRows(record.body);
  if (!rows)
    log.report({
      schluessel: `unerwartetes-format:${endpoint}`,
      zeitpunkt: record.abrufzeit,
      titel: `Unerwartetes Format von ${endpoint}`,
      text: `${source} liefert keine Liste von Zeilen. Die Daten dieses Endpunkts bleiben beim letzten Stand, bis das Format wieder passt.\n\n${record.body.slice(0, 500)}`,
    });
  return rows ?? [];
}

/**
 * Eintrittsprüfung einer Zeile der Quelle: Felder außerhalb der festen Feldliste werden je Endpunkt und
 * Feld einmal gemeldet, eine ungültige Zeile je Inhalt einmal. Liefert die geprüfte Zeile, sonst `null`.
 */
export function checkRow<T>(
  row: Record<string, unknown>,
  check: RowOrigin & {
    fields: ReadonlySet<string>;
    schema: z.ZodType<T>;
    abrufzeit: string;
  },
): T | null {
  const { source, endpoint, abrufzeit, log } = check;
  for (const field of Object.keys(row).filter((key) => !check.fields.has(key))) {
    log.report({
      schluessel: `neues-feld:${endpoint}:${field}`,
      zeitpunkt: abrufzeit,
      titel: `Neues Feld „${field}“ von ${endpoint}`,
      text: `${source} liefert ein Feld, das nicht zur festen Feldliste gehört. Es erscheint nicht in der Lesekopie und ändert keine Trade-ID, bis die Feldliste es aufnimmt.\n\nErster Wert: ${JSON.stringify(row[field])}`,
    });
  }
  const parsed = check.schema.safeParse(row);
  if (parsed.success) return parsed.data;
  log.report({
    schluessel: `fehlerhafte-zeile:${endpoint}:${hash16(JSON.stringify(row))}`,
    zeitpunkt: abrufzeit,
    titel: `Fehlerhafte Zeile von ${endpoint}`,
    text: `${parsed.error.issues.map((i) => `${i.path.join(".") || "Zeile"}: ${i.message}`).join("\n")}\n\n${JSON.stringify(row, null, 2)}`,
  });
  return null;
}
