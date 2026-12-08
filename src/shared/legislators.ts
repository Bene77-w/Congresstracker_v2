// Politikerprofile: der gespeicherte Profilwert und Lesefunktionen dafür. Läuft auch im Browser. Das
// Eingangsformat der Kongress-Quelle liegt in ihrem Adapter.
import type { Memberships } from "./committees.ts";

/** Beginn des 119. Kongresses. Amtszeiten, die an diesem Tag oder früher enden, gehören nicht dazu. */
export const CONGRESS_119_START = "2025-01-03";

/** Eine Parteizugehörigkeit innerhalb einer Amtszeit. */
export interface PartyAffiliation {
  start: string;
  end: string;
  party: string;
  caucus?: string | undefined;
}

/** Eine Amtszeit: Kammer (`rep`/`sen`), Zeitraum, Staat, Wahlkreis bzw. Klasse und Partei. */
export interface Term {
  type: "rep" | "sen";
  start: string;
  end: string;
  state: string;
  district?: number | undefined;
  class?: number | undefined;
  party?: string | undefined;
  caucus?: string | undefined;
  party_affiliations?: PartyAffiliation[] | undefined;
}

/** Eine Führungsrolle (Leadership) mit Zeitraum. */
export interface LeadershipRole {
  title: string;
  chamber?: string | undefined;
  start: string;
  end?: string | undefined;
}

/**
 * Gespeicherter Profilwert (neutral, Spec #49): Name, frühere BioGuide-IDs, Amtszeiten und Rollen ab
 * dem 119. Kongress. Die Feldnamen folgen dem bisherigen Speicherformat, damit gespeicherte Profile
 * unverändert gelten; die Kongress-Quelle übersetzt dorthin.
 */
export interface ProfileValue {
  name: {
    first: string;
    last: string;
    middle?: string | undefined;
    suffix?: string | undefined;
    nickname?: string | undefined;
    official_full?: string | undefined;
  };
  bioguide_previous?: string[] | undefined;
  terms: Term[];
  leadership_roles?: LeadershipRole[] | undefined;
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

/** Anzeigename: offizieller voller Name, sonst Vor- und Nachname. */
export const memberName = ({ name }: ProfileValue) => name.official_full ?? `${name.first} ${name.last}`;

/** Die jüngste Amtszeit. */
export const latestTerm = ({ terms }: ProfileValue) => terms.reduce((a, b) => (b.start > a.start ? b : a));

/** Im Amt an einem Tag (JJJJ-MM-TT): Eine Amtszeit endet an ihrem `end`-Tag. */
export const servingOn = ({ terms }: ProfileValue, day: string) =>
  terms.some((t) => t.start <= day && day < t.end);
