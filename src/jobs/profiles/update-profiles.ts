import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Problem } from "../../shared/api.ts";
import {
  AUFBAUPHASE_DAYS,
  type Change,
  COMMITTEES_FILE,
  type CommitteeDirectory,
  type CommitteeValue,
  congressOf,
  congressOn,
  congressStart,
  MEMBERSHIP_FILE,
  type Seat,
} from "../../shared/committees.ts";
import {
  CONGRESS_119_START,
  LEGISLATOR_FILES,
  legislatorSchema,
  type ProfileFile,
  type ProfileValue,
  profileValueOf,
  unknownLegislatorFields,
} from "../../shared/legislators.ts";
import { hash16 } from "../../shared/trade-id.ts";
import {
  formatProblem,
  readCommittees,
  readMembership,
} from "../adapters/congress-legislators/committees.ts";
import {
  type SourceEntry,
  type SourceRepo,
  type SourceState,
  splitYamlList,
} from "../adapters/congress-legislators/source.ts";

/** Ab so vielen Tagen ohne neuen Quellstand entsteht eine Meldung. */
export const SOURCE_STALE_DAYS = 90;

/** Ein verarbeiteter Quellstand in der Liste des Daten-Repos. */
export interface ProcessedState {
  commit: string;
  zeitpunkt: string;
  /** Hash über die Git-Blobs der gelesenen Dateien: gleicher Hash, gleiche Eingabe. */
  hash: string;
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
 * Profil-Update (Spec #20, Politikerprofile): holt congress-legislators und spielt jeden neuen
 * Quellstand nacheinander ab. Je BioGuide-ID mit Amtszeit ab dem 119. Kongress wird eine neue
 * Version des Profilwerts angehängt, wenn er sich ändert. Ändert ein Quellstand die Ausschüsse oder
 * Mitgliedschaften, bekommen Verzeichnis und Profile je Ausschuss-Code eine Änderung (Eintritt,
 * Austritt, neuer Sitzwert). Nichts wird gelöscht. Fehlerhafte Einträge und unbekannte Felder werden
 * gemeldet, die gültigen übernommen; eine unlesbare Datei behält ihren vorigen Stand. Erst am Ende
 * wird die Liste der Quellstände fortgeschrieben, sodass ein abgebrochener Lauf beim nächsten Mal
 * dieselben Stände erneut und ohne doppelte Änderungen abspielt.
 */
export function updateProfiles(
  repo: SourceRepo,
  profilesDir: string,
  { now, laufId }: { now: Date; laufId: string },
): ProfileUpdateResult {
  const meldungen = new Map<string, Problem>();
  const report = (p: Problem) => {
    if (!meldungen.has(p.schluessel)) meldungen.set(p.schluessel, p);
  };
  try {
    return { quellstaende: replayStates(repo, profilesDir, now, report), meldungen: [...meldungen.values()] };
  } catch (error) {
    // Der Klon holt auch Blobs erst bei Bedarf übers Netz; ein Fehler kommt vor dem Schreiben.
    const fehler = error instanceof Error ? error.message.split("\n")[0] : String(error);
    report({
      schluessel: `profil-abruf-fehlgeschlagen:${laufId}`,
      zeitpunkt: now.toISOString(),
      titel: "Abruf von congress-legislators fehlgeschlagen",
      text: `${fehler}\n\nDie Profile bleiben auf dem Stand des letzten Laufs; der nächste Wochenlauf versucht es erneut. Lauf ${laufId}.`,
    });
    return { quellstaende: 0, fehler, meldungen: [...meldungen.values()] };
  }
}

/** Spielt die neuen Quellstände ab und schreibt die Ablage; liefert die Zahl der Quellstände. */
function replayStates(
  repo: SourceRepo,
  profilesDir: string,
  now: Date,
  report: (p: Problem) => void,
): number {
  const layout = profileLayout(profilesDir);
  const processed: ProcessedState[] = existsSync(layout.states)
    ? JSON.parse(readFileSync(layout.states, "utf8"))
    : [];
  repo.fetch();

  const after = processed.at(-1)?.commit ?? null;
  const states = repo.statesAfter(after);
  // Änderungen aus Quellständen, die nicht in der Liste stehen, schrieb ein abgebrochener Lauf; sie
  // werden verworfen und mit dem erneuten Abspielen wieder angelegt.
  const known = new Set(processed.map((p) => p.commit));
  const recorded = <T extends { quellstand: string }>(changes: T[]) =>
    changes.filter((c) => known.has(c.quellstand));
  const profiles = new Map(
    readProfiles(profilesDir).map((p) => [
      p.bioguide,
      {
        ...p,
        profil: recorded(p.profil),
        mitgliedschaften: Object.fromEntries(
          Object.entries(p.mitgliedschaften).map(([c, l]) => [c, recorded(l)]),
        ),
      },
    ]),
  );
  const changed = new Set<string>();
  const profileOf = (id: string) => {
    let profile = profiles.get(id);
    if (!profile) {
      profile = { bioguide: id, profil: [], mitgliedschaften: {} };
      profiles.set(id, profile);
    }
    return profile;
  };
  const directory = Object.fromEntries(
    Object.entries(readCommitteeDirectory(profilesDir)).map(([code, changes]) => [code, recorded(changes)]),
  );
  let directoryChanged = false;

  // Je Ausschuss-Code die Personen mit Sitz und ihre letzte Änderung.
  const seated = new Map<string, Map<string, Change<Seat>>>();
  for (const profile of profiles.values()) {
    for (const [code, changes] of Object.entries(profile.mitgliedschaften)) {
      const last = changes.at(-1);
      if (last?.wert) seated.set(code, (seated.get(code) ?? new Map()).set(profile.bioguide, last));
    }
  }

  // Ausschüsse und Mitgliedschaften werden nur gelesen, wenn ihr Blob sich gegenüber dem vorigen
  // Quellstand ändert: Der Kongress ihrer Codes ist der des ändernden Quellstands.
  const lastBlob: Record<string, string | null> = after ? repo.blobsAt(after) : {};
  const readChanged = <T>(
    state: SourceState,
    file: string,
    expected: string,
    read: (content: string) => T | null,
  ): T | null => {
    const blob = state.dateien[file] ?? null;
    if (file in lastBlob && lastBlob[file] === blob) return null;
    lastBlob[file] = blob;
    const result = blob === null ? null : read(repo.read(blob));
    if (!result) report(formatProblem(file, blob, state, expected));
    return result;
  };

  // Je Personendatei die zuletzt gelesenen Einträge; eine unlesbare Datei behält sie.
  const current = new Map<string, { blob: string | null; values: Map<string, ProfileValue> }>();
  const cache = new Map<string, SourceEntry>();
  for (const state of states) {
    for (const file of LEGISLATOR_FILES) {
      const blob = state.dateien[file] ?? null;
      if (current.get(file)?.blob === blob && blob !== null) continue;
      const values = readLegislators(repo, file, blob, state, cache, report);
      if (values) current.set(file, { blob, values });
    }
    // `current` vor `historical`: Wer in beiden steht, gilt mit seinem aktuellen Eintrag.
    const values = new Map<string, ProfileValue>();
    for (const file of [...LEGISLATOR_FILES].reverse())
      for (const [id, value] of current.get(file)?.values ?? []) values.set(id, value);

    for (const [id, wert] of values) {
      const profile = profileOf(id);
      if (isDeepStrictEqual(profile.profil.at(-1)?.wert, wert)) continue;
      profile.profil.push({ quellstand: state.commit, datum: state.datum, wert });
      changed.add(id);
    }

    const congress = congressOn(state.datum);
    const change = <T>(wert: T | null, datum = state.datum): Change<T> => ({
      quellstand: state.commit,
      datum,
      wert,
    });

    const committees = readChanged(state, COMMITTEES_FILE, "YAML-Liste von Ausschüssen", (content) =>
      readCommittees(content, congress, state, report),
    );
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

    const membership = readChanged(state, MEMBERSHIP_FILE, "Zuordnung von Ausschüssen zu Sitzen", (content) =>
      readMembership(content, congress, state, report),
    );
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
        if (isDeepStrictEqual(changes.at(-1)?.wert ?? null, seat)) continue;
        const entry = change(
          seat,
          changes.length === 0 ? entryDay(profile, congress, state.datum) : state.datum,
        );
        profile.mitgliedschaften[code] = [...changes, entry];
        before.set(id, entry);
        changed.add(id);
      }
      for (const id of [...before.keys()]) {
        if (list.werte.has(id) || list.geschuetzt.has(id)) continue;
        profileOf(id).mitgliedschaften[code]?.push(change<Seat>(null));
        before.delete(id);
        changed.add(id);
      }
      seated.set(code, before);
    }

    processed.push({
      commit: state.commit,
      zeitpunkt: state.zeitpunkt,
      hash: hash16(JSON.stringify(state.dateien)),
    });
  }

