import type { z } from "zod";
import type { Problem } from "../../shared/api.ts";
import type { Classification, ClassificationChange } from "../../shared/classification.ts";
import {
  PROFILE_ENDPOINT,
  PROFILE_FIELDS,
  profileRowSchema,
  SEC_PROFILE_ENDPOINT,
  SEC_PROFILE_FIELDS,
  secProfileRowSchema,
} from "../../shared/fmp.ts";
import type { FmpClient } from "../fmp/client.ts";
import { checkRow, createProblemLog, parseRows } from "../fmp/entry-check.ts";
import { type RawRecord, readRawRecords } from "../fmp/raw-data.ts";
import { listRuns, type RunDir, rawFileOf } from "../fmp/runs.ts";

const PROFILE_KNOWN = new Set<string>(PROFILE_FIELDS);
const SEC_PROFILE_KNOWN = new Set<string>(SEC_PROFILE_FIELDS);

/** Vollständige Klassifikation in fester Feldreihenfolge, damit gleicher Stand gleich serialisiert wird. */
const complete = (v: Partial<Classification>): Classification => ({
  sector: v.sector ?? null,
  industry: v.industry ?? null,
  sicCode: v.sicCode ?? null,
  sicDescription: v.sicDescription ?? null,
  isEtf: v.isEtf ?? null,
  isFund: v.isFund ?? null,
  isAdr: v.isAdr ?? null,
  isActivelyTrading: v.isActivelyTrading ?? null,
  cik: v.cik ?? null,
  cusip: v.cusip ?? null,
  isin: v.isin ?? null,
});

/**
 * Klassifikation der Wertpapiere aus den Rohdaten (Spec #20, Wertpapiere): Je Lauf ergeben `profile`
 * und `sec-profile` eines Symbols zusammen einen Stand; der Verlauf erhält nur dann einen Eintrag,
 * wenn sich der Stand gegenüber dem letzten ändert. Liefert ein Endpunkt nichts Gültiges (Fehler,
 * leere Antwort), bleiben dessen Felder beim letzten Stand. Der Wochenjob wendet seine Antworten mit
 * derselben Funktion an wie der Neubau, so ist das Ergebnis dasselbe.
 */
export function replayClassifications(fmpRaw: string) {
  const history = new Map<string, ClassificationChange[]>();
  const log = createProblemLog();

  /** Die erste gültige Zeile einer Antwort; alle Zeilen laufen durch die Eintrittsprüfung. */
  function validRow<T>(
    record: RawRecord,
    endpoint: string,
    fields: ReadonlySet<string>,
    schema: z.ZodType<T>,
  ) {
    const rows = record.status === 200 ? (parseRows(record.body) ?? []) : [];
    const checked = rows.map((row) =>
      checkRow(row, { endpoint, fields, schema, abrufzeit: record.abrufzeit, log }),
    );
    return checked.find((row) => row !== null) ?? null;
  }

  function applyRun(profiles: readonly RawRecord[], secProfiles: readonly RawRecord[]) {
    const updates = new Map<string, { at: string; fields: Partial<Classification> }>();
    const update = (record: RawRecord, fields: Partial<Classification>) => {
      const symbol = new URL(record.url).searchParams.get("symbol");
      if (!symbol) return;
      const current = updates.get(symbol);
      updates.set(symbol, {
        at: current && current.at > record.abrufzeit ? current.at : record.abrufzeit,
        fields: { ...current?.fields, ...fields },
      });
    };
    for (const record of profiles) {
      const row = validRow(record, PROFILE_ENDPOINT, PROFILE_KNOWN, profileRowSchema);
      if (row)
        update(record, {
          sector: row.sector ?? null,
          industry: row.industry ?? null,
          isEtf: row.isEtf ?? null,
          isFund: row.isFund ?? null,
          isAdr: row.isAdr ?? null,
          isActivelyTrading: row.isActivelyTrading ?? null,
          cik: row.cik ?? null,
          cusip: row.cusip ?? null,
          isin: row.isin ?? null,
        });
    }
    for (const record of secProfiles) {
      const row = validRow(record, SEC_PROFILE_ENDPOINT, SEC_PROFILE_KNOWN, secProfileRowSchema);
      if (row) update(record, { sicCode: row.sicCode ?? null, sicDescription: row.sicDescription ?? null });
    }

    for (const [symbol, { at, fields }] of updates) {
      const changes = history.get(symbol) ?? [];
      const last = changes.at(-1)?.wert;
      const wert = complete({ ...last, ...fields });
      if (last && JSON.stringify(last) === JSON.stringify(wert)) continue;
      changes.push({ seit: at, wert });
      history.set(symbol, changes);
    }
  }

  for (const run of listRuns(fmpRaw)) {
    applyRun(
      readRawRecords(rawFileOf(run, PROFILE_ENDPOINT)),
      readRawRecords(rawFileOf(run, SEC_PROFILE_ENDPOINT)),
    );
  }

  return {
    /** Wochenabruf: `profile` und `sec-profile` für jedes Symbol, je ein Abruf. */
    async fetch(client: FmpClient, run: RunDir, symbols: readonly string[]): Promise<void> {
      const fetchAll = async (endpoint: string) => {
        const records: RawRecord[] = [];
        for (const symbol of symbols)
          records.push(
            await client.fetchPage({ endpoint, params: { symbol }, rawFile: rawFileOf(run, endpoint) }),
          );
        return records;
      };
      applyRun(await fetchAll(PROFILE_ENDPOINT), await fetchAll(SEC_PROFILE_ENDPOINT));
    },

    /** Verlauf je Symbol (aufsteigend) für die Lesekopie und Probleme der Eintrittsprüfung. */
    result(): { history: ReadonlyMap<string, readonly ClassificationChange[]>; problems: Problem[] } {
      return { history, problems: log.list() };
    },
  };
}
