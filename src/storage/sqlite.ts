// Einzige Stelle, die `node:sqlite` importiert (erzwungen durch dependency-cruiser).
import { DatabaseSync } from "node:sqlite";

export type Database = DatabaseSync;

export interface OpenOptions {
  /** Schreibgeschützt öffnen; die Datei muss existieren. */
  readOnly?: boolean;
}

export function openDatabase(file: string, { readOnly = false }: OpenOptions = {}): Database {
  return new DatabaseSync(file, { readOnly, enableForeignKeyConstraints: true });
}
