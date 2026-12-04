import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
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
  const entries = db.prepare(
    "SELECT schlüssel AS key, wert AS value FROM nutzerdaten WHERE user_id = ? AND art = ? AND substr(schlüssel, 1, ?) = ? ORDER BY schlüssel",
  );

  return {
    /** Schlüssel und Werte einer Art, deren Schlüssel mit `prefix` beginnt, nach Schlüssel geordnet. */
    entries(userId: string, kind: UserDataKind, prefix = ""): { key: string; value: string }[] {
      return entries
        .all(userId, kind, prefix.length, prefix)
        .map((row) => ({ key: String(row.key), value: String(row.value) }));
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

/**
 * Sichert die Nutzerdaten per `VACUUM INTO` nach `target`, als konsistenten Stand auch während das
 * Dashboard schreibt. Die Sicherung wird nur ersetzt, wenn sich ihr Inhalt geändert hat; `VACUUM INTO`
 * schreibt gleichen Inhalt byte-gleich. Ohne Nutzerdaten gibt es nichts zu sichern.
 */
export function backupUserData(file: string, target: string): void {
  if (!existsSync(file)) return;
  mkdirSync(dirname(target), { recursive: true });
  const fresh = `${target}.neu`;
  rmSync(fresh, { force: true });
  const db = openDatabase(file, { readOnly: true });
  try {
    db.prepare("VACUUM INTO ?").run(fresh);
  } finally {
    db.close();
  }
  if (existsSync(target) && readFileSync(target).equals(readFileSync(fresh))) rmSync(fresh);
  else renameSync(fresh, target);
}
