// Verträge der JSON-API zwischen Server und SPA.
import type { Classification, ClassificationChange } from "./classification.ts";
import type { CommitteeValue, CorrectionRef, Seat } from "./committees.ts";
import type { ProfileValue } from "./legislators.ts";
import type { PricePoint, ReturnSpan, TradeReturns } from "./prices.ts";
import type { Chamber, TradeField } from "./trade-id.ts";

/**
 * Ein Trade der Lesekopie: IDs, Kammer und die Felder der festen Feldliste unverändert, dazu die
 * BioGuide-ID des Profils, dem er zugeordnet ist (`null`: „nicht zugeordnet“).
 */
export type Trade = {
  tradeId: string;
  ptrId: string;
  chamber: Chamber;
  link: string;
  bioguide: string | null;
} & { [K in TradeField]: string | null };

/** Eine PTR-Meldung mit ihren Trades. */
export interface PtrFiling {
  ptrId: string;
  link: string;
  chamber: Chamber;
  /** Profil der Person, `null`: nicht zugeordnet. */
  bioguide: string | null;
  /** Meldetag (spätestes `disclosureDate` ihrer Trades). */
  disclosureDate: string;
  senateID: string | null;
  firstName: string | null;
  lastName: string | null;
  office: string | null;
  district: string | null;
  trades: Trade[];
}

/**
 * Kontext eines Trades für Tabelle und Facetten, nach denselben Regeln wie auf der Trade-Seite.
 * Je Trade des Bestands genau einer.
 */
export interface TradeContext {
  tradeId: string;
  /**
   * Ausschuss-Codes, in denen die Person am Handelsdatum saß (Mitgliedschaften zu einem Datum,
   * einschließlich Korrekturen), aufsteigend; leer ohne Profil oder ohne gültiges Handelsdatum.
   */
  ausschuesse: string[];
  /** Sektor der Klassifikation am Handelsdatum (vor dem ersten Abruf der erste Stand). */
  sektor: string | null;
  /** Rendite bis zum letzten Kurs gegen `^GSPC`; `null`, wenn keine berechenbar ist. */
  rendite: ReturnSpan | null;
}

/** Eine Mitgliedschaft mit ihrem Ausschuss. */
export type CommitteeMembership = MembershipRow & { committee: Committee };

/** Mitgliedschaft mit Sitz, also ohne Vakanz aus einer Korrektur. */
export type CommitteeSeat = CommitteeMembership & { seat: Seat };

/** Trade-Seite: alle Felder, die übrigen Trades der PTR-Meldung, Klassifikation, Kurse und Rendite. */
export interface TradeDetail {
  trade: Trade;
  otherTrades: Trade[];
  /** Mitgliedschaften der Person am Handelsdatum mit Rolle, nach Ausschuss-Code. */
  mitgliedschaften: CommitteeSeat[];
  /** Klassifikation des Wertpapiers am Handelsdatum (vor dem ersten Abruf der erste Stand). */
  classification: Classification | null;
  /** Warum es keine Kurse gibt (ohne Symbol, Anleihe, Option); dann ist `prices` `null`. */
  noPriceReason: string | null;
  prices: {
    /** Abgerufenes Symbol, nach Tickerwechsel das neue. */
    symbol: string;
    stock: PricePoint[];
    index: PricePoint[];
    /** `null` ohne Kurs am oder vor dem Handelstag. */
    returns: TradeReturns | null;
  } | null;
}

/** Wertpapier-Seite: Klassifikation mit Änderungen, Kurse seit 2025 und alle Trades des Wertpapiers. */
export interface SecurityDetail {
  /** Symbol wie in den Trades. */
  symbol: string;
  /** Abgerufenes Symbol, nach Tickerwechsel das neue. */
  fetchedSymbol: string;
  /** Verlauf nur als Änderungen, aufsteigend; leer, wenn FMP keine Klassifikation liefert. */
  classification: ClassificationChange[];
  /** Trades mit diesem Symbol oder einem, das per Tickerwechsel dasselbe Wertpapier ist, neueste zuerst. */
  trades: Trade[];
  stock: PricePoint[];
  index: PricePoint[];
}

