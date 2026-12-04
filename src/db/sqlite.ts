// Einzige Stelle, die `node:sqlite` importiert (erzwungen durch dependency-cruiser).
// Lesekopie und Nutzerdaten bauen ihre Zugriffe in `src/db` darauf auf.
import { DatabaseSync } from "node:sqlite";

export type Database = DatabaseSync;

export interface OpenOptions {
  /** Schreibgeschützt öffnen; die Datei muss existieren. */
  readOnly?: boolean;
}

export function openDatabase(file: string, { readOnly = false }: OpenOptions = {}): Database {
  const db = new DatabaseSync(file, { readOnly, enableForeignKeyConstraints: true });
  if (!readOnly) db.exec("PRAGMA journal_mode = WAL");
  return db;
}
