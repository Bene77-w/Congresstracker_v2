import { isoDate, TRADE_ENDPOINTS } from "../../shared/fmp.ts";
import type { Chamber } from "../../shared/trade-id.ts";
import type { Clock } from "../clock.ts";
import type { FmpClient } from "../fmp/client.ts";

/** FMP liefert höchstens Seite 100 („Page maxed at 100“). */
export const MAX_PAGE = 100;
export const PAGE_LIMIT = 250;

export type FetchReason =
  | "zeitgrenze erreicht"
  | "ende der daten"
  | "seitengrenze"
  | "seite fehlgeschlagen"
  | "unerwartetes format"
  | "seite 0 nicht stabil";

/**
 * Protokoll eines Trade-Abrufs (je Abruflauf und Endpunkt, nie geändert). Der Rebuild zählt nur
 * die Seiten des angenommenen Versuchs; Prüfabrufe und verworfene Versuche zählen nie.
 */
export interface FetchProtocol {
  endpunkt: string;
  kammer: Chamber;
  /** Ältestes Meldedatum, bis zu dem der Abruf zurückreichen soll. */
  zeitgrenze: string;
  beginn: string;
  ende: string;
  versuche: { nummer: number; seiten: number; pruefabruf: "stabil" | "verschoben" | "fehlgeschlagen" }[];
  angenommenerVersuch: number | null;
  vollstaendig: boolean;
  grund: FetchReason;
}

interface FetchTradesOptions {
  client: FmpClient;
  clock: Clock;
  chamber: Chamber;
  cutoff: string;
  rawFile: string;
}

/**
 * Ruft einen Trade-Endpunkt seitenweise ab, bis die Zeitgrenze erreicht ist, die Daten enden oder
 * eine Seite scheitert. Am Ende wird Seite 0 erneut geholt (Prüfabruf): Nur wenn sie unverändert
 * ist, wird der Versuch angenommen, sonst hätten sich Zeilen zwischen den Seiten verschoben.
 */
export async function fetchTrades({
  client,
  clock,
  chamber,
  cutoff,
  rawFile,
}: FetchTradesOptions): Promise<FetchProtocol> {
  const endpoint = TRADE_ENDPOINTS[chamber];
  const beginn = clock.now().toISOString();
  const versuch = 1;
  const page = (seite: number, rolle: "seite" | "pruefabruf") =>
    client.fetchPage({
      endpoint,
      params: { page: String(seite), limit: String(PAGE_LIMIT) },
      rawFile,
      versuch,
      rolle,
      seite,
    });

  let firstPage: string | null = null;
  let reason: FetchReason = "seitengrenze";
  let reached = false;
  let pages = 0;
  for (let seite = 0; seite <= MAX_PAGE; seite++) {
    const response = await page(seite, "seite");
    pages++;
    if (response.status !== 200) {
      reason = "seite fehlgeschlagen";
      break;
    }
    const rows = parseRows(response.body);
    if (rows === null) {
      reason = "unerwartetes format";
      break;
    }
    if (seite === 0) firstPage = response.body;
    if (rows.length === 0) {
      reason = "ende der daten";
      reached = seite > 0; // eine leere Seite 0 belegt nicht, dass es keine Trades gibt
      break;
    }
    if (rows.some((row) => (isoDate.safeParse(row.disclosureDate).data ?? cutoff) < cutoff)) {
      reason = "zeitgrenze erreicht";
      reached = true;
      break;
    }
  }

  let check: FetchProtocol["versuche"][number]["pruefabruf"] = "fehlgeschlagen";
  if (firstPage !== null) {
    const again = await page(0, "pruefabruf");
    if (again.status === 200) check = again.body === firstPage ? "stabil" : "verschoben";
  }
  const accepted = check === "stabil";
  if (!accepted && reached) reason = "seite 0 nicht stabil";

  return {
    endpunkt: endpoint,
    kammer: chamber,
    zeitgrenze: cutoff,
    beginn,
    ende: clock.now().toISOString(),
    versuche: [{ nummer: versuch, seiten: pages, pruefabruf: check }],
    angenommenerVersuch: accepted ? versuch : null,
    vollstaendig: accepted && reached,
    grund: reason,
  };
}

/** Eine Trade-Seite ist ein JSON-Array von Objekten; sonst `null` (unerwartetes Format). */
export function parseRows(body: string): Record<string, unknown>[] | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((row) =>
      row !== null && typeof row === "object" ? (row as Record<string, unknown>) : {},
    );
  } catch {
    return null;
  }
}
