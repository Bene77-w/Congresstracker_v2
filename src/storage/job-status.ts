import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Problem } from "../shared/api.ts";
import type { SourceSelection } from "../shared/sources.ts";
import type { Chamber } from "../shared/trade-id.ts";

/**
 * Job-Status (Glossar): Verlauf der Jobläufe außerhalb der Lesekopie, eine JSON-Zeile je Eintrag.
 * Jeder Lauf und der Wrapper auf dem Host hängen an, das Dashboard liest. Zeilenweise Text, damit
 * der Wrapper ohne weitere Werkzeuge schreiben kann und auch ein abgebrochener Lauf sichtbar wird.
 */
export type JobKind = "taeglich" | "woechentlich";

/**
 * Eintrag eines Laufs (Glossar), nicht des ganzen Joblaufs. Der gespeicherte Wert `joblauf` bleibt,
 * weil ältere Images ihn lesen: Nach einer Rückkehr zu einem älteren Image sähe deren Dashboard sonst
 * keinen Abruf mehr und meldete ihn als überfällig.
 */
export interface JobRunEntry {
  typ: "joblauf";
  lauf: string;
  art: JobKind;
  beginn: string;
  ende: string;
  /** Aktive Quelle je Teil; fehlt in Einträgen vor der Auswahl der Quellen (siehe {@link sourcesOf}). */
  quellen?: SourceSelection;
  /** Je Kammer, ob der Abruf der Trade-Quelle vollständig war. */
  abrufe: Partial<Record<Chamber, { vollstaendig: boolean; zeitgrenze: string; grund: string }>>;
  /** Profil-Update des Wochenjobs: neu verarbeitete Quellstände, Fehler beim Holen der Quelle. */
  profile?: { quellstaende: number; fehler?: string };
  lesekopie: "neu gebaut" | "fehlgeschlagen";
  fehler?: string;
  /** Gesetzt, wenn der Lauf vor dem ersten Abruf abbrach (ungültige Quelle, fehlender Zugang). */
  abgebrochen?: string;
  /** Probleme dieses Laufs für die Seite „Meldungen“. */
  meldungen: Problem[];
}

/**
 * Containerlauf, geschrieben vom Wrapper auf dem Host (`betrieb/joblauf.sh`) nach jedem `docker run`,
 * auch wenn der Container abbricht, bevor die Anwendung startet. Tag und SHA stammen aus den Labels des
 * Images, `unbekannt`, wenn es kein lokales Image gab.
 */
export interface ContainerRunEntry {
  typ: "container";
  beginn: string;
  ende: string;
  image: { tag: string; sha: string };
  exitCode: number;
}

export type JobStatusEntry = JobRunEntry | ContainerRunEntry;

/**
 * Quellen der Läufe, bevor die Quelle je Teil wählbar wurde. Eine historische Tatsache, die alte
 * Einträge deutet; sie gleicht nur zufällig dem heutigen Standard des Quellen-Verzeichnisses, der sich
 * ändern darf, ohne dass alte Läufe einer anderen Quelle zugerechnet werden.
 */
export const SOURCES_BEFORE_SELECTION: SourceSelection = {
  trades: "fmp",
  kurse: "fmp",
  sektor: "fmp",
  kongress: "congress-legislators",
};

/** Quelle je Teil eines Laufs; ältere Einträge gelten als FMP bzw. congress-legislators. */
export const sourcesOf = (entry: JobRunEntry): SourceSelection => entry.quellen ?? SOURCES_BEFORE_SELECTION;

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

/**
 * Ende des letzten Laufs, in dem jeder Trade-Abruf vollständig war; mit `tradeSource` nur Läufe mit
 * dieser Trade-Quelle (die der angezeigten Lesekopie), damit ein Wechsel die Anzeige nicht verfälscht.
 */
export function lastCompleteFetch(entries: readonly JobStatusEntry[], tradeSource?: string): string | null {
  let latest: string | null = null;
  for (const entry of entries) {
    if (entry.typ !== "joblauf") continue;
    if (tradeSource !== undefined && sourcesOf(entry).trades !== tradeSource) continue;
    const fetches = Object.values(entry.abrufe);
    if (fetches.length === 0 || !fetches.every((f) => f?.vollstaendig)) continue;
    if (latest === null || entry.ende > latest) latest = entry.ende;
  }
  return latest;
}

/**
 * Meldungen gescheiterter Containerläufe. Ein Image, das noch keinen Joblauf erfolgreich beendet hat,
 * ist neu: Sein Scheitern ergibt eine Meldung je Commit-SHA, damit man gezielt auf einen älteren Tag
 * zurückgehen kann. Scheitert ein bewährtes Image, ohne dass ein gescheiterter Neubau es erklärt
 * (Abbruch vor dem Start oder Absturz, auch im Wochenjob nach dem Tagesjob), ergibt das eine Meldung
 * je Lauf; den gescheiterten Neubau meldet der Eintrag des Laufs selbst.
 */
export function containerProblems(entries: readonly JobStatusEntry[]): Problem[] {
  const proven = new Set<string>();
  const problems: Problem[] = [];
  for (const entry of entries) {
    if (entry.typ !== "container") continue;
    const { tag, sha } = entry.image;
    if (entry.exitCode === 0) {
      proven.add(sha);
      continue;
    }
    const details = `Image-Tag ${tag}, Commit-SHA ${sha}, Exit-Code ${entry.exitCode}, Lauf von ${entry.beginn} bis ${entry.ende}.`;
    if (sha !== "unbekannt" && !proven.has(sha)) {
      problems.push({
        schluessel: `image-gescheitert:${sha}`,
        zeitpunkt: entry.ende,
        titel: "Job mit neuem Image gescheitert",
        text: `Der erste Joblauf mit diesem Image ist gescheitert; das Dashboard läuft weiter mit dem bisherigen Image. ${details}\n\nZurück geht es, indem man den Tag in den Einstellungen auf den Commit-SHA eines älteren Images festsetzt (README, Betrieb).`,
      });
      continue;
    }
    // Exit-Code 1 setzt die Anwendung selbst bei gescheitertem Neubau und meldet ihn; jeder andere
    // Abbruch, auch nach einem eingetragenen Tagesjob, wird hier gemeldet.
    const explained = entries.some(
      (e) =>
        e.typ === "joblauf" &&
        e.beginn >= entry.beginn &&
        e.beginn <= entry.ende &&
        e.lesekopie === "fehlgeschlagen",
    );
    if (explained) continue;
    problems.push({
      schluessel: `joblauf-abgebrochen:${entry.beginn}`,
      zeitpunkt: entry.ende,
      titel: "Joblauf abgebrochen",
      text: `Der Container endete mit einem Fehler, den kein Eintrag eines Laufs erklärt. ${details} Das Journal des Hosts (\`journalctl --user -u congresstracker-joblauf\`) nennt den Grund.`,
    });
  }
  return problems;
}
