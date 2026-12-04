// Einzige Stelle, die `node:sqlite` importiert (erzwungen durch dependency-cruiser).
import { DatabaseSync } from "node:sqlite";

export type Database = DatabaseSync;

export interface OpenOptions {
  /** Schreibgeschützt öffnen; die Datei muss existieren. */
  readOnly?: boolean;
}

export function openDatabase(file: string, { readOnly = false }: OpenOptions = {}): Database {
  // Dashboard und Job teilen die Nutzerdaten: Bei einer Sperre warten statt sofort zu scheitern.
  return new DatabaseSync(file, { readOnly, enableForeignKeyConstraints: true, timeout: 5_000 });
}
