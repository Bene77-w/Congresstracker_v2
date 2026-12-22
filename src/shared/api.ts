// Verträge der JSON-API zwischen Server und SPA.
import type { Classification, ClassificationChange } from "./classification.ts";
import type { CommitteeValue, CorrectionRef, Seat } from "./committees.ts";
import type { ProfileValue } from "./legislators.ts";
import type { PricePoint, TradeReturns } from "./prices.ts";
import type { ActiveSources } from "./sources.ts";
import type { Chamber } from "./trade-id.ts";
import type { Amount, AssetType, Owner, TradeType } from "./trade-values.ts";

/**
 * Ein Trade der Lesekopie im neutralen Modell (Spec #49): Die Trade-Quelle liefert alle Felder außer
 * PTR-ID und Profil, die Werte für Art, Betrag, Wertpapierart und Besitzer einheitlich und dazu deren
 * Originaltexte. `bioguide` ist das Profil, dem der Kern ihn zuordnet (`null`: „nicht zugeordnet“).
 */
export interface Trade {
  /** Trade-ID der Quelle; bei FMP der Hash über Meldung, feste Feldliste und laufende Nummer. */
  tradeId: string;
  /** Hash der Meldungs-URL. */
  ptrId: string;
  chamber: Chamber;
  /** Meldungs-URL in kanonischer Schreibweise. */
  link: string;
  bioguide: string | null;
  /** Politiker-ID laut Quelle (BioGuide-ID), falls geliefert. */
  politicianId: string | null;
  /** House-Wahlkreis laut Quelle (`OH04`, at-large `00`), falls geliefert. */
  district: string | null;
  /** Name laut Quelle. */
  name: string | null;
  disclosureDate: string;
  /** Handelsdatum, wie die Quelle es liefert (nicht immer ein gültiges Datum). */
  transactionDate: string | null;
  symbol: string | null;
  /** Beschreibung des Wertpapiers. */
  description: string | null;
  assetType: AssetType;
  type: TradeType;
  amount: Amount | null;
  owner: Owner | null;
  comment: string | null;
  /** Kapitalertrag über 200 $; `null` ohne Angabe. */
  capitalGainsOver200: boolean | null;
  /** Originaltexte der Quelle für die einheitlichen Werte (`null`: leer). */
  original: Record<"type" | "amount" | "assetType" | "owner", string | null>;
}

/** Ein Trade, wie ihn die Trade-Quelle liefert: ohne PTR-ID und Profil, die der Kern setzt. */
export type SourceTrade = Omit<Trade, "ptrId" | "bioguide">;

/** Name einer Person laut Trade-Quelle zur Anzeige. */
export const personName = (p: { name: string | null }) => p.name ?? "Unbekannt";

/** Eine PTR-Meldung mit ihren Trades. */
export interface PtrFiling {
  ptrId: string;
  link: string;
  chamber: Chamber;
  /** Profil der Person, `null`: nicht zugeordnet. */
  bioguide: string | null;
  /** Meldetag (spätestes `disclosureDate` ihrer Trades). */
  disclosureDate: string;
  politicianId: string | null;
  name: string | null;
  district: string | null;
  trades: Trade[];
}

/** Trades einer PTR-Meldung, die der Posteingang als Vorschau zeigt. */
export const FILING_PREVIEW_TRADES = 6;

/** Ein Trade in der Vorschau einer PTR-Meldung. */
export type TradePreview = Pick<Trade, "tradeId" | "type" | "symbol" | "description">;

/**
 * Eine PTR-Meldung in der Liste des Posteingangs: der Kopf, die Zahl ihrer Trades und die ersten
 * {@link FILING_PREVIEW_TRADES} als Vorschau. Alle Trades liefert die Meldung selbst.
 */
export type PtrFilingSummary = Omit<PtrFiling, "trades"> & { tradeCount: number; preview: TradePreview[] };

/** Ordner des Posteingangs: ungelesene und alle PTR-Meldungen. */
export const INBOX_FOLDERS = ["neu", "alle"] as const;
export type InboxFolder = (typeof INBOX_FOLDERS)[number];
export const isInboxFolder = (value: unknown): value is InboxFolder =>
  (INBOX_FOLDERS as readonly unknown[]).includes(value);

/** Eine Seite eines Ordners im Posteingang, neueste Meldung zuerst. */
export interface InboxPage {
  /** PTR-Meldungen im ganzen Ordner. */
  meldungen: number;
  /** Davon ungelesen. */
  ungelesen: number;
  /** Stand der Lesekopie, aus der die Seite stammt; siehe {@link MarkInboxReadRequest}. */
  stand: string;
  seite: number;
  seiten: number;
  eintraege: PtrFilingSummary[];
}

/**
 * Markiert alle PTR-Meldungen als gelesen, sofern die Lesekopie noch den `stand` der angezeigten Seite
 * hat. Sonst würden Meldungen gelesen, die der Nutzer nie gesehen hat.
 */
export interface MarkInboxReadRequest {
  stand: string;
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
  /** Verlauf nur als Änderungen, aufsteigend; leer, wenn die Sektor-Quelle keine Klassifikation liefert. */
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

/**
 * Profilseite: Steckbrief mit Kennzahlen über alle Trades der Person und der Zeitstrahl. Die Trades
 * selbst liefert die Trade-Liste seitenweise (Filter `person`).
 */
export interface MemberDetail extends Member {
  serving: boolean;
  kennzahlen: {
    trades: number;
    ptrMeldungen: number;
    kaeufe: number;
    /** Verkäufe und Teilverkäufe. */
    verkaeufe: number;
    /** Meldedatum des neuesten Trades, `null` ohne Trades. */
    letzteMeldung: string | null;
  };
  mitgliedschaften: (CommitteeMembership & { aktuell: boolean })[];
  /** Sektor-Aufteilung der Trades (Sektor am Handelsdatum, `null`: ohne Angabe), häufigste zuerst. */
  sektoren: { sektor: string | null; trades: number }[];
}

/** Zeile der Seite „Ausschüsse“ mit der Zahl der heutigen Mitglieder. */
export interface CommitteeSummary extends Committee {
  mitglieder: number;
}

/**
 * Ausschuss-Seite: Ober- und Unterausschüsse und Mitglieder mit Zeiträumen. Die Trades während der
 * Mitgliedschaft liefert die Trade-Liste seitenweise (Filter `ausschuss`).
 */
export interface CommitteeDetail extends Committee {
  parent: Committee | null;
  unterausschuesse: Committee[];
  mitglieder: (MembershipRow & { seat: Seat; profile: ProfileValue; aktuell: boolean })[];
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
  /** Quelle je Teil der angezeigten Lesekopie; `null` ohne lesbare Lesekopie. */
  sources: ActiveSources | null;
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