  mkdirSync(layout.persons, { recursive: true });
  for (const id of changed) writeJson(join(layout.persons, `${id}.json`), profiles.get(id));
  if (directoryChanged) writeJson(layout.committees, directory);
  if (states.length > 0) writeJson(layout.states, processed);

  // Die Mitgliedschaften ändern sich am seltensten (Median 36,5 Tage, höchstens 86): Ihr letzter
  // Quellstand bestimmt, ob die Quelle stillsteht.
  const last = repo.lastChange(MEMBERSHIP_FILE);
  const staleAt = last && Date.parse(last.zeitpunkt) + SOURCE_STALE_DAYS * 24 * 60 * 60_000;
  if (last && staleAt && now.getTime() > staleAt) {
    report({
      schluessel: `profil-quelle-unveraendert:${last.commit}`,
      zeitpunkt: new Date(staleAt).toISOString(),
      titel: `Mitgliedschaften seit ${SOURCE_STALE_DAYS} Tagen unverändert`,
      text: `congress-legislators hat ${MEMBERSHIP_FILE} zuletzt am ${last.zeitpunkt.slice(0, 10)} geändert (${last.commit.slice(0, 7)}). Wechsel seitdem fehlen in den Profilen, bis die Quelle nachträgt.`,
    });
  }
  return states.length;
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
    .reduce((latest, t) => (t.start > latest ? t.start : latest), start);
}

