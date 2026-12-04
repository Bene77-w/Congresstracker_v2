import { TRADE_ENDPOINTS } from "../shared/fmp.ts";
import { dataLayout } from "../shared/paths.ts";
import type { Chamber } from "../shared/trade-id.ts";
import { appendJobStatus, type JobRunEntry } from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { type Clock, isoDay, oneMonthBefore } from "./clock.ts";
import { createFmpClient } from "./fmp/client.ts";
import { rawFileOf, readProtocols, runDir, writeProtocol } from "./fmp/runs.ts";
import type { FmpTransport } from "./fmp/transport.ts";
import { fetchTrades } from "./trades/fetch-trades.ts";
import { rebuildTrades } from "./trades/rebuild-trades.ts";

/** Beginn des Bestands: der 119. Kongress. */
export const INITIAL_CUTOFF = "2025-01-01";
const CHAMBERS: readonly Chamber[] = ["house", "senate"];

export interface JobContext {
  dataRoot: string;
  transport: FmpTransport;
  clock: Clock;
}

/**
 * Tagesjob: holt die Trades beider Kammern einen Monat zurück, bis 2025-01-01 solange für die Kammer
 * noch kein vollständiger Abruf bis dorthin vorliegt (Erstabruf), baut danach die Lesekopie neu und
 * schreibt den Job-Status.
 */
export async function runDailyJob({ dataRoot, transport, clock }: JobContext): Promise<JobRunEntry> {
  const layout = dataLayout(dataRoot);
  const beginn = clock.now();
  const run = runDir(layout.fmpRaw, `${beginn.toISOString().replaceAll(":", "-")}-taeglich`);
  const client = createFmpClient(transport, clock);
  const previous = readProtocols(layout.fmpRaw);

  const abrufe: JobRunEntry["abrufe"] = {};
  for (const chamber of CHAMBERS) {
    const initialLoadDone = previous.some(
      ({ protocol }) =>
        protocol.kammer === chamber && protocol.vollstaendig && protocol.zeitgrenze <= INITIAL_CUTOFF,
    );
    const cutoff = initialLoadDone ? oneMonthBefore(isoDay(beginn)) : INITIAL_CUTOFF;
    const protocol = await fetchTrades({
      client,
      clock,
      chamber,
      cutoff,
      rawFile: rawFileOf(run, TRADE_ENDPOINTS[chamber]),
    });
    writeProtocol(run, protocol);
    abrufe[chamber] = { vollstaendig: protocol.vollstaendig, zeitgrenze: cutoff, grund: protocol.grund };
  }

  const entry: JobRunEntry = {
    typ: "joblauf",
    lauf: run.laufId,
    art: "taeglich",
    beginn: beginn.toISOString(),
    ende: "",
    abrufe,
    lesekopie: "neu gebaut",
  };
  try {
    publishReadCopy(layout.readCopy, run.laufId, {
      builtAt: clock.now().toISOString(),
      trades: rebuildTrades(layout.fmpRaw),
    });
  } catch (error) {
    entry.lesekopie = "fehlgeschlagen";
    entry.fehler = error instanceof Error ? error.message : String(error);
  }
  entry.ende = clock.now().toISOString();
  appendJobStatus(layout.jobStatus, entry);
  return entry;
}
