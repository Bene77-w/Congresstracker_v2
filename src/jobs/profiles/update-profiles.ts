import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Problem } from "../../shared/api.ts";
import {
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
import { addDays, laterDay } from "../../shared/dates.ts";
import type { ProfileFile } from "../../shared/legislators.ts";
import { SOURCES_BEFORE_SELECTION } from "../../storage/job-status.ts";
import type { CongressArea, CongressPort, CongressSnapshot } from "../sources.ts";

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
  /** Gesetzt, wenn der Stand in der Aufbauphase liegt: Ausschüsse und Sitze wurden nicht übernommen. */
  aufbauphase?: PendingTakeover;
} & (
  | {
      quelle: string;
      stand: string;
      /** Lauf, in dem die Quelle gewechselt wurde: Derselbe Stand kann so mehrmals eingetragen sein. */
      wechsel?: string;
    }
  | { commit: string }
);

/** Stand der Übernahme in der Aufbauphase, für die Mitteilung. */
export interface PendingTakeover {
  kongress: number;
  /** Sitze im Stand. */
  sitze: number;
  /** Sitze im letzten nicht leeren Stand vor Kongressbeginn; `null`, wenn der Bestand keinen hat. */
  bezug: number | null;
  neueAbgeordnete: boolean;
}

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
 * Austritt, neuer Sitzwert); ins Verzeichnis kommt ein Code erst mit Sitzen. In der Aufbauphase
 * eines Kongresses (Glossar) bleiben Ausschüsse und Sitze liegen, bis der Übernahme-Stand sie ab
 * Kongressbeginn übernimmt. Nichts wird gelöscht. Fehlerhafte Einträge und unbekannte Felder werden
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

  // Inhalt der Quelle im zuletzt gelesenen Stand, Codes ohne Kongress.
  let sourceCommittees: CongressArea<CommitteeValue> | null = null;
  let sourceSeats: ReadonlyMap<string, CongressArea<Seat>> | null = null;
  // Kongresse mit Ausschüssen oder Sitzen sind übernommen; Bezug der Übernahme je Kongress.
  const takenOver = new Set(
    [
      ...Object.keys(directory),
      ...[...profiles.values()].flatMap((p) => Object.keys(p.mitgliedschaften)),
    ].map(congressOf),
  );
  const references = new Map<number, number | null>();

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

    // Der erste Stand eines Abrufs liefert alle lesbaren Bereiche; danach nur geänderte.
    if (state.ausschuesse) sourceCommittees = state.ausschuesse;
    if (state.sitze) sourceSeats = state.sitze;
    const congress = congressOn(state.datum);
    const codeOf = (id: string) => `${congress}:${id}`;
    const change = <T>(wert: T | null, datum = day): Change<T> => ({ quellstand: ref, datum, wert });

    /** Übernimmt die Sitze der Listen; `dayOf` ist der Tag eines Eintritts. */
    const applySeats = (
      lists: ReadonlyMap<string, CongressArea<Seat>>,
      dayOf: (p: ProfileFile) => string,
    ) => {
      for (const [id, list] of lists)
        for (const seat of list.werte.values())
          if (roleOf(seat.title) === null) report(unknownTitleProblem(seat.title ?? "", codeOf(id), state));
      const codes = new Set([
        ...[...lists.keys()].map(codeOf),
        ...[...seated.keys()].filter((c) => congressOf(c) === congress),
      ]);
      for (const code of codes) {
        const list = lists.get(thomasIdOf(code)) ?? { werte: new Map<string, Seat>(), geschuetzt: new Set() };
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
          const added = change(seat, dayOf(profile));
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
    };

    /**
     * Gleicht das Verzeichnis mit der Quelle ab: Ein Code des Kongresses kommt hinein, sobald er oder
     * einer seiner Unterausschüsse Sitze hat; danach folgt er der Quelle bis „nicht mehr geführt“.
     */
    const syncDirectory = (datum: string) => {
      if (!sourceCommittees) return;
      const { werte, geschuetzt } = sourceCommittees;
      const withSeats = [...seated]
        .filter(([c, s]) => congressOf(c) === congress && s.size > 0)
        .map(([c]) => c);
      const codes = new Set([
        ...Object.keys(directory).filter((c) => congressOf(c) === congress),
        ...withSeats,
      ]);
      for (const code of withSeats) {
        const parent = werte.get(thomasIdOf(code))?.oberausschuss;
        if (parent) codes.add(codeOf(parent));
      }
      for (const code of [...codes].sort()) {
        const id = thomasIdOf(code);
        const value = werte.get(id);
        const changes = directory[code] ?? [];
        if (!value) {
          // Ein fehlerhafter Eintrag (auch eines Oberausschusses) behält seinen Stand; die Quelle meldet ihn.
          const broken = [...geschuetzt].some((g) => id.startsWith(g));
          if (broken || !changes.at(-1)?.wert) {
            if (!broken && changes.length === 0) report(missingCommitteeProblem(code, state));
            continue;
          }
        }
        const wert: CommitteeValue | null = value
          ? { ...value, ...(value.oberausschuss && { oberausschuss: codeOf(value.oberausschuss) }) }
          : null;
        if (isDeepStrictEqual(changes.at(-1)?.wert ?? null, wert)) continue;
        directory[code] = [...changes, change(wert, datum)];
        directoryChanged = true;
      }
    };

    // Die Aufbauphase gilt nur für Kongresse, deren Beginn der Bestand miterlebt (vor Ablauf der Frist).
    const firstDay = (processed[0]?.zeitpunkt ?? state.zeitpunkt).slice(0, 10);
    const deadline = addDays(congressStart(congress), TAKEOVER_DEADLINE_DAYS);
    if (port.aufbauphase && !takenOver.has(congress) && firstDay < deadline) {
      // Aufbauphase (Glossar): Ausschüsse und Sitze erst mit dem Übernahme-Stand, dann ab Kongressbeginn.
      if (!references.has(congress)) references.set(congress, port.aufbauphase.sitzeVor(congress));
      const check = takeoverCheck(sourceSeats, state, congress, references.get(congress) ?? null);
      if (!check.uebernahme) {
        processed.push({ ...entry, aufbauphase: check.stand });
        switchState = { ...state, tag: day };
        continue;
      }
      takenOver.add(congress);
      const start = laterDay(congressStart(congress), floor ?? "");
      applySeats(sourceSeats ?? new Map(), (profile) =>
        laterDay(takeoverDay(profile, congress, state.datum), start),
      );
      syncDirectory(start);
    } else {
      // Eine ganz leere Mitgliedsdatei (vor Kongressbeginn geleert) ist ein Ereignis, nicht eines je Liste.
      const open = [...seated].filter(([c, s]) => congressOf(c) === congress && s.size > 0);
      const emptied = [...(state.sitze?.values() ?? [])].every((l) => l.werte.size + l.geschuetzt.size === 0);
      if (state.sitze && emptied && open.length > 0) report(emptyFileProblem(open, state));
      else if (state.sitze) applySeats(state.sitze, () => day);
      syncDirectory(day);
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

/** Anteil der Sitze des Vorkongresses, ab dem ein Stand als vollständig gilt (Glossar: Übernahme-Stand). */
const TAKEOVER_SHARE = 0.9;
/** Ab so vielen Tagen nach Kongressbeginn genügt ein Stand mit neuen Abgeordneten. */
const TAKEOVER_DEADLINE_DAYS = 240;

/** Code ohne Kongress (`thomas_id`), wie die Quelle ihn liefert. */
const thomasIdOf = (code: string) => code.slice(code.indexOf(":") + 1);

/**
 * Prüft einen Stand in der Aufbauphase: Er ist Übernahme-Stand, wenn seine Sitze einen neuen
 * Abgeordneten enthalten (ohne Amtszeit im Vorkongress) und mindestens 90 % der Sitze des
 * Vorkongresses (`bezug`, ohne Bezug genügt der neue Abgeordnete) oder die Frist verstrichen ist.
 */
function takeoverCheck(
  lists: ReadonlyMap<string, CongressArea<Seat>> | null,
  { personen, datum }: CongressSnapshot,
  kongress: number,
  bezug: number | null,
): { stand: PendingTakeover; uebernahme: boolean } {
  const ids = [...(lists?.values() ?? [])].flatMap((list) => [...list.werte.keys()]);
  const start = congressStart(kongress);
  const previous = congressStart(kongress - 1);
  const neueAbgeordnete = ids.some((id) => {
    const value = personen.get(id);
    return value !== undefined && !value.terms.some((t) => t.start < start && t.end > previous);
  });
  const stand: PendingTakeover = { kongress, sitze: ids.length, bezug, neueAbgeordnete };
  const complete = bezug === null || ids.length >= TAKEOVER_SHARE * bezug;
  const late = datum >= addDays(start, TAKEOVER_DEADLINE_DAYS);
  return { stand, uebernahme: neueAbgeordnete && (complete || late) };
}

/** Tag eines Eintritts im Übernahme-Stand: Kongressbeginn oder der spätere Amtsantritt bis `datum`. */
function takeoverDay(profile: ProfileFile, congress: number, datum: string): string {
  const start = congressStart(congress);
  const terms = profile.profil.at(-1)?.wert.terms ?? [];
  return terms
    .filter((t) => t.start <= datum && t.end > start)
    .reduce((latest, t) => laterDay(latest, t.start), start);
}

const longDay = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("de-DE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * Mitteilung, solange der jüngste Quellstand in der Aufbauphase liegt (Glossar), mit den Zahlen
 * dieses Stands; mit der Übernahme entfällt sie. `heute` ist der Tag des Neubaus.
 */
export function pendingTakeoverProblem(
  profilesDir: string,
  sourceLabel: string,
  heute: string,
): Problem | null {
  const last = readProcessedStates(profilesDir).at(-1);
  const pending = last?.aufbauphase;
  if (!last || !pending) return null;
  const { kongress, sitze, bezug, neueAbgeordnete } = pending;
  const start = longDay(congressStart(kongress));
  const deadline = addDays(congressStart(kongress), TAKEOVER_DEADLINE_DAYS);
  const number = (n: number) => n.toLocaleString("de-DE");
  const current = [
    bezug === null ? `${number(sitze)} Sitze` : `${number(sitze)} von ${number(bezug)} Sitzen`,
    ...(neueAbgeordnete ? [] : ["noch ohne neue Abgeordnete"]),
  ].join(", ");
  const until =
    heute < deadline
      ? `spätestens am ${longDay(deadline)} wird der dann vorliegende Stand übernommen`
      : `seit dem ${longDay(deadline)} genügt der nächste Stand mit neuen Abgeordneten`;
  return {
    schluessel: `profil-kongresswechsel-offen:${kongress}`,
    zeitpunkt: last.zeitpunkt,
    titel: `Ausschüsse des ${kongress}. Kongresses noch nicht übernommen`,
    text: `Der ${kongress}. Kongress hat am ${start} begonnen, ${sourceLabel} trägt seine Ausschüsse und Mitgliedschaften aber erst nach Wochen bis Monaten vollständig ein. Bis dahin zeigt das Dashboard für den neuen Kongress keine Ausschüsse, und Trades ab dem ${start} haben keine Ausschüsse am Handelsdatum. Übernommen wird der erste Stand mit neuen Abgeordneten und mindestens ${TAKEOVER_SHARE * 100} % der Sitze des Vorkongresses (zurzeit ${current}), er gilt dann rückwirkend ab dem ${start}. Bisher war das zwischen Anfang März und Mitte August der Fall, meist Anfang Mai; ${until}.`,
  };
}

function emptyFileProblem(open: [string, Map<string, Change<Seat>>][], state: CongressSnapshot): Problem {
  // Stabil, solange die Datei leer bleibt (wie bei einer leeren Liste).
  const since = open.flatMap(([, seats]) => [...seats.values()]).reduce((a, c) => laterDay(a, c.datum), "");
  return {
    schluessel: `profil-mitgliedsdatei-leer:${since}`,
    zeitpunkt: state.zeitpunkt,
    titel: "Mitgliedsdatei der Quelle leer",
    text: `Im Quellstand ${state.stand.slice(0, 7)} vom ${state.datum} führt die Quelle keine Ausschusssitze mehr. Vor einem Kongresswechsel leert sie die Datei oft schon vor dem 3. Januar. Die bisherigen Mitgliedschaften bleiben bis zum Kongressende oder bis die Quelle die Datei wieder füllt.`,
  };
}

function missingCommitteeProblem(code: string, state: CongressSnapshot): Problem {
  return {
    schluessel: `profil-ausschuss-ohne-verzeichnis:${code}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Ausschuss ${code} fehlt im Verzeichnis der Quelle`,
    text: `Im Quellstand ${state.stand.slice(0, 7)} vom ${state.datum} hat ${code} Sitze, steht aber nicht im Ausschussverzeichnis der Quelle. Seine Mitgliedschaften erscheinen erst, wenn die Quelle ihn einträgt.`,
  };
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
