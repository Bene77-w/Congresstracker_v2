import { isoDate, TRADE_ENDPOINTS } from "../../shared/fmp.ts";
import type { Chamber } from "../../shared/trade-id.ts";
import type { JobKind } from "../../storage/job-status.ts";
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
  /** Lauf, zu dem der Abruf gehört; nur ein vollständiger Wochenabruf entfernt Trades. */
  art: JobKind;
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

/** Nach so langer Zeit ohne stabile Seite 0 bricht der Abruf eines Endpunkts ab. */
const MAX_SHIFT_RETRY_MS = 6 * 60 * 60_000;
/** Pause vor dem nächsten Versuch nach einer Verschiebung: 1, 2, 4, 8, dann 15 Minuten. */
const shiftPause = (versuch: number) => Math.min(2 ** (versuch - 1), 15) * 60_000;

type Check = FetchProtocol["versuche"][number]["pruefabruf"];

/**
 * Ruft einen Trade-Endpunkt seitenweise ab, bis die Zeitgrenze erreicht ist, die Daten enden oder
 * eine Seite scheitert. Am Ende wird Seite 0 erneut geholt (Prüfabruf): Nur wenn sie unverändert
 * ist, wird der Versuch angenommen. Hat sie sich verschoben, folgt nach einer wachsenden Pause ein
 * neuer Versuch, bis Seite 0 stabil bleibt; nach 6 Stunden bricht der Abruf ohne angenommenen
 * Versuch ab.
 */
export async function fetchTrades({
  client,
  clock,
  chamber,
  cutoff,
  rawFile,
}: FetchTradesOptions): Promise<Omit<FetchProtocol, "art">> {
  const endpoint = TRADE_ENDPOINTS[chamber];
  const start = clock.now();
  const versuche: FetchProtocol["versuche"] = [];

  for (let versuch = 1; ; versuch++) {
    const attempt = await fetchAttempt(versuch);
    versuche.push({ nummer: versuch, seiten: attempt.pages, pruefabruf: attempt.check });
    const pause = shiftPause(versuch);
    const giveUp = clock.now().getTime() + pause - start.getTime() > MAX_SHIFT_RETRY_MS;
    if (attempt.check !== "verschoben" || giveUp) {
      const accepted = attempt.check === "stabil";
      let grund: FetchReason = attempt.reason;
      if (attempt.check === "verschoben") grund = "seite 0 nicht stabil";
      else if (!accepted && attempt.reached) grund = "seite fehlgeschlagen"; // Prüfabruf scheiterte
      return {
        endpunkt: endpoint,
        kammer: chamber,
        zeitgrenze: cutoff,
        beginn: start.toISOString(),
        ende: clock.now().toISOString(),
        versuche,
        angenommenerVersuch: accepted ? versuch : null,
        vollstaendig: accepted && attempt.reached,
        grund,
      };
    }
    await clock.sleep(pause);
  }

  async function fetchAttempt(versuch: number) {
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

    let check: Check = "fehlgeschlagen";
    if (firstPage !== null) {
      const again = await page(0, "pruefabruf");
      if (again.status === 200) check = again.body === firstPage ? "stabil" : "verschoben";
    }
    return { pages, reason, reached, check };
  }
}

/** Eine Trade-Seite ist ein JSON-Array von Objekten; sonst `null` (unerwartetes Format). */
export function parseRows(body: string): Record<string, unknown>[] | null {
  try {
    const parsed: unknown = JSON.parse(body);
    const isRow = (row: unknown) => row !== null && typeof row === "object" && !Array.isArray(row);
    return Array.isArray(parsed) && parsed.every(isRow) ? (parsed as Record<string, unknown>[]) : null;
  } catch {
    return null;
  }
}