function emptyListProblem(code: string, before: Map<string, Change<Seat>>, state: SourceState): Problem {
  // Stabil, solange die Liste leer bleibt; nach Neubesetzung und erneutem Leeren ein neuer Schlüssel.
  const since = [...before.values()].reduce((a, c) => (c.datum > a ? c.datum : a), "");
  return {
    schluessel: `profil-liste-leer:${code}:${since}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Mitgliederliste von ${code} leer geworden`,
    text: `Im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum} hat ${code} keine Mitglieder mehr, im selben Kongress waren es ${before.size}. Die bisherigen Mitgliedschaften bleiben, bis die Quelle die Liste wieder füllt.`,
  };
}

/** Enthält der Eintrag eine Amtszeit oder Rolle, die nach Beginn des 119. Kongresses endet? */
const endsAfter119 = (text: string) =>
  [...text.matchAll(/\bend: ['"]?(\d{4}-\d{2}-\d{2})/g)].some(([, day]) => (day ?? "") > CONGRESS_119_START);

/** Liest die Profilwerte einer Datei eines Quellstands; `null`, wenn sie fehlt oder unlesbar ist. */
function readLegislators(
  repo: SourceRepo,
  file: string,
  blob: string | null,
  state: SourceState,
  cache: Map<string, SourceEntry>,
  report: (p: Problem) => void,
): Map<string, ProfileValue> | null {
  const entries = blob === null ? null : splitYamlList(repo.read(blob), endsAfter119, cache);
  if (!entries) {
    report(formatProblem(file, blob, state, "YAML-Liste von Personen"));
    return null;
  }
  const values = new Map<string, ProfileValue>();
  for (const entry of entries) {
    for (const field of entry.value === undefined ? [] : unknownLegislatorFields(entry.value)) {
      report({
        schluessel: `profil-neues-feld:${file}:${field}`,
        zeitpunkt: state.zeitpunkt,
        titel: `Neues Feld „${field}“ in ${file}`,
        text: `congress-legislators führt ein Feld, das das Profil-Update nicht kennt; es wird nicht übernommen. Zuerst gesehen im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum}.`,
      });
    }
    const parsed = entry.error === undefined ? legislatorSchema.safeParse(entry.value) : undefined;
    if (parsed?.success) {
      const value = profileValueOf(parsed.data);
      if (value) values.set(parsed.data.id.bioguide, value);
      continue;
    }
    const issues =
      entry.error ??
      parsed?.error.issues.map((i) => `${i.path.join(".") || "Eintrag"}: ${i.message}`).join("\n");
    report({
      schluessel: `profil-fehlerhafte-zeile:${file}:${hash16(entry.text)}`,
      zeitpunkt: state.zeitpunkt,
      titel: `Fehlerhafter Eintrag in ${file}`,
      text: `${issues}\n\nQuellstand ${state.commit.slice(0, 7)} vom ${state.datum}. Der Eintrag wird übersprungen, das Profil behält seinen bisherigen Stand.\n\n${entry.text.slice(0, 2000)}`,
    });
  }
  return values;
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
