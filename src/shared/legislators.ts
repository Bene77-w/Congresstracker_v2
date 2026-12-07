// Politikerprofile aus congress-legislators (CC0): Eintrittsprüfung der YAML-Einträge, der
// gespeicherte Profilwert und Lesefunktionen dafür. Läuft auch im Browser.
import { z } from "zod";
import type { Memberships } from "./committees.ts";
import { isoDate } from "./dates.ts";

/** Beginn des 119. Kongresses. Amtszeiten, die an diesem Tag oder früher enden, gehören nicht dazu. */
export const CONGRESS_119_START = "2025-01-03";

/** Gelesene Dateien in congress-legislators `main`. */
export const LEGISLATOR_FILES = ["legislators-current.yaml", "legislators-historical.yaml"] as const;

const text = z.string().min(1);
const partyAffiliation = z.looseObject({
  start: isoDate,
  end: isoDate,
  party: text,
  caucus: text.optional(),
});
const term = z.looseObject({
  type: z.enum(["rep", "sen"]),
  start: isoDate,
  end: isoDate,
  state: z.string().regex(/^[A-Z]{2}$/),
  district: z.number().int().min(0).optional(),
  class: z.number().int().min(1).max(3).optional(),
  party: text.optional(),
  caucus: text.optional(),
  party_affiliations: z.array(partyAffiliation).optional(),
});
const leadershipRole = z.looseObject({
  title: text,
  chamber: text.optional(),
  start: isoDate,
  end: isoDate.optional(),
});
const bioguideId = z.string().regex(/^[A-Z]\d{6}$/);

/** Eintrittsprüfung eines Eintrags aus `legislators-current.yaml` bzw. `legislators-historical.yaml`. */
export const legislatorSchema = z.looseObject({
  id: z.looseObject({ bioguide: bioguideId, bioguide_previous: z.array(bioguideId).optional() }),
  name: z.looseObject({
    first: text,
    last: text,
    middle: text.optional(),
    suffix: text.optional(),
    nickname: text.optional(),
    official_full: text.optional(),
  }),
  terms: z.array(term).min(1),
  leadership_roles: z.array(leadershipRole).optional(),
});
export type Legislator = z.infer<typeof legislatorSchema>;

/**
 * Bekannte Felder je Ebene, Stand der Quelle seit 2025. Ein anderes Feld wird als neu gemeldet.
 * `id`, `bio` und `family` werden nicht gelesen und deshalb nicht geprüft.
 */
const KNOWN_FIELDS = {
  "": ["id", "name", "bio", "terms", "leadership_roles", "family", "other_names"],
  name: ["first", "last", "middle", "suffix", "nickname", "official_full"],
  terms: [
    ...["type", "start", "end", "state", "district", "class", "party", "caucus", "party_affiliations"],
    ...[
      "url",
      "address",
      "phone",
      "fax",
      "contact_form",
      "office",
      "state_rank",
      "rss_url",
      "how",
      "end-type",
    ],
  ],
  "terms.party_affiliations": ["start", "end", "party", "caucus"],
  leadership_roles: ["title", "chamber", "start", "end"],
} as const satisfies Record<string, readonly string[]>;

/** Pfade unbekannter Felder eines Eintrags, etwa `terms.foo`. */
export function unknownLegislatorFields(entry: unknown): string[] {
  const found = new Set<string>();
  const visit = (value: unknown, path: keyof typeof KNOWN_FIELDS) => {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item !== "object" || item === null) continue;
      const known: readonly string[] = KNOWN_FIELDS[path];
      for (const key of Object.keys(item)) if (!known.includes(key)) found.add(path ? `${path}.${key}` : key);
    }
  };
  const person = entry as Record<string, unknown> | null;
  visit(person, "");
  visit(person?.name, "name");
  visit(person?.terms, "terms");
  for (const t of Array.isArray(person?.terms) ? person.terms : [])
    visit((t as Record<string, unknown> | null)?.party_affiliations, "terms.party_affiliations");
  visit(person?.leadership_roles, "leadership_roles");
  return [...found];
}

type Term = z.infer<typeof term>;

/** Gespeicherter Profilwert: die gelesenen Felder der Quelle, Amtszeiten und Rollen ab dem 119. Kongress. */
export interface ProfileValue {
  name: Legislator["name"];
  bioguide_previous?: string[];
  terms: Pick<
    Term,
    "type" | "start" | "end" | "state" | "district" | "class" | "party" | "caucus" | "party_affiliations"
  >[];
  leadership_roles?: NonNullable<Legislator["leadership_roles"]>;
}

/**
 * Profil-JSON je BioGuide-ID im Daten-Repo: jede Änderung des Profilwerts mit ihrem Quellstand und
 * die Mitgliedschaften als Änderungen je Ausschuss-Code.
 */
export interface ProfileFile {
  bioguide: string;
  profil: { quellstand: string; datum: string; wert: ProfileValue }[];
  mitgliedschaften: Memberships;
}

const pick = <T extends object, K extends keyof T>(value: T, keys: readonly K[]) =>
  Object.fromEntries(keys.filter((k) => value[k] !== undefined).map((k) => [k, value[k]])) as Pick<T, K>;

/** Profilwert eines geprüften Eintrags, `null` ohne Amtszeit ab dem 119. Kongress. */
export function profileValueOf(legislator: Legislator): ProfileValue | null {
  const terms = legislator.terms
    .filter((t) => t.end > CONGRESS_119_START)
    .map((t) =>
      pick(t, [
        "type",
        "start",
        "end",
        "state",
        "district",
        "class",
        "party",
        "caucus",
        "party_affiliations",
      ] as const),
    );
  if (terms.length === 0) return null;
  const roles = (legislator.leadership_roles ?? [])
    .filter((r) => !r.end || r.end > CONGRESS_119_START)
    .map((r) => pick(r, ["title", "chamber", "start", "end"] as const));
  return {
    name: pick(legislator.name, ["first", "middle", "last", "suffix", "nickname", "official_full"] as const),
    ...(legislator.id.bioguide_previous?.length && { bioguide_previous: legislator.id.bioguide_previous }),
    terms,
    ...(roles.length > 0 && { leadership_roles: roles }),
  };
}

/** Anzeigename: offizieller voller Name, sonst Vor- und Nachname. */
export const memberName = ({ name }: ProfileValue) => name.official_full ?? `${name.first} ${name.last}`;

/** Die jüngste Amtszeit. */
export const latestTerm = ({ terms }: ProfileValue) => terms.reduce((a, b) => (b.start > a.start ? b : a));

/** Im Amt an einem Tag (JJJJ-MM-TT): Eine Amtszeit endet an ihrem `end`-Tag. */
export const servingOn = ({ terms }: ProfileValue, day: string) =>
  terms.some((t) => t.start <= day && day < t.end);
