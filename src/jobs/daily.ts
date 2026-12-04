import type { Problem } from "../shared/api.ts";
import { TRADE_ENDPOINTS, TRADES_SINCE } from "../shared/fmp.ts";
import { dataLayout } from "../shared/paths.ts";
import type { Chamber } from "../shared/trade-id.ts";
import { appendJobStatus, type JobRunEntry } from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { type Clock, isoDay, oneMonthBefore } from "./clock.ts";
import { createFmpClient } from "./fmp/client.ts";
import { rawFileOf, readProtocols, runDir, writeProtocol } from "./fmp/runs.ts";
import type { FmpTransport } from "./fmp/transport.ts";
import { type FetchProtocol, type FetchReason, fetchTrades } from "./trades/fetch-trades.ts";
import { rebuildTrades } from "./trades/rebuild-trades.ts";

const CHAMBERS: readonly Chamber[] = ["house", "senate"];

/** Warum ein Abruf unvollständig blieb, für die Meldung. */
const INCOMPLETE_REASON: Record<FetchReason, string> = {
  "zeitgrenze erreicht": "Der Abruf erreichte die Zeitgrenze, wurde aber nicht angenommen.",
  "ende der daten": "FMP lieferte schon auf Seite 0 keine Trades.",
  seitengrenze: "FMP liefert höchstens Seite 100; die Zeitgrenze lag dahinter.",
  "seite fehlgeschlagen": "Eine Seite kam auch nach allen Wiederholungen nicht an.",
  "unerwartetes format": "Eine Antwort war keine Liste von Trades.",
  "seite 0 nicht stabil":
    "Seite 0 änderte sich 6 Stunden lang in jedem Versuch; der nächste Lauf versucht es erneut.",
};

const incompleteFetch = (laufId: string, p: FetchProtocol): Problem => ({
  schluessel: `abruf-unvollstaendig:${laufId}:${p.endpunkt}`,
  zeitpunkt: p.ende,
  titel: `Abruf von ${p.endpunkt} unvollständig`,
  text: `${INCOMPLETE_REASON[p.grund]}\n\nZeitgrenze ${p.zeitgrenze}, ${p.versuche.length} Versuch(e), Lauf ${laufId}. Bis zum nächsten vollständigen Abruf fehlen eventuell Trades.`,
});

export interface JobContext {
  dataRoot: string;
  transport: FmpTransport;
  clock: Clock;
}

/**
 * Tagesjob: holt die Trades beider Kammern einen Monat zurück, bis 2025-01-01 solange für die Kammer
 * noch kein vollständiger Abruf bis dorthin vorliegt (Erstabruf), baut danach die Lesekopie neu und
 * schreibt den Job-Status samt Meldungen (unvollständiger Abruf, gescheiterter Neubau).
 */
export async function runDailyJob({ dataRoot, transport, clock }: JobContext): Promise<JobRunEntry> {
  const layout = dataLayout(dataRoot);
  const beginn = clock.now();
  const run = runDir(layout.fmpRaw, `${beginn.toISOString().replaceAll(":", "-")}-taeglich`);
  const client = createFmpClient(transport, clock);
  const previous = readProtocols(layout.fmpRaw);

  const abrufe: JobRunEntry["abrufe"] = {};
  const meldungen: Problem[] = [];
  for (const chamber of CHAMBERS) {
    const initialLoadDone = previous.some(
      ({ protocol }) =>
        protocol.kammer === chamber && protocol.vollstaendig && protocol.zeitgrenze <= TRADES_SINCE,
    );
    const cutoff = initialLoadDone ? oneMonthBefore(isoDay(beginn)) : TRADES_SINCE;
    const protocol = await fetchTrades({
      client,
      clock,
      chamber,
      cutoff,
      rawFile: rawFileOf(run, TRADE_ENDPOINTS[chamber]),
    });
    writeProtocol(run, protocol);
    abrufe[chamber] = { vollstaendig: protocol.vollstaendig, zeitgrenze: cutoff, grund: protocol.grund };
    if (!protocol.vollstaendig) meldungen.push(incompleteFetch(run.laufId, protocol));
  }

  const entry: JobRunEntry = {
    typ: "joblauf",
    lauf: run.laufId,
    art: "taeglich",
    beginn: beginn.toISOString(),
    ende: "",
    abrufe,
    lesekopie: "neu gebaut",
    meldungen,
  };
  try {
    publishReadCopy(layout.readCopy, run.laufId, {
      builtAt: clock.now().toISOString(),
      ...rebuildTrades(layout.fmpRaw),
    });
  } catch (error) {
    entry.lesekopie = "fehlgeschlagen";
    entry.fehler = error instanceof Error ? error.message : String(error);
    meldungen.push({
      schluessel: `neubau-gescheitert:${run.laufId}`,
      zeitpunkt: clock.now().toISOString(),
      titel: "Neubau der Lesekopie gescheitert",
      text: `${entry.fehler}\n\nDie bisherige Lesekopie bleibt aktiv. Lauf ${run.laufId}.`,
    });
  }
  entry.ende = clock.now().toISOString();
  appendJobStatus(layout.jobStatus, entry);
  return entry;
}
