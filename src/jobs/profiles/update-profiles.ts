import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Problem } from "../../shared/api.ts";
import {
  AUFBAUPHASE_DAYS,
  type Change,
  type CommitteeDirectory,
  type CommitteeValue,
  congressOf,
  congressOn,
  congressStart,
  roleOf,
  type Seat,
  seatEquals,
} from "../../shared/committees.ts";
import { laterDay } from "../../shared/dates.ts";
import type { ProfileFile } from "../../shared/legislators.ts";
import { SOURCES_BEFORE_SELECTION } from "../../storage/job-status.ts";
import type { CongressPort, CongressSnapshot } from "../sources.ts";

/** Ab so vielen Tagen ohne neuen Quellstand entsteht eine Meldung. */
export const SOURCE_STALE_DAYS = 90;

/**
 * Ein verarbeiteter Quellstand in der Liste des Daten-Repos (Cursor je Quelle). Einträge vor #49
 * haben nur `commit` und gehören zu congress-legislators; ihre Änderungen verweisen auf den Commit,
 * neuere auf `<quelle>:<stand>`.
 */
export type ProcessedState = {
  zeitpunkt: string;
  /** Hash über die Eingabe: gleicher Hash, gleiche Eingabe. */
  hash: string;
} & (
  | {
      quelle: string;
      stand: string;
      /** Lauf, in dem die Quelle gewechselt wurde: Derselbe Stand kann so mehrmals eingetragen sein. */
      wechsel?: string;
    }
  | { commit: string }
);

/** Quelle, Stand und Verweis (`quellstand` der Änderungen) eines verarbeiteten Quellstands. */
export function stateOf(state: ProcessedState): { quelle: string; stand: string; ref: string } {
  if ("commit" in state)
    return { quelle: SOURCES_BEFORE_SELECTION.kongress, stand: state.commit, ref: state.commit };
  const ref = `${state.quelle}:${state.stand}${state.wechsel ? `@${state.wechsel}` : ""}`;
  return { quelle: state.quelle, stand: state.stand, ref };
}

/** Die Liste der verarbeiteten Quellstände. */
export function readProcessedStates(profilesDir: string): ProcessedState[] {
  const { states } = profileLayout(profilesDir);
  return existsSync(states) ? JSON.parse(readFileSync(states, "utf8")) : [];
}

/** Aktive Kongress-Quelle; `labelOf` nennt eine frühere Quelle in der Wechselmeldung beim Anzeigenamen. */
export interface ProfileSource {
  name: string;
  label: string;
  labelOf?: (name: string) => string;
}

export interface ProfileUpdateResult {
  /** Anzahl neu verarbeiteter Quellstände. */
  quellstaende: number;
  /** Gesetzt, wenn die Quelle nicht geholt werden konnte. */
  fehler?: string | undefined;
  meldungen: Problem[];
}

/** Ablage der Profile im Daten-Repo. */
export function profileLayout(profilesDir: string) {
  return {
    persons: join(profilesDir, "politiker"),
    committees: join(profilesDir, "ausschuesse.json"),
    states: join(profilesDir, "quellstaende.json"),
    corrections: join(profilesDir, "korrekturen.json"),
  };
}

/**
 * Profil-Update (Spec #20, Politikerprofile; #49): holt die Kongress-Quelle und spielt jeden neuen
 * Quellstand nacheinander ab. War zuletzt eine andere Quelle aktiv, liefert die Quelle nur ihren
 * aktuellen Stand; Unterschiede zum gespeicherten Stand gelten ab dessen Tag, eine Meldung nennt ihre
 * Zahl. Je BioGuide-ID mit Amtszeit ab dem 119. Kongress wird eine neue
 * Version des Profilwerts angehängt, wenn er sich ändert. Ändert ein Quellstand die Ausschüsse oder
 * Mitgliedschaften, bekommen Verzeichnis und Profile je Ausschuss-Code eine Änderung (Eintritt,
 * Austritt, neuer Sitzwert). Nichts wird gelöscht. Fehlerhafte Einträge und unbekannte Felder werden
 * gemeldet, die gültigen übernommen; eine unlesbare Datei behält ihren vorigen Stand. Erst am Ende
 * wird die Liste der Quellstände fortgeschrieben, sodass ein abgebrochener Lauf beim nächsten Mal
 * dieselben Stände erneut und ohne doppelte Änderungen abspielt.
 */
