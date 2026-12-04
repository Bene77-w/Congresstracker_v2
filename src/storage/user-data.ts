import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { openDatabase } from "./sqlite.ts";

/** Arten der Nutzerdaten: „gelesen“ (PTR-Meldungen und Meldungen) und gespeicherte Filter. */
export type UserDataKind = "gelesen" | "filter";

/**
 * Nutzerdaten: eine eigene SQLite-Datei mit genau einer Tabelle `(user_id, art, schlüssel, wert)`,
 * ohne Migrationen (ADR „Lesekopie wird neu gebaut statt migriert, Nutzerdaten liegen getrennt“).
 * Jeder Zugriff gilt einer `user_id`.
 */
export function openUserData(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  const db = openDatabase(file);
  db.exec(`CREATE TABLE IF NOT EXISTS nutzerdaten (
    user_id TEXT NOT NULL,
    art TEXT NOT NULL,
    schlüssel TEXT NOT NULL,
    wert TEXT NOT NULL,
    PRIMARY KEY (user_id, art, schlüssel)
  ) STRICT`);
  const upsert = db.prepare(
    "INSERT INTO nutzerdaten VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET wert = excluded.wert",
  );
  const remove = db.prepare("DELETE FROM nutzerdaten WHERE user_id = ? AND art = ? AND schlüssel = ?");
  const keys = db.prepare(
    "SELECT schlüssel AS key FROM nutzerdaten WHERE user_id = ? AND art = ? AND substr(schlüssel, 1, ?) = ? ORDER BY schlüssel",
  );

  return {
    /** Schlüssel einer Art, die mit `prefix` beginnen. */
    keys(userId: string, kind: UserDataKind, prefix: string): string[] {
      return keys.all(userId, kind, prefix.length, prefix).map((row) => String(row.key));
    },
    /** Setzt `wert` für alle Schlüssel oder entfernt sie (`null`), in einer Transaktion. */
    write(userId: string, kind: UserDataKind, entries: string[], value: string | null): void {
      db.exec("BEGIN IMMEDIATE");
      try {
        for (const key of entries) {
          if (value === null) remove.run(userId, kind, key);
          else upsert.run(userId, kind, key, value);
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

export type UserData = ReturnType<typeof openUserData>;
