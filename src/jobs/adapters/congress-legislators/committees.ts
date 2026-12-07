// Lesen von `committees-current.yaml` und `committee-membership-current.yaml` eines Quellstands.
import { CORE_SCHEMA, load } from "js-yaml";
import type { Problem } from "../../../shared/api.ts";
import {
  COMMITTEES_FILE,
  type CommitteeValue,
  committeeSchema,
  KNOWN_COMMITTEE_FIELDS,
  MEMBERSHIP_FILE,
  roleOf,
  type Seat,
  seatSchema,
} from "../../../shared/committees.ts";
import { hash16 } from "../../../shared/trade-id.ts";
import type { SourceState } from "./source.ts";

type Report = (p: Problem) => void;

/** Gelesene Einträge einer Datei; `geschuetzt` sind Schlüssel fehlerhafter Einträge, deren Stand bleibt. */
export interface ReadResult<T> {
  werte: Map<string, T>;
  geschuetzt: Set<string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parse(content: string): unknown {
  try {
    return load(content, { schema: CORE_SCHEMA });
  } catch {
    return undefined;
  }
}

export function formatProblem(
  file: string,
  blob: string | null,
  state: SourceState,
  expected: string,
): Problem {
  return {
    schluessel: `profil-format:${file}:${blob ?? "fehlt"}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Format von ${file} geändert`,
    text: `Im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum} ist ${file} ${blob === null ? "nicht vorhanden" : `keine ${expected}`}. Bis ein lesbarer Stand kommt, gilt der vorige.`,
  };
}

function reportUnknownFields(
  file: string,
  item: unknown,
  known: readonly string[],
  prefix: string,
  state: SourceState,
  report: Report,
) {
  if (!isRecord(item)) return;
  for (const key of Object.keys(item)) {
    if (known.includes(key)) continue;
    const field = `${prefix}${key}`;
    report({
      schluessel: `profil-neues-feld:${file}:${field}`,
      zeitpunkt: state.zeitpunkt,
      titel: `Neues Feld „${field}“ in ${file}`,
      text: `congress-legislators führt ein Feld, das das Profil-Update nicht kennt; es wird nicht übernommen. Zuerst gesehen im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum}.`,
    });
  }
}

function reportBroken(file: string, item: unknown, issues: string, state: SourceState, report: Report) {
  const text = JSON.stringify(item);
  report({
    schluessel: `profil-fehlerhafte-zeile:${file}:${hash16(text)}`,
    zeitpunkt: state.zeitpunkt,
    titel: `Fehlerhafter Eintrag in ${file}`,
    text: `${issues}\n\nQuellstand ${state.commit.slice(0, 7)} vom ${state.datum}. Der Eintrag wird übersprungen, sein bisheriger Stand bleibt.\n\n${text.slice(0, 2000)}`,
  });
}

const issuesOf = (error: { issues: { path: PropertyKey[]; message: string }[] }) =>
  error.issues.map((i) => `${i.path.join(".") || "Eintrag"}: ${i.message}`).join("\n");

/** Ausschüsse und Unterausschüsse je Ausschuss-Code im Kongress `congress`; `null` bei geändertem Format. */
export function readCommittees(
  content: string,
  congress: number,
  state: SourceState,
  report: Report,
): ReadResult<CommitteeValue> | null {
  const parsed = parse(content);
  if (!Array.isArray(parsed)) return null;
  const result: ReadResult<CommitteeValue> = { werte: new Map(), geschuetzt: new Set() };
  const { committee: knownCommittee, subcommittee: knownSub } = KNOWN_COMMITTEE_FIELDS;
  for (const item of parsed) {
    reportUnknownFields(COMMITTEES_FILE, item, knownCommittee, "", state, report);
    for (const sub of isRecord(item) && Array.isArray(item.subcommittees) ? item.subcommittees : [])
      reportUnknownFields(COMMITTEES_FILE, sub, knownSub, "subcommittees.", state, report);
    const checked = committeeSchema.safeParse(item);
    if (!checked.success) {
      if (isRecord(item) && typeof item.thomas_id === "string")
        result.geschuetzt.add(`${congress}:${item.thomas_id}`);
      reportBroken(COMMITTEES_FILE, item, issuesOf(checked.error), state, report);
      continue;
    }
    const { type: kammer, name, thomas_id, subcommittees = [] } = checked.data;
    const code = `${congress}:${thomas_id}`;
    result.werte.set(code, { name, kammer });
    for (const sub of subcommittees)
      result.werte.set(`${code}${sub.thomas_id}`, { name: sub.name, kammer, oberausschuss: code });
  }
  return result;
}

/** Sitze je Ausschuss-Code im Kongress `congress`, je BioGuide-ID; `null` bei geändertem Format. */
export function readMembership(
  content: string,
  congress: number,
  state: SourceState,
  report: Report,
): Map<string, ReadResult<Seat>> | null {
  const parsed = parse(content);
  if (!isRecord(parsed)) return null;
  const lists = Object.entries(parsed);
  if (
    lists.some(([code, list]) => !/^[A-Z]{4}(\d{2})?$/.test(code) || (list !== null && !Array.isArray(list)))
  )
    return null;
  const result = new Map<string, ReadResult<Seat>>();
  for (const [thomasId, list] of lists) {
    const seats: ReadResult<Seat> = { werte: new Map(), geschuetzt: new Set() };
    result.set(`${congress}:${thomasId}`, seats);
    for (const item of (list ?? []) as unknown[]) {
      reportUnknownFields(MEMBERSHIP_FILE, item, KNOWN_COMMITTEE_FIELDS.seat, "", state, report);
      const checked = seatSchema.safeParse(item);
      if (!checked.success) {
        if (isRecord(item) && typeof item.bioguide === "string") seats.geschuetzt.add(item.bioguide);
        reportBroken(MEMBERSHIP_FILE, item, issuesOf(checked.error), state, report);
        continue;
      }
      const { party: side, rank, title, bioguide } = checked.data;
      if (roleOf(title) === null) {
        report({
          schluessel: `profil-unbekannter-titel:${title}`,
          zeitpunkt: state.zeitpunkt,
          titel: `Unbekannter Rollentitel „${title}“`,
          text: `Der Titel wird gespeichert und angezeigt, aber keiner Rolle zugeordnet. Zuerst gesehen in ${thomasId} im Quellstand ${state.commit.slice(0, 7)} vom ${state.datum}.`,
        });
      }
      seats.werte.set(bioguide, {
        side,
        ...(rank !== undefined && { rank }),
        ...(title !== undefined && { title }),
      });
    }
  }
  return result;
}
