import { isoDate } from "../../../shared/dates.ts";
import type { Chamber } from "../../../shared/trade-id.ts";
import type { Clock } from "../../clock.ts";
import { parseRows } from "../../entry-check.ts";
import type { JobKind } from "../../sources.ts";
import type { FmpClient } from "./client.ts";
import { TRADE_ENDPOINTS } from "./trade-id.ts";

/** FMP liefert höchstens Seite 100 („Page maxed at 100“). */
export const MAX_PAGE = 100;
export const PAGE_LIMIT = 250;

export type FetchReason =
  | "zeitgrenze erreicht"
  | "ende der daten"
  | "seitengrenze"
  | "seite fehlgeschlagen"
  | "keine antwort"
  | "unerwartetes format"
  | "seite 0 nicht stabil"
  | "unsortiert";

/**
 * Erste Stelle, an der das Meldedatum gegenüber der vorigen Zeile mit gültigem Meldedatum steigt.
 * Seiten und Zeilen zählen ab 0 (Zeile = Index im JSON-Array der Seite).
 */
export interface SortError {
  seite: number;
  zeile: number;
  meldedatum: string;
  vorigesMeldedatum: string;
  vorigeSeite: number;
  vorigeZeile: number;
}

/**
 * Protokoll eines Trade-Abrufs (je Abruflauf und Endpunkt, nie geändert). Der Neubau zählt nur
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
  /** Nur bei Grund „unsortiert“: wo die Sortierung im letzten Versuch brach. */
  sortierfehler?: SortError;
}

interface FetchTradesOptions {
  client: FmpClient;
  clock: Clock;
  chamber: Chamber;
  cutoff: string;
  rawFile: string;
}

/** So oft holt ein Lauf einen Endpunkt höchstens, wenn sich Seite 0 dabei verschiebt (#78). */
const MAX_ATTEMPTS = 3;
/** Pause vor dem nächsten Versuch nach einer Verschiebung. */
const SHIFT_PAUSE_MS = 60 * 60_000;

type Check = FetchProtocol["versuche"][number]["pruefabruf"];

/**
 * Ruft einen Trade-Endpunkt seitenweise ab, bis die Zeitgrenze erreicht ist, die Daten enden oder
 * eine Seite scheitert. Die Abbruchregel an der Zeitgrenze setzt voraus, dass FMP absteigend nach
 * Meldedatum liefert; jede Zeile mit gültigem Meldedatum wird deshalb mit der vorigen verglichen,
 * auch über Seitengrenzen. Steigt es, endet der Versuch („unsortiert“) und wird nicht angenommen,
 * auch nicht die Seiten davor (#57). Am Ende wird Seite 0 erneut geholt (Prüfabruf): Nur wenn sie
 * unverändert ist, wird der Versuch angenommen. Hat sie sich verschoben, folgt nach einer Stunde ein
 * neuer Versuch; nach drei Versuchen endet der Abruf ohne angenommenen Versuch.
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
    if (attempt.check !== "verschoben" || versuch === MAX_ATTEMPTS) {
      const accepted = attempt.check === "stabil" && attempt.reason !== "unsortiert";
      let grund: FetchReason = attempt.reason;
      if (attempt.check === "verschoben") grund = "seite 0 nicht stabil";
      else if (!attempt.answered && attempt.reason !== "unsortiert") grund = "keine antwort";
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
        ...(grund === "unsortiert" && attempt.sortError && { sortierfehler: attempt.sortError }),
      };
    }
    await clock.sleep(SHIFT_PAUSE_MS);
  }

  async function fetchAttempt(versuch: number) {
    /** Kam auf den letzten Abruf dieses Versuchs eine Antwort, und sei es ein HTTP-Fehler? */
    let answered = true;
    const page = async (seite: number, rolle: "seite" | "pruefabruf") => {
      const record = await client.fetchPage({
        endpoint,
        params: { page: String(seite), limit: String(PAGE_LIMIT) },
        rawFile,
        versuch,
        rolle,
        seite,
      });
      answered = record.status !== 0;
      return record;
    };

    let firstPage: string | null = null;
    let reason: FetchReason = "seitengrenze";
    let reached = false;
    let pages = 0;
    let previous: { meldedatum: string; seite: number; zeile: number } | undefined;
    let sortError: SortError | undefined;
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
        // Eine leere Seite 0 belegt nicht, dass es keine Trades gibt. Bis wohin ein früh endender Abruf
        // abdeckt, bestimmt der Neubau aus den gelieferten Meldedaten (#54).
        reached = seite > 0;
        break;
      }
      for (const [zeile, row] of rows.entries()) {
        const meldedatum = isoDate.safeParse(row.disclosureDate).data;
        if (meldedatum === undefined) continue;
        if (previous && meldedatum > previous.meldedatum) {
          sortError = {
            seite,
            zeile,
            meldedatum,
            vorigesMeldedatum: previous.meldedatum,
            vorigeSeite: previous.seite,
            vorigeZeile: previous.zeile,
          };
          break;
        }
        previous = { meldedatum, seite, zeile };
      }
      if (sortError) {
        reason = "unsortiert";
        break;
      }
      // Absteigend sortiert: Das letzte gültige Meldedatum ist das älteste bisher.
      if (previous && previous.meldedatum < cutoff) {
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
    return { pages, reason, reached, check, sortError, answered };
  }
}

