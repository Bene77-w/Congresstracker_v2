import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Problem } from "../../shared/api.ts";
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
import { type SourceEntry, type SourceRepo, type SourceState, splitYamlList } from "./source.ts";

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
  return { persons: join(profilesDir, "politiker"), states: join(profilesDir, "quellstaende.json") };
}

/**
 * Profil-Update (Spec #20, Politikerprofile): holt congress-legislators und spielt jeden neuen
 * Quellstand nacheinander ab. Je BioGuide-ID mit Amtszeit ab dem 119. Kongress wird eine neue
 * Version des Profilwerts angehängt, wenn er sich ändert; nichts wird gelöscht. Fehlerhafte Einträge
 * und unbekannte Felder werden gemeldet, die gültigen übernommen; eine unlesbare Datei behält ihren
 * vorigen Stand. Erst am Ende wird die Liste der Quellstände fortgeschrieben, sodass ein
 * abgebrochener Lauf beim nächsten Mal dieselben Stände erneut und ohne doppelte Versionen abspielt.
 */
export function updateProfiles(
  repo: SourceRepo,
  profilesDir: string,
  { now, laufId }: { now: Date; laufId: string },
): ProfileUpdateResult {
  const layout = profileLayout(profilesDir);
  const meldungen = new Map<string, Problem>();
  const report = (p: Problem) => {
    if (!meldungen.has(p.schluessel)) meldungen.set(p.schluessel, p);
  };
  const processed: ProcessedState[] = existsSync(layout.states)
    ? JSON.parse(readFileSync(layout.states, "utf8"))
    : [];

  try {
    repo.fetch();
  } catch (error) {
    const fehler = error instanceof Error ? error.message.split("\n")[0] : String(error);
    report({
      schluessel: `profil-abruf-fehlgeschlagen:${laufId}`,
      zeitpunkt: now.toISOString(),
      titel: "Abruf von congress-legislators fehlgeschlagen",
      text: `${fehler}\n\nDie Profile bleiben auf dem Stand des letzten Laufs; der nächste Wochenlauf versucht es erneut. Lauf ${laufId}.`,
    });
    return { quellstaende: 0, fehler, meldungen: [...meldungen.values()] };
  }

  const states = repo.statesAfter(processed.at(-1)?.commit ?? null);
  const profiles = new Map<string, ProfileFile>();
  const changed = new Set<string>();
  const profileOf = (id: string) => {
    let profile = profiles.get(id);
    if (!profile) {
      const file = join(layout.persons, `${id}.json`);
      profile = existsSync(file)
        ? (JSON.parse(readFileSync(file, "utf8")) as ProfileFile)
        : { bioguide: id, profil: [] };
      profiles.set(id, profile);
    }
    return profile;
  };

  // Je Datei die zuletzt gelesenen Einträge; eine unlesbare Datei behält sie.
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
    processed.push({
      commit: state.commit,
      zeitpunkt: state.zeitpunkt,
      hash: hash16(JSON.stringify(state.dateien)),
    });
  }

  mkdirSync(layout.persons, { recursive: true });
  for (const id of changed) writeJson(join(layout.persons, `${id}.json`), profiles.get(id));
  if (states.length > 0) writeJson(layout.states, processed);

  const last = processed.at(-1);
  if (last && now.getTime() - Date.parse(last.zeitpunkt) > SOURCE_STALE_DAYS * 24 * 60 * 60_000) {
    report({
      schluessel: `profil-quelle-unveraendert:${last.commit}`,
      zeitpunkt: new Date(Date.parse(last.zeitpunkt) + SOURCE_STALE_DAYS * 24 * 60 * 60_000).toISOString(),
      titel: `congress-legislators seit ${SOURCE_STALE_DAYS} Tagen unverändert`,
      text: `Der letzte Quellstand ${last.commit.slice(0, 7)} ist vom ${last.zeitpunkt.slice(0, 10)}. Wechsel seitdem fehlen in den Profilen, bis die Quelle nachträgt.`,
    });
  }
  return { quellstaende: states.length, meldungen: [...meldungen.values()] };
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
    report({
      schluessel: `profil-format:${file}:${blob ?? "fehlt"}`,
      zeitpunkt: state.zeitpunkt,
      titel: `Format von ${file} geändert`,
      text: `Im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum} ist ${file} ${blob === null ? "nicht vorhanden" : "keine YAML-Liste von Personen"}. Bis ein lesbarer Stand kommt, gilt der vorige.`,
    });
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
