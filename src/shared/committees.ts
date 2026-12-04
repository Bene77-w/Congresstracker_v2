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
  rank?: number | undefined;
  title?: string | undefined;
}

/** Eine Änderung mit dem Tag, ab dem sie gilt; `null` heißt ausgetreten. */
export interface Change<T> {
  quellstand: string;
  datum: string;
  wert: T | null;
  /** Nur beim Lesen gesetzt: Der Wert stammt aus dieser Korrektur. */
  korrektur?: CorrectionRef;
}

const day = z.iso.date();

/** Eintrag der Korrekturdatei im Daten-Repo (Glossar: Korrektur). */
export const correctionSchema = z
  .strictObject({
    id: text,
    bioguide: bioguideId,
    ausschuss: z.string().regex(/^\d+:[A-Z]{4}(\d{2})?$/),
    von: day,
    bis: day.optional(),
    wert: z
      .strictObject({
        side: z.enum(["majority", "minority"]),
        rank: z.number().int().min(1).optional(),
        title: text.optional(),
      })
      .nullable(),
    angelegt: day,
    beleg: text,
    notiz: z.string(),
  })
  .refine((c) => c.bis === undefined || c.von < c.bis, "`bis` muss nach `von` liegen");

export type Correction = z.infer<typeof correctionSchema>;

/** Herkunft eines korrigierten Werts, zur Markierung in Zeitstrahl und Ausschuss. */
export type CorrectionRef = Pick<Correction, "id" | "beleg" | "notiz">;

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

/** Gleicher Sitzwert; `null` gleicht nur `null`. */
export const seatEquals = (a: Seat | null, b: Seat | null) =>
  a === b || (a !== null && b !== null && a.side === b.side && a.rank === b.rank && a.title === b.title);

/** Eine Korrektur, die eine Quelländerung vor ihrem `bis` aufgehoben hat. */
export interface LiftedCorrection {
  correction: Correction;
  /** Commit-Datum des aufhebenden Quellstands; ab hier gilt die Quelle. */
  datum: string;
}

/**
 * Wendet Korrekturen auf die gespeicherten Mitgliedschaften einer Person an, ohne sie zu ändern
 * (Glossar: Korrektur). Das wirksame Ende ist `bis` oder das Commit-Datum (`commitDay`) des ersten
 * Quellstands nach dem Anlagedatum, der diese Mitgliedschaft auf einen anderen Wert ändert, je
 * nachdem, was früher liegt. Im Fenster ersetzt die Korrektur die Quelle, danach gilt deren Wert.
 * Überschneiden sich Korrekturen, gilt die später angelegte.
 */
export function applyCorrections(
  memberships: Memberships,
  corrections: Correction[],
  commitDay: (quellstand: string) => string,
): { memberships: Memberships; lifted: LiftedCorrection[] } {
  const result: Memberships = { ...memberships };
  const lifted: LiftedCorrection[] = [];
  for (const correction of corrections.toSorted((a, b) => a.angelegt.localeCompare(b.angelegt))) {
    const { id, ausschuss, von, bis, wert, angelegt, beleg, notiz } = correction;
    const lift = (memberships[ausschuss] ?? [])
      .map((c) => ({ day: commitDay(c.quellstand), wert: c.wert }))
      .find((c) => c.day > angelegt && !seatEquals(c.wert, wert))?.day;
    const ende = lift !== undefined && (bis === undefined || lift < bis) ? lift : bis;
    if (lift !== undefined && ende === lift) lifted.push({ correction, datum: lift });
    if (ende !== undefined && ende <= von) continue;

    const current = result[ausschuss] ?? [];
    const outside = (c: Change<Seat>) => c.datum < von || (ende !== undefined && c.datum >= ende);
    const changes: Change<Seat>[] = [
      ...current.filter(outside),
      { quellstand: `korrektur:${id}`, datum: von, wert, korrektur: { id, beleg, notiz } },
    ];
    // Am Ende gilt wieder, was ohne diese Korrektur gälte, außer eine Änderung beginnt genau dort.
    if (ende !== undefined && !current.some((c) => c.datum === ende)) {
      const before = current.findLast((c) => c.datum < ende);
      changes.push({ ...(before ?? { quellstand: `korrektur:${id}`, wert: null }), datum: ende });
    }
    result[ausschuss] = changes.toSorted((a, b) => a.datum.localeCompare(b.datum));
  }
  return { memberships: result, lifted };
}

/**
 * Je Ausschuss-Code die geltende Änderung am Tag, nur im Kongress des Codes: mit Sitz oder aus einer
 * Korrektur, auch wenn diese „kein Mitglied“ festlegt.
 */
function changesOn(memberships: Memberships, day: string): Map<string, Change<Seat>> {
  const congress = congressOn(day);
  const current = new Map<string, Change<Seat>>();
  for (const [code, changes] of Object.entries(memberships)) {
    if (congressOf(code) !== congress) continue;
    const change = changes.findLast((c) => c.datum <= day);
    if (change?.wert || change?.korrektur) current.set(code, change);
  }
  return current;
}

/**
 * Mitgliedschaften zu einem Datum: je Ausschuss-Code die letzte Änderung bis zum Tag, nur im
 * Kongress des Codes (am 3. Januar enden alle Mitgliedschaften des alten Kongresses).
 */
export function membershipsOn(memberships: Memberships, day: string): Map<string, Seat> {
  return new Map([...changesOn(memberships, day)].flatMap(([code, c]) => (c.wert ? [[code, c.wert]] : [])));
}

/** Ein Zeitraum `[von, bis)` mit gleichem Sitz in einem Ausschuss; `null` nur aus einer Korrektur. */
export interface MembershipPeriod {
  code: string;
  von: string;
  bis: string;
  seat: Seat | null;
  /** Gesetzt, wenn eine Korrektur den Sitz festlegt. */
  korrektur?: CorrectionRef;
}

/**
 * Zeiträume der Mitgliedschaften, berechnet an jedem Tag, an dem sich etwas ändern kann
 * (Änderungen und Kongressgrenzen). Ein neuer Sitzwert oder eine andere Korrektur beginnt einen
 * neuen Zeitraum.
 */
export function membershipPeriods(memberships: Memberships): MembershipPeriod[] {
  const days = new Set<string>();
  for (const [code, changes] of Object.entries(memberships)) {
    for (const c of changes) days.add(c.datum);
    // Ein Korrekturfenster kann vor dem Kongress des Codes beginnen; gelten kann es erst ab dessen Start.
    days.add(congressStart(congressOf(code)));
    days.add(congressStart(congressOf(code) + 1));
  }
  const periods: MembershipPeriod[] = [];
  const open = new Map<string, MembershipPeriod>();
  for (const day of [...days].sort()) {
    const seats = changesOn(memberships, day);
    for (const [code, period] of open) {
      const now = seats.get(code);
      if (now && seatEquals(now.wert, period.seat) && now.korrektur?.id === period.korrektur?.id) continue;
      period.bis = day;
      open.delete(code);
    }
    for (const [code, { wert: seat, korrektur }] of seats) {
      if (open.has(code)) continue;
      const period: MembershipPeriod = { code, von: day, bis: "", seat, ...(korrektur && { korrektur }) };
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