export function updateProfiles(
  port: CongressPort,
  source: ProfileSource,
  profilesDir: string,
  { now, laufId }: { now: Date; laufId: string },
): ProfileUpdateResult {
  const meldungen = new Map<string, Problem>();
  const report = (p: Problem) => {
    if (!meldungen.has(p.schluessel)) meldungen.set(p.schluessel, p);
  };
  try {
    return {
      quellstaende: replayStates(port, source, profilesDir, { now, laufId }, report),
      meldungen: [...meldungen.values()],
    };
  } catch (error) {
    // Der Klon holt auch Blobs erst bei Bedarf übers Netz; ein Fehler kommt vor dem Schreiben.
    const fehler = error instanceof Error ? error.message.split("\n")[0] : String(error);
    report({
      schluessel: `profil-abruf-fehlgeschlagen:${laufId}`,
      zeitpunkt: now.toISOString(),
      titel: `Abruf von ${source.label} fehlgeschlagen`,
      text: `${fehler}\n\nDie Profile bleiben auf dem Stand des letzten Laufs; der nächste Wochenlauf versucht es erneut. Lauf ${laufId}.`,
    });
    return { quellstaende: 0, fehler, meldungen: [...meldungen.values()] };
  }
}

/** Spielt die neuen Quellstände ab und schreibt die Ablage; liefert die Zahl der Quellstände. */
function replayStates(
  port: CongressPort,
  source: ProfileSource,
  profilesDir: string,
  { now, laufId }: { now: Date; laufId: string },
  report: (p: Problem) => void,
): number {
  const layout = profileLayout(profilesDir);
  const processed = readProcessedStates(profilesDir);
  // Cursor: Nur wenn der letzte verarbeitete Stand von dieser Quelle stammt, geht es danach weiter.
  // Sonst ist sie neu aktiv (auch nach einem Rückwechsel) und liefert nur ihren aktuellen Stand.
  const last = processed.at(-1);
  const switched = last !== undefined && stateOf(last).quelle !== source.name;
  const after = last && !switched ? stateOf(last).stand : null;

  // Änderungen aus Quellständen, die nicht in der Liste stehen, schrieb ein abgebrochener Lauf; sie
  // werden verworfen und mit dem erneuten Abspielen wieder angelegt.
  const known = new Set(processed.map((p) => stateOf(p).ref));
  // Was dabei etwas verliert, wird neu geschrieben (leere Listen entfallen), auch wenn der erneute
  // Lauf es nicht wieder anlegt (etwa weil die Quelle nach einem abgebrochenen Wechsel einen anderen
  // aktuellen Stand liefert).
  const changed = new Set<string>();
  let directoryChanged = false;
  const recorded = <T extends { quellstand: string }>(changes: T[], dropped: () => void) => {
    const kept = changes.filter((c) => known.has(c.quellstand));
    if (kept.length < changes.length) dropped();
    return kept;
  };
  const profiles = new Map(
    readProfiles(profilesDir).map((p): [string, ProfileFile] => {
      const dropped = () => changed.add(p.bioguide);
      const mitgliedschaften = Object.entries(p.mitgliedschaften)
        .map(([c, l]) => [c, recorded(l, dropped)] as const)
        .filter(([, l]) => l.length > 0);
      return [
        p.bioguide,
        { ...p, profil: recorded(p.profil, dropped), mitgliedschaften: Object.fromEntries(mitgliedschaften) },
      ];
    }),
  );
  const profileOf = (id: string) => {
    let profile = profiles.get(id);
    if (!profile) {
      profile = { bioguide: id, profil: [], mitgliedschaften: {} };
      profiles.set(id, profile);
    }
    return profile;
  };
  const directory = Object.fromEntries(
    Object.entries(readCommitteeDirectory(profilesDir))
      .map(
        ([code, changes]) =>
          [
            code,
            recorded(changes, () => {
              directoryChanged = true;
            }),
          ] as const,
      )
      .filter(([, changes]) => changes.length > 0),
  );

  // Je Ausschuss-Code die Personen mit Sitz und ihre letzte Änderung.
  const seated = new Map<string, Map<string, Change<Seat>>>();
  for (const profile of profiles.values()) {
    for (const [code, changes] of Object.entries(profile.mitgliedschaften)) {
      const last = changes.at(-1);
      if (last?.wert) seated.set(code, (seated.get(code) ?? new Map()).set(profile.bioguide, last));
    }
  }

  // Nach einem Wechsel gelten Unterschiede frühestens ab der letzten gespeicherten Änderung. Sonst
  // stünde eine Änderung vor dem Verlauf der vorigen Quelle (die Listen sind nach Datum geordnet), etwa
  // beim Rückwechsel zu einer Quelle, deren aktueller Stand älter ist als der letzte der anderen.
  const floor = switched
    ? [
        ...[...profiles.values()].flatMap((p) => [p.profil, ...Object.values(p.mitgliedschaften)]),
        ...Object.values(directory),
      ]
        .map((changes) => changes.at(-1)?.datum ?? "")
        .sort()
        .at(-1)
    : undefined;

  let count = 0;
  const switchedPersons = new Set<string>();
  let switchedSeats = 0;
  let switchState: (CongressSnapshot & { tag: string }) | undefined;
  for (const state of port.snapshots({ nach: after, nurAktuell: switched }, report)) {
    count++;
    const entry: ProcessedState = {
      quelle: source.name,
      stand: state.stand,
      ...(switched ? { wechsel: laufId } : {}),
      zeitpunkt: state.zeitpunkt,
      hash: state.hash,
    };
    const { ref } = stateOf(entry);
    const day = laterDay(state.datum, floor ?? "");
    for (const [id, wert] of state.personen) {
      const profile = profileOf(id);
      if (isDeepStrictEqual(profile.profil.at(-1)?.wert, wert)) continue;
      profile.profil.push({ quellstand: ref, datum: day, wert });
      changed.add(id);
      if (switched) switchedPersons.add(id);
    }

    const congress = congressOn(state.datum);
    const change = <T>(wert: T | null, datum = day): Change<T> => ({ quellstand: ref, datum, wert });

    const committees = state.ausschuesse;
    if (committees) {
      for (const [code, wert] of committees.werte) {
        const changes = directory[code] ?? [];
        if (isDeepStrictEqual(changes.at(-1)?.wert, wert)) continue;
        directory[code] = [...changes, change(wert)];
        directoryChanged = true;
      }
      for (const [code, changes] of Object.entries(directory)) {
        const kept = [...committees.geschuetzt].some((c) => code.startsWith(c));
        if (congressOf(code) !== congress || committees.werte.has(code) || kept || !changes.at(-1)?.wert)
          continue;
        changes.push(change<CommitteeValue>(null));
        directoryChanged = true;
      }
    }

    const membership = state.sitze;
    for (const [code, list] of membership ?? [])
      for (const seat of list.werte.values())
        if (roleOf(seat.title) === null) report(unknownTitleProblem(seat.title ?? "", code, state));
    const codes = new Set([
      ...(membership?.keys() ?? []),
      ...[...seated.keys()].filter((c) => congressOf(c) === congress),
    ]);
    for (const code of membership ? codes : []) {
      const list = membership?.get(code) ?? { werte: new Map<string, Seat>(), geschuetzt: new Set<string>() };
      const before = seated.get(code) ?? new Map<string, Change<Seat>>();
      if (list.werte.size === 0 && list.geschuetzt.size === 0 && before.size > 0) {
        report(emptyListProblem(code, before, state));
        continue;
      }
      for (const [id, seat] of list.werte) {
        const profile = profileOf(id);
        const changes = profile.mitgliedschaften[code] ?? [];
        // Titelvarianten derselben Rolle sind kein neuer Sitz; der gespeicherte Titel bleibt.
        if (seatEquals(changes.at(-1)?.wert ?? null, seat)) continue;
        const added = change(
          seat,
          changes.length === 0 && port.aufbauphase ? entryDay(profile, congress, day) : day,
        );
        profile.mitgliedschaften[code] = [...changes, added];
        before.set(id, added);
        changed.add(id);
        if (switched) switchedSeats++;
      }
      for (const id of [...before.keys()]) {
        if (list.werte.has(id) || list.geschuetzt.has(id)) continue;
        profileOf(id).mitgliedschaften[code]?.push(change<Seat>(null));
        before.delete(id);
        changed.add(id);
        if (switched) switchedSeats++;
      }
      seated.set(code, before);
    }

    processed.push(entry);
    switchState = { ...state, tag: day };
  }

  mkdirSync(layout.persons, { recursive: true });
  for (const id of changed) writeJson(join(layout.persons, `${id}.json`), profiles.get(id));
  if (directoryChanged) writeJson(layout.committees, directory);
  if (count > 0) writeJson(layout.states, processed);

  if (switched && last) {
    const previous = source.labelOf?.(stateOf(last).quelle) ?? stateOf(last).quelle;
    // Der Wechsel geschieht jetzt; der Stand der neuen Quelle kann viel älter sein.
    if (switchState)
      report({
        schluessel: `kongress-quelle-gewechselt:${source.name}:${laufId}`,
        zeitpunkt: now.toISOString(),
        titel: `Kongress-Quelle gewechselt: ${source.label}`,
        text: `Statt ${previous} ist ${source.label} die Kongress-Quelle. Ihr aktueller Stand ${switchState.stand} vom ${switchState.datum} weicht bei ${switchedPersons.size} Personen und ${switchedSeats} Sitzen vom gespeicherten Stand ab; diese Änderungen gelten ab dem ${switchState.tag}. Frühere Stände dieser Quelle werden nicht nachgespielt.`,
      });
    else
      report({
        // Stabil, solange die neue Quelle keinen Stand liefert.
        schluessel: `kongress-quelle-ohne-stand:${source.name}:${stateOf(last).ref}`,
        zeitpunkt: now.toISOString(),
        titel: `Kongress-Quelle ${source.label} liefert keinen Stand`,
        text: `Statt ${previous} ist ${source.label} die Kongress-Quelle, sie liefert aber keinen Stand. Die Profile bleiben auf dem Stand von ${previous}; der nächste Wochenlauf versucht es erneut. Lauf ${laufId}.`,
      });
  }

  const latest = port.letzteAenderung();
  const staleAt = latest && Date.parse(latest.zeitpunkt) + SOURCE_STALE_DAYS * 24 * 60 * 60_000;
  if (latest && staleAt && now.getTime() > staleAt) {
    report({
      schluessel: `profil-quelle-unveraendert:${latest.stand}`,
      zeitpunkt: new Date(staleAt).toISOString(),
      titel: `Mitgliedschaften seit ${SOURCE_STALE_DAYS} Tagen unverändert`,
      text: `${source.label} hat ${latest.was} zuletzt am ${latest.zeitpunkt.slice(0, 10)} geändert (${latest.stand.slice(0, 7)}). Wechsel seitdem fehlen in den Profilen, bis die Quelle nachträgt.`,
    });
  }
  return count;
}