/** Warum ein Abruf unvollständig blieb, für die Meldung. */
const INCOMPLETE_REASON: Record<FetchReason, string> = {
  "zeitgrenze erreicht": "Der Abruf erreichte die Zeitgrenze, wurde aber nicht angenommen.",
  "ende der daten": "FMP lieferte schon auf Seite 0 keine Trades.",
  seitengrenze: "FMP liefert höchstens Seite 100; die Zeitgrenze lag dahinter.",
  "seite fehlgeschlagen": "Eine Seite kam auch nach allen Wiederholungen nicht an.",
  "keine antwort": "FMP antwortete auch nach allen Wiederholungen nicht.",
  "unerwartetes format": "Eine Antwort war keine Liste von Trades.",
  "seite 0 nicht stabil": `Seite 0 änderte sich in jedem von ${MAX_ATTEMPTS} Versuchen; der nächste Lauf versucht es erneut.`,
  unsortiert: "FMP lieferte die Trades nicht absteigend nach Meldedatum.",
};

/** Erklärung für die Meldung „Abruf unvollständig“. */
export const incompleteText = (laufId: string, p: Omit<FetchProtocol, "art">) =>
  p.sortierfehler
    ? unsortedText(laufId, p, p.sortierfehler)
    : `${INCOMPLETE_REASON[p.grund]}\n\nZeitgrenze ${p.zeitgrenze}, ${p.versuche.length} Versuch(e), Lauf ${laufId}. Bis zum nächsten vollständigen Abruf fehlen eventuell Trades.`;

/** Ein unsortierter Abruf sperrt die Kammer, bis jemand die Ursache behebt; die Meldung sagt, wo nachsehen. */
const unsortedText = (laufId: string, p: Omit<FetchProtocol, "art">, s: SortError) =>
  `${INCOMPLETE_REASON.unsortiert} Auf Seite ${s.seite}, Zeile ${s.zeile} steht das Meldedatum ${s.meldedatum}, davor auf Seite ${s.vorigeSeite}, Zeile ${s.vorigeZeile} der ${s.vorigesMeldedatum} (Seiten und Zeilen ab 0 gezählt, Zeilen ohne gültiges Meldedatum übersprungen).

Aus diesem Abruf wurde nichts übernommen, auch nicht die Seiten davor, und nichts gilt als „nicht mehr geliefert“; bestehende Trades bleiben. Sortiert FMP nicht mehr nach Meldedatum, kommen aus dieser Kammer keine neuen Trades, bis die Ursache behoben ist. Hat FMP nur zwischen zwei Seitenabrufen Zeilen nach Seite 0 eingeschoben, wiederholen sich Zeilen am Seitenanfang; dann ist der nächste Lauf wieder vollständig.

Rohdaten: Lauf ${laufId}, Versuch ${p.versuche.at(-1)?.nummer}, Seite ${s.seite} in ${p.endpunkt}.jsonl.gz. Der Abruf hört an der Zeitgrenze (${p.zeitgrenze}) auf und setzt dafür voraus, dass FMP absteigend nach Meldedatum liefert. Hat FMP die Sortierung geändert, muss die Abbruchregel in src/jobs/adapters/fmp/fetch-trades.ts angepasst werden.`;
