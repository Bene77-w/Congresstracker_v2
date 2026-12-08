import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

/**
 * Eine Zeile der Rohdaten (`jsonl.gz` je Abruflauf und Endpunkt): die Antwort unverändert mit URL
 * ohne Key, Abrufzeit und HTTP-Status, bei Trade-Seiten dazu Versuch, Rolle und Seite für den Rebuild.
 */
export interface RawRecord {
  url: string;
  abrufzeit: string;
  status: number;
  body: string;
  /** Nur bei Trade-Seiten: Versuch, Rolle und Seite für den Rebuild. */
  versuch?: number;
  /** `pruefabruf`: erneuter Abruf von Seite 0 am Ende eines Versuchs, zählt nie als Trade. */
  rolle?: "seite" | "pruefabruf";
  seite?: number;
}

/**
 * Hängt eine Zeile als eigenes gzip-Mitglied an. Aneinandergehängte Mitglieder sind gültiges gzip;
 * bricht der Lauf ab, bleiben alle bis dahin geschriebenen Zeilen lesbar. Die Datei wird nur während
 * ihres Laufs ergänzt und danach nie geändert.
 */
export function appendRawRecord(file: string, record: RawRecord): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, gzipSync(`${JSON.stringify(record)}\n`));
}

export function readRawRecords(file: string): RawRecord[] {
  if (!existsSync(file)) return [];
  return gunzipSync(readFileSync(file))
    .toString("utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as RawRecord);
}
