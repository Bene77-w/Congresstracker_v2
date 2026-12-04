import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Problem } from "../shared/api.ts";
import type { Chamber } from "../shared/trade-id.ts";

/**
 * Job-Status (Glossar): Verlauf der Jobläufe außerhalb der Lesekopie, eine JSON-Zeile je Eintrag.
 * Der Joblauf und der Wrapper auf dem Host hängen an, das Dashboard liest. Zeilenweise Text, damit
 * der Wrapper ohne weitere Werkzeuge schreiben kann und auch ein abgebrochener Lauf sichtbar wird.
 */
export type JobKind = "taeglich" | "woechentlich";

export interface JobRunEntry {
  typ: "joblauf";
  lauf: string;
  art: JobKind;
  beginn: string;
  ende: string;
  /** Je Trade-Endpunkt, ob der Abruf vollständig war. */
  abrufe: Partial<Record<Chamber, { vollstaendig: boolean; zeitgrenze: string; grund: string }>>;
  /** Profil-Update des Wochenjobs: neu verarbeitete Quellstände, Fehler beim Holen der Quelle. */
  profile?: { quellstaende: number; fehler?: string };
  lesekopie: "neu gebaut" | "fehlgeschlagen";
  fehler?: string;
  /** Probleme dieses Laufs für die Seite „Meldungen“. */
  meldungen: Problem[];
}

export type JobStatusEntry = JobRunEntry;

export function appendJobStatus(file: string, entry: JobStatusEntry): void {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

/** Liest alle Einträge; unlesbare Zeilen (etwa ein abgebrochener Schreibvorgang) werden übersprungen. */
export function readJobStatus(file: string): JobStatusEntry[] {
  if (!existsSync(file)) return [];
  const entries: JobStatusEntry[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line) as JobStatusEntry);
    } catch {
      // unvollständige Zeile
    }
  }
  return entries;
}

/** Ende des letzten Laufs, in dem jeder Trade-Abruf vollständig war. */
export function lastCompleteFetch(entries: readonly JobStatusEntry[]): string | null {
  let latest: string | null = null;
  for (const entry of entries) {
    if (entry.typ !== "joblauf") continue;
    const fetches = Object.values(entry.abrufe);
    if (fetches.length === 0 || !fetches.every((f) => f?.vollstaendig)) continue;
    if (latest === null || entry.ende > latest) latest = entry.ende;
  }
  return latest;
}