/**
 * Tag eines ersten Eintritts: in der Aufbauphase der Kongressbeginn oder der spätere Amtsantritt,
 * sonst das Commit-Datum.
 */
function entryDay(profile: ProfileFile, congress: number, day: string): string {
  const start = congressStart(congress);
  const phaseEnd = new Date(Date.parse(start) + AUFBAUPHASE_DAYS * 24 * 60 * 60_000)
    .toISOString()
    .slice(0, 10);
  if (day >= phaseEnd) return day;
  const terms = profile.profil.at(-1)?.wert.terms ?? [];
  return terms
    .filter((t) => t.start <= day && t.end > start)
    .reduce((latest, t) => laterDay(latest, t.start), start);
}

function emptyListProblem(code: string, before: Map<string, Change<Seat>>, state: CongressSnapshot): Problem {
  // Stabil, solange die Liste leer bleibt; nach Neubesetzung und erneutem Leeren ein neuer Schlüssel.
  const since = [...before.values()].reduce((a, c) => laterDay(a, c.datum), "");
  return {
    schluessel: `profil-liste-leer:${code}:${since}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Mitgliederliste von ${code} leer geworden`,
    text: `Im Quellstand ${state.stand.slice(0, 7)} vom ${state.datum} hat ${code} keine Mitglieder mehr, im selben Kongress waren es ${before.size}. Die bisherigen Mitgliedschaften bleiben, bis die Quelle die Liste wieder füllt.`,
  };
}

function unknownTitleProblem(title: string, code: string, state: CongressSnapshot): Problem {
  return {
    schluessel: `profil-unbekannter-titel:${title}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Unbekannter Rollentitel „${title}“`,
    text: `Der Titel wird gespeichert und angezeigt, aber keiner Rolle zugeordnet. Zuerst gesehen in ${code.slice(code.indexOf(":") + 1)} im Quellstand ${state.stand.slice(0, 7)} vom ${state.datum}.`,
  };
}

function writeJson(file: string, value: unknown) {
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

/** Alle Profile des Daten-Repos. */
export function readProfiles(profilesDir: string): ProfileFile[] {
  const { persons } = profileLayout(profilesDir);
  if (!existsSync(persons)) return [];
  return readdirSync(persons)
    .filter((name) => name.endsWith(".json"))
    .map((name) => JSON.parse(readFileSync(join(persons, name), "utf8")) as ProfileFile);
}

/** Das Ausschussverzeichnis des Daten-Repos. */
export function readCommitteeDirectory(profilesDir: string): CommitteeDirectory {
  const { committees } = profileLayout(profilesDir);
  return existsSync(committees) ? JSON.parse(readFileSync(committees, "utf8")) : {};
}
