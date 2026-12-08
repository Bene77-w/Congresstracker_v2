// Klassifikation von FMP: `profile` liefert Sektor, Industry, Kennzeichen und Kennungen, `sec-profile`
// SIC-Code und -Beschreibung. Jede Antwort ist eine Feldgruppe: Liefert ein Endpunkt nichts Gültiges
// (Fehler, leere Antwort), fehlen ihre Felder im Ergebnis, damit der letzte Stand bleibt.
import type { z } from "zod";
import type { Classification } from "../../../shared/classification.ts";
import { acceptedRows, checkRow, type ProblemLog } from "../../entry-check.ts";
import type { ClassificationUpdate, SectorPort } from "../../sources.ts";
import type { FmpClient } from "./client.ts";
import { type RawRecord, readRawRecords } from "./raw-data.ts";
import { listRuns, rawFileOf, runDir } from "./runs.ts";
import {
  FMP_LABEL,
  PROFILE_ENDPOINT,
  PROFILE_FIELDS,
  profileRowSchema,
  SEC_PROFILE_ENDPOINT,
  SEC_PROFILE_FIELDS,
  secProfileRowSchema,
} from "./schemas.ts";

const PROFILE_KNOWN = new Set<string>(PROFILE_FIELDS);
const SEC_PROFILE_KNOWN = new Set<string>(SEC_PROFILE_FIELDS);

export function fmpSector(client: FmpClient, fmpRaw: string): SectorPort {
  return {
    replay(log: ProblemLog) {
      /** Die erste gültige Zeile einer Antwort; alle Zeilen laufen durch die Eintrittsprüfung. */
      function validRow<T>(
        record: RawRecord,
        endpoint: string,
        fields: ReadonlySet<string>,
        schema: z.ZodType<T>,
      ) {
        const checked = acceptedRows(record, { source: FMP_LABEL, endpoint, log }).map((row) =>
          checkRow(row, { source: FMP_LABEL, endpoint, fields, schema, abrufzeit: record.abrufzeit, log }),
        );
        return checked.find((row) => row !== null) ?? null;
      }
      const update = (record: RawRecord, felder: Partial<Classification>): ClassificationUpdate[] => {
        const symbol = new URL(record.url).searchParams.get("symbol");
        return symbol ? [{ symbol, abrufzeit: record.abrufzeit, felder }] : [];
      };
      function updatesOf(profiles: readonly RawRecord[], secProfiles: readonly RawRecord[]) {
        const updates: ClassificationUpdate[] = [];
        for (const record of profiles) {
          const row = validRow(record, PROFILE_ENDPOINT, PROFILE_KNOWN, profileRowSchema);
          if (row)
            updates.push(
              ...update(record, {
                sector: row.sector ?? null,
                industry: row.industry ?? null,
                isEtf: row.isEtf ?? null,
                isFund: row.isFund ?? null,
                isAdr: row.isAdr ?? null,
                isActivelyTrading: row.isActivelyTrading ?? null,
                cik: row.cik ?? null,
                cusip: row.cusip ?? null,
                isin: row.isin ?? null,
              }),
            );
        }
        for (const record of secProfiles) {
          const row = validRow(record, SEC_PROFILE_ENDPOINT, SEC_PROFILE_KNOWN, secProfileRowSchema);
          if (row)
            updates.push(
              ...update(record, { sicCode: row.sicCode ?? null, sicDescription: row.sicDescription ?? null }),
            );
        }
        return updates;
      }
      function* runs(): Generator<ClassificationUpdate[]> {
        for (const run of listRuns(fmpRaw))
          yield updatesOf(
            readRawRecords(rawFileOf(run, PROFILE_ENDPOINT)),
            readRawRecords(rawFileOf(run, SEC_PROFILE_ENDPOINT)),
          );
      }
      return {
        runs: runs(),
        /** Wochenabruf: `profile` und `sec-profile` für jedes Symbol, je ein Abruf. */
        async fetch(laufId, symbols) {
          const run = runDir(fmpRaw, laufId);
          const fetchAll = async (endpoint: string) => {
            const records: RawRecord[] = [];
            for (const symbol of symbols)
              records.push(
                await client.fetchPage({ endpoint, params: { symbol }, rawFile: rawFileOf(run, endpoint) }),
              );
            return records;
          };
          return updatesOf(await fetchAll(PROFILE_ENDPOINT), await fetchAll(SEC_PROFILE_ENDPOINT));
        },
      };
    },
  };
}
