// Lesen von `committees-current.yaml` und `committee-membership-current.yaml` eines Quellstands.
import { CORE_SCHEMA, load } from "js-yaml";
import { z } from "zod";
import type { Problem } from "../../../shared/api.ts";
import type { CommitteeValue, Seat } from "../../../shared/committees.ts";
import { hash16 } from "../../../shared/trade-id.ts";
import type { CongressArea } from "../../sources.ts";
import { COMMITTEES_FILE, MEMBERSHIP_FILE, type SourceState } from "./source.ts";

type Report = (p: Problem) => void;

const text = z.string().min(1);
const bioguideId = z.string().regex(/^[A-Z]\d{6}$/);

/** Ein Ausschuss aus `committees-current.yaml` mit seinen Unterausschüssen. */
export const committeeSchema = z.looseObject({
  type: z.enum(["house", "senate", "joint"]),
  name: text,
  thomas_id: z.string().regex(/^[A-Z]{4}$/),
  subcommittees: z.array(z.looseObject({ name: text, thomas_id: z.string().regex(/^\d{2}$/) })).optional(),
});

/** Ein Sitz aus `committee-membership-current.yaml`. `chamber` (Joint) wird nicht gespeichert. */
export const seatSchema = z.looseObject({
  name: text.optional(),
  party: z.enum(["majority", "minority"]),
  rank: z.number().int().min(1).optional(),
  title: text.optional(),
  bioguide: bioguideId,
  chamber: z.enum(["house", "senate"]).optional(),
});

/** Bekannte Felder, Stand der Quelle seit 2025; ein anderes Feld wird als neu gemeldet. */
export const KNOWN_COMMITTEE_FIELDS = {
  committee: [
    ...["type", "name", "thomas_id", "subcommittees", "url", "minority_url", "house_committee_id"],
    ...["senate_committee_id", "address", "phone", "rss_url", "minority_rss_url", "jurisdiction"],
    ...["jurisdiction_source", "youtube_id", "wikipedia"],
  ],
  subcommittee: ["name", "thomas_id", "address", "phone", "wikipedia"],
  seat: ["name", "party", "rank", "title", "bioguide", "chamber"],
} as const;

type ReadResult<T> = CongressArea<T>;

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

/** Zahl der Sitze in `committee-membership-current.yaml`; 0 bei geändertem Format. */
export function seatCount(content: string): number {
  const parsed = parse(content);
  if (!isRecord(parsed)) return 0;
  return Object.values(parsed).reduce<number>((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
}

/** Ausschüsse und Unterausschüsse je `thomas_id`; `null` bei geändertem Format. */
export function readCommittees(
  content: string,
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
      if (isRecord(item) && typeof item.thomas_id === "string") result.geschuetzt.add(item.thomas_id);
      reportBroken(COMMITTEES_FILE, item, issuesOf(checked.error), state, report);
      continue;
    }
    const { type: kammer, name, thomas_id, subcommittees = [] } = checked.data;
    result.werte.set(thomas_id, { name, kammer });
    for (const sub of subcommittees)
      result.werte.set(`${thomas_id}${sub.thomas_id}`, { name: sub.name, kammer, oberausschuss: thomas_id });
  }
  return result;
}

/** Sitze je `thomas_id`, je BioGuide-ID; `null` bei geändertem Format. */
export function readMembership(
  content: string,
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
    result.set(thomasId, seats);
    for (const item of (list ?? []) as unknown[]) {
      reportUnknownFields(MEMBERSHIP_FILE, item, KNOWN_COMMITTEE_FIELDS.seat, "", state, report);
      const checked = seatSchema.safeParse(item);
      if (!checked.success) {
        if (isRecord(item) && typeof item.bioguide === "string") seats.geschuetzt.add(item.bioguide);
        reportBroken(MEMBERSHIP_FILE, item, issuesOf(checked.error), state, report);
        continue;
      }
      const { party: side, rank, title, bioguide } = checked.data;
      seats.werte.set(bioguide, {
        side,
        ...(rank !== undefined && { rank }),
        ...(title !== undefined && { title }),
      });
    }
  }
  return result;
}
