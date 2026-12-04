// Verträge der JSON-API zwischen Server und SPA.
import type { Chamber, TradeField } from "./trade-id.ts";

/** Ein Trade der Lesekopie: IDs, Kammer und die Felder der festen Feldliste unverändert. */
export type Trade = {
  tradeId: string;
  ptrId: string;
  chamber: Chamber;
  link: string;
} & { [K in TradeField]: string | null };

/** Eine PTR-Meldung mit ihren Trades. */
export interface PtrFiling {
  ptrId: string;
  link: string;
  chamber: Chamber;
  /** Meldetag (spätestes `disclosureDate` ihrer Trades). */
  disclosureDate: string;
  senateID: string | null;
  firstName: string | null;
  lastName: string | null;
  office: string | null;
  district: string | null;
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
