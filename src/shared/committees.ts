// Ausschüsse und Mitgliedschaften aus congress-legislators (CC0): Eintrittsprüfung der Quelle,
// gespeicherte Änderungen und die Lesefunktionen darauf. Läuft auch im Browser.
import { z } from "zod";

/** Gelesene Dateien in congress-legislators `main` neben den Personen. */
export const COMMITTEES_FILE = "committees-current.yaml";
export const MEMBERSHIP_FILE = "committee-membership-current.yaml";

/** Erste Tage eines Kongresses, in denen ein erster Eintritt ab Kongressbeginn gilt (Glossar). */
export const AUFBAUPHASE_DAYS = 100;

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

/** Gespeicherter Wert einer Mitgliedschaft, wie die Quelle ihn nennt; ohne Titel kein `title`. */
export interface Seat {
  side: "majority" | "minority";
  rank?: number;
  title?: string;
}

/** Eine Änderung mit dem Tag, ab dem sie gilt; `null` heißt ausgetreten. */
export interface Change<T> {
  quellstand: string;
  datum: string;
  wert: T | null;
}

/** Mitgliedschaften einer Person: Änderungen je Ausschuss-Code `<Kongress>:<thomas_id>`. */
export type Memberships = Record<string, Change<Seat>[]>;

/** Stand eines Ausschusses im Verzeichnis. Ein Unterausschuss hat einen `oberausschuss`. */
export interface CommitteeValue {
  name: string;
  kammer: "house" | "senate" | "joint";
  oberausschuss?: string;
}

/** Ausschussverzeichnis im Daten-Repo: Verlauf je Ausschuss-Code; `null` heißt nicht mehr geführt. */
export type CommitteeDirectory = Record<string, Change<CommitteeValue>[]>;

/** Kongress an einem Tag (JJJJ-MM-TT); er beginnt am 3. Januar ungerader Jahre. */
export function congressOn(day: string): number {
  const year = Number(day.slice(0, 4));
  const start = year % 2 === 0 ? year - 1 : day.slice(5) < "01-03" ? year - 2 : year;
  return (start - 1789) / 2 + 1;
}

/** Erster Tag eines Kongresses. */
export const congressStart = (congress: number) => `${1789 + 2 * (congress - 1)}-01-03`;

/** Kongress eines Ausschuss-Codes. */
export const congressOf = (code: string) => Number(code.slice(0, code.indexOf(":")));

export type Role = "chair" | "vice_chair" | "ranking_member" | "ex_officio" | "member";

const ROLES: Record<string, Role> = {
  Chair: "chair",
  Chairman: "chair",
  Chairwoman: "chair",
  Cochairman: "chair",
  "Vice Chair": "vice_chair",
  "Vice Chairman": "vice_chair",
  "Vice Chairwoman": "vice_chair",
  "Ranking Member": "ranking_member",
  "Ex Officio": "ex_officio",
};

/** Rolle zum Originaltitel; ohne Titel `member`, `null` bei unbekanntem Titel. */
export const roleOf = (title: string | undefined): Role | null =>
  title === undefined ? "member" : (ROLES[title] ?? null);

/**
 * Mitgliedschaften zu einem Datum: je Ausschuss-Code die letzte Änderung bis zum Tag, nur im
 * Kongress des Codes (am 3. Januar enden alle Mitgliedschaften des alten Kongresses).
 */
export function membershipsOn(memberships: Memberships, day: string): Map<string, Seat> {
  const congress = congressOn(day);
  const seats = new Map<string, Seat>();
  for (const [code, changes] of Object.entries(memberships)) {
    if (congressOf(code) !== congress) continue;
    const seat = changes.findLast((c) => c.datum <= day)?.wert;
    if (seat) seats.set(code, seat);
  }
  return seats;
}

/** Ein Zeitraum `[von, bis)` mit gleichem Sitz in einem Ausschuss. */
export interface MembershipPeriod {
  code: string;
  von: string;
  bis: string;
  seat: Seat;
}

/**
 * Zeiträume der Mitgliedschaften, berechnet über `membershipsOn` an jedem Tag, an dem sich etwas
 * ändern kann (Änderungen und Kongressgrenzen). Ein neuer Sitzwert beginnt einen neuen Zeitraum.
 */
export function membershipPeriods(memberships: Memberships): MembershipPeriod[] {
  const days = new Set<string>();
  for (const [code, changes] of Object.entries(memberships)) {
    for (const c of changes) days.add(c.datum);
    days.add(congressStart(congressOf(code) + 1));
  }
  const periods: MembershipPeriod[] = [];
  const open = new Map<string, MembershipPeriod>();
  for (const day of [...days].sort()) {
    const seats = membershipsOn(memberships, day);
    for (const [code, period] of open) {
      if (JSON.stringify(seats.get(code)) === JSON.stringify(period.seat)) continue;
      period.bis = day;
      open.delete(code);
    }
    for (const [code, seat] of seats) {
      if (open.has(code)) continue;
      const period = { code, von: day, bis: "", seat };
      open.set(code, period);
      periods.push(period);
    }
  }
  return periods;
}

/** Jüngster Stand eines Ausschusses; `aktiv` ist falsch, wenn die Quelle ihn nicht mehr führt. */
export function latestCommittee(changes: Change<CommitteeValue>[]) {
  const value = changes.findLast((c) => c.wert !== null)?.wert;
  return value ? { ...value, aktiv: changes.at(-1)?.wert !== null } : null;
}
