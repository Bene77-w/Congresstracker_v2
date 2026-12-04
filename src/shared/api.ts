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

/** Betriebsstatus für die Kopfzeile jeder Seite. */
export interface OperationsStatus {
  /** Ende des letzten Laufs, in dem jeder Trade-Abruf vollständig war (ISO), sonst `null`. */
  lastCompleteFetch: string | null;
  readCopy: ReadCopyState;
  image: { tag: string; sha: string };
}

/** Bereiche mit Gelesen-Status; der Schlüssel ist die ID darin (bei PTR-Meldungen die PTR-ID). */
export const READ_SCOPES = ["ptr"] as const;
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