/** Ein Mitglied ab dem 119. Kongress mit dem jüngsten Stand seines Profils. */
export interface Member {
  bioguide: string;
  profile: ProfileValue;
}

/** Zeile der Seite „Abgeordnete“. */
export interface MemberSummary extends Member {
  /** Heute im Amt. */
  serving: boolean;
  tradeCount: number;
}

/** Ein Ausschuss mit seinem jüngsten Stand im Verzeichnis. */
export interface Committee {
  code: string;
  name: string;
  kammer: CommitteeValue["kammer"];
  oberausschuss: string | null;
  /** Falsch, wenn die Quelle ihn nicht mehr führt. */
  aktiv: boolean;
}

/** Ein Zeitraum `[von, bis)` mit gleichem Sitz in einem Ausschuss; `null` nur aus einer Korrektur. */
export interface MembershipRow {
  bioguide: string;
  code: string;
  von: string;
  bis: string;
  seat: Seat | null;
  /** Die Korrektur, die den Sitz in diesem Zeitraum festlegt. */
  korrektur: CorrectionRef | null;
}

/** Profilseite: Steckbrief, alle Trades der Person (neueste zuerst) und der Zeitstrahl. */
export interface MemberDetail extends Member {
  serving: boolean;
  trades: Trade[];
  mitgliedschaften: (CommitteeMembership & { aktuell: boolean })[];
  /** Sektor-Aufteilung der Trades (Sektor am Handelsdatum, `null`: ohne Angabe), häufigste zuerst. */
  sektoren: { sektor: string | null; trades: number }[];
}

/** Zeile der Seite „Ausschüsse“ mit der Zahl der heutigen Mitglieder. */
export interface CommitteeSummary extends Committee {
  mitglieder: number;
}

/** Ausschuss-Seite: Ober- und Unterausschüsse, Mitglieder mit Zeiträumen, Trades während der Mitgliedschaft. */
export interface CommitteeDetail extends Committee {
  parent: Committee | null;
  unterausschuesse: Committee[];
  mitglieder: (MembershipRow & { seat: Seat; profile: ProfileValue; aktuell: boolean })[];
  trades: Trade[];
}

export type ReadCopyState =
  | { state: "ok"; builtAt: string }
  | { state: "missing" }
  | { state: "incompatible"; found: number | null; expected: number };

/** Ab so vielen Stunden ohne vollständigen Abruf wird die Anzeige rot und es entsteht eine Meldung. */
export const FETCH_OVERDUE_HOURS = 168;

/** Betriebsstatus für die Kopfzeile jeder Seite. */
export interface OperationsStatus {
  /** Ende des letzten Laufs, in dem jeder Trade-Abruf vollständig war (ISO), sonst `null`. */
  lastCompleteFetch: string | null;
  /** Der letzte vollständige Abruf ist älter als {@link FETCH_OVERDUE_HOURS} Stunden. */
  fetchOverdue: boolean;
  readCopy: ReadCopyState;
  image: { tag: string; sha: string };
}

/** Ein Problem auf der Seite „Meldungen“ (Glossar). „Gelesen“ heißt erledigt. */
export interface Problem {
  /** Stabil über Läufe hinweg, damit das Problem nur einmal erscheint; Schlüssel für „gelesen“. */
  schluessel: string;
  /** Wann das Problem auftrat (ISO). */
  zeitpunkt: string;
  titel: string;
  text: string;
}

/** Bereiche mit Gelesen-Status: PTR-Meldungen (PTR-ID) und Meldungen (Schlüssel des Problems). */
export const READ_SCOPES = ["ptr", "meldung"] as const;
export type ReadScope = (typeof READ_SCOPES)[number];

/** Gelesen setzen (`true`) oder zurücksetzen (`false`) für eine oder mehrere IDs eines Bereichs. */
export interface SetReadRequest {
  ids: string[];
  gelesen: boolean;
}

/** Fehlerantwort der API. */
export interface ApiError {
  fehler: string;
}
