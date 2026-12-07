import type { Problem } from "../shared/api.ts";
import { latestCommittee } from "../shared/committees.ts";
import { addDays, TRADE_ENDPOINTS, TRADES_SINCE } from "../shared/fmp.ts";
import { dataLayout } from "../shared/paths.ts";
import { INDEX_SYMBOL } from "../shared/prices.ts";
import type { Chamber } from "../shared/trade-id.ts";
import {
  appendJobStatus,
  type JobKind,
  type JobRunEntry,
  type JobStatusEntry,
  readJobStatus,
} from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { backupUserData } from "../storage/user-data.ts";
import { type Clock, isoDay, oneMonthBefore } from "./clock.ts";
import { createDataRepo, type DataRepoRemote } from "./data-repo.ts";
import { createFmpClient } from "./fmp/client.ts";
import { rawFileOf, readProtocols, runDir, writeProtocol } from "./fmp/runs.ts";
import type { FmpTransport } from "./fmp/transport.ts";
import { replayPrices } from "./prices/prices.ts";
import { correctedMemberships } from "./profiles/corrections.ts";
import { createSourceRepo } from "./profiles/source.ts";
import { readCommitteeDirectory, readProfiles, updateProfiles } from "./profiles/update-profiles.ts";
import { replayClassifications } from "./securities/classifications.ts";
import { type FetchProtocol, type FetchReason, fetchTrades, type SortError } from "./trades/fetch-trades.ts";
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
  unsortiert: "FMP lieferte die Trades nicht absteigend nach Meldedatum.",
};

const incompleteFetch = (laufId: string, p: Omit<FetchProtocol, "art">): Problem => ({
  schluessel: `abruf-unvollstaendig:${laufId}:${p.endpunkt}`,
  zeitpunkt: p.ende,
  titel: `Abruf von ${p.endpunkt} unvollständig`,
  text: p.sortierfehler
    ? unsortedText(laufId, p, p.sortierfehler)
    : `${INCOMPLETE_REASON[p.grund]}\n\nZeitgrenze ${p.zeitgrenze}, ${p.versuche.length} Versuch(e), Lauf ${laufId}. Bis zum nächsten vollständigen Abruf fehlen eventuell Trades.`,
});

/** Ein unsortierter Abruf sperrt die Kammer, bis jemand die Ursache behebt; die Meldung sagt, wo nachsehen. */
const unsortedText = (laufId: string, p: Omit<FetchProtocol, "art">, s: SortError) =>
  `${INCOMPLETE_REASON.unsortiert} Auf Seite ${s.seite}, Zeile ${s.zeile} steht das Meldedatum ${s.meldedatum}, davor auf Seite ${s.vorigeSeite}, Zeile ${s.vorigeZeile} der ${s.vorigesMeldedatum} (Seiten und Zeilen ab 0 gezählt, Zeilen ohne gültiges Meldedatum übersprungen).

Aus diesem Abruf wurde nichts übernommen, auch nicht die Seiten davor, und nichts gilt als „nicht mehr geliefert“; bestehende Trades bleiben. Sortiert FMP nicht mehr nach Meldedatum, kommen aus dieser Kammer keine neuen Trades, bis die Ursache behoben ist. Hat FMP nur zwischen zwei Seitenabrufen Zeilen nach Seite 0 eingeschoben, wiederholen sich Zeilen am Seitenanfang; dann ist der nächste Lauf wieder vollständig.

Rohdaten: Lauf ${laufId}, Versuch ${p.versuche.at(-1)?.nummer}, Seite ${s.seite} in ${p.endpunkt}.jsonl.gz. Der Abruf hört an der Zeitgrenze (${p.zeitgrenze}) auf und setzt dafür voraus, dass FMP absteigend nach Meldedatum liefert. Hat FMP die Sortierung geändert, muss die Abbruchregel in src/jobs/trades/fetch-trades.ts angepasst werden.`;

export interface JobContext {
  dataRoot: string;
  transport: FmpTransport;
  clock: Clock;
  /** Git-Remote von congress-legislators; Tests geben ein lokales Repo vor. */
  legislators: string;
  /** Remote des Daten-Repos; ohne bleibt das Daten-Repo ein Verzeichnis ohne Commit (Tests). */
  dataRepo?: DataRepoRemote;
  /** Sicherungsziel der Nutzerdaten; Standard ist ein Pfad im Daten-Repo. */
  userDataBackup?: string;
}

/**
 * Tagesjob: holt die Trades beider Kammern einen Monat zurück, bis 2025-01-01 solange für die Kammer
 * noch kein vollständiger Abruf bis dorthin vorliegt (Erstabruf), danach Tickerwechsel und Kurse.
 */
export const runDailyJob = (context: JobContext) =>
  runTradesJob(context, "taeglich", (chamber, previous, today) => {
    const initialLoadDone = previous.some(
      ({ protocol }) =>
        protocol.kammer === chamber && protocol.vollstaendig && protocol.zeitgrenze <= TRADES_SINCE,
    );
    return initialLoadDone ? oneMonthBefore(today) : TRADES_SINCE;
  });

/**
 * Wochenjob: holt die Trades 365 Tage zurück (nicht vor 2025-01-01), führt das Profil-Update aus und
 * ruft die Klassifikation (`profile`, `sec-profile`) jedes Symbols ab.
 * Nur ein vollständiger Wochenabruf entfernt Trades als „nicht mehr geliefert“ (beim Neubau aus den
 * Rohdaten).
 */
export const runWeeklyJob = (context: JobContext) =>
  runTradesJob(context, "woechentlich", (_chamber, _previous, today) => {
    const yearBack = addDays(today, -365);
    return yearBack < TRADES_SINCE ? TRADES_SINCE : yearBack;
  });

/**
 * Der Wochenjob ist fällig sonntags (UTC) oder wenn der letzte erfolgreiche Wochenlauf (alle Abrufe
 * vollständig, Profile geholt, Lesekopie neu gebaut) mindestens 7 Tage zurückliegt oder fehlt.
 */
export function weeklyJobDue(entries: readonly JobStatusEntry[], now: Date): boolean {
  if (now.getUTCDay() === 0) return true;
  const last = entries
    .filter(
      (e) =>
        e.typ === "joblauf" &&
        e.art === "woechentlich" &&
        e.lesekopie === "neu gebaut" &&
        !e.profile?.fehler &&
        Object.values(e.abrufe).every((f) => f?.vollstaendig),
    )
    .map((e) => Date.parse(e.ende))
    .sort((a, b) => b - a)[0];
  return last === undefined || now.getTime() - last >= 7 * DAY_MS;
}

/** Ein Joblauf: der Tagesjob, danach der Wochenjob, wenn er fällig ist; nie gleichzeitig. */
export async function runScheduledJobs(context: JobContext): Promise<JobRunEntry[]> {
  const daily = await runDailyJob(context);
  const entries = readJobStatus(dataLayout(context.dataRoot).jobStatus);
  if (!weeklyJobDue(entries, context.clock.now())) return [daily];
  return [daily, await runWeeklyJob(context)];
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Gemeinsamer Ablauf von Tages- und Wochenjob: Daten-Repo holen, je Kammer abrufen bis zur
 * Zeitgrenze, Protokoll schreiben, wöchentlich die Profile aktualisieren, täglich die Kurse und
 * wöchentlich die Klassifikation der Trade-Symbole abrufen, danach die Lesekopie aus allen Rohdaten und Profilen neu bauen, Nutzerdaten
 * sichern, committen und pushen und den Job-Status samt Meldungen (unvollständiger Abruf,
 * Profil-Update, gescheiterter Neubau oder Push) anhängen.
 */
async function runTradesJob(
  { dataRoot, transport, clock, legislators, dataRepo, userDataBackup }: JobContext,
  art: JobKind,
  cutoffFor: (chamber: Chamber, previous: ReturnType<typeof readProtocols>, today: string) => string,
): Promise<JobRunEntry> {
  const layout = dataLayout(dataRoot);
  const repo = dataRepo && createDataRepo(layout.dataRepo, dataRepo);
  const pullError = repo?.pull();
  const beginn = clock.now();
  const run = runDir(layout.fmpRaw, `${beginn.toISOString().replaceAll(":", "-")}-${art}`);
  const client = createFmpClient(transport, clock);
  const previous = readProtocols(layout.fmpRaw);

  const abrufe: JobRunEntry["abrufe"] = {};
  const meldungen: Problem[] = [];
  for (const chamber of CHAMBERS) {
    const cutoff = cutoffFor(chamber, previous, isoDay(beginn));
    const protocol = await fetchTrades({
      client,
      clock,
      chamber,
      cutoff,
      rawFile: rawFileOf(run, TRADE_ENDPOINTS[chamber]),
    });
    writeProtocol(run, { ...protocol, art });
    abrufe[chamber] = { vollstaendig: protocol.vollstaendig, zeitgrenze: cutoff, grund: protocol.grund };
    if (!protocol.vollstaendig) meldungen.push(incompleteFetch(run.laufId, protocol));
  }

  const entry: JobRunEntry = {
    typ: "joblauf",
    lauf: run.laufId,
    art,
    beginn: beginn.toISOString(),
    ende: "",
    abrufe,
    lesekopie: "neu gebaut",
    meldungen,
  };
  if (art === "woechentlich") {
    const source = createSourceRepo(layout.legislators, legislators);
    const { fehler, ...result } = updateProfiles(source, layout.profiles, {
      now: clock.now(),
      laufId: run.laufId,
    });
    entry.profile = { quellstaende: result.quellstaende, ...(fehler && { fehler }) };
    meldungen.push(...result.meldungen);
  }
  try {
    // Nur wer ein Profil hat, ist Mitglied; Sitze ohne Profil bleiben im Daten-Repo.
    const profiles = readProfiles(layout.profiles).flatMap((p) => {
      const latest = p.profil.at(-1);
      return latest ? [{ ...p, profile: latest.wert }] : [];
    });
    const members = profiles.map(({ bioguide, profile }) => ({ bioguide, profile }));
    const { trades, problems } = rebuildTrades(layout.fmpRaw, members);
    const prices = replayPrices(layout.fmpRaw);
    if (art === "taeglich")
      await prices.fetch(
        client,
        run,
        trades.map((t) => t.symbol),
      );
    const classifications = replayClassifications(layout.fmpRaw);
    if (art === "woechentlich") {
      const symbols = prices.symbols(trades.map((t) => t.symbol)).filter((s) => s !== INDEX_SYMBOL);
      await classifications.fetch(client, run, symbols);
    }
    const { problems: priceProblems, ...priceData } = prices.result();
    const corrected = correctedMemberships(layout.profiles, profiles, clock.now().toISOString());
    const { problems: classificationProblems, history } = classifications.result();
    publishReadCopy(layout.readCopy, run.laufId, {
      builtAt: clock.now().toISOString(),
      members,
      committees: Object.entries(readCommitteeDirectory(layout.profiles)).flatMap(([code, changes]) => {
        const latest = latestCommittee(changes);
        return latest ? [{ code, ...latest, oberausschuss: latest.oberausschuss ?? null }] : [];
      }),
      memberships: corrected.memberships,
      trades,
      problems: [...problems, ...priceProblems, ...corrected.problems, ...classificationProblems],
      prices: priceData,
      classifications: history,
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
  backupUserData(layout.userData, userDataBackup ?? layout.userDataBackup);
  const pushError = repo?.commitAndPush(`Lauf ${run.laufId}`);
  if (pushError) {
    meldungen.push({
      schluessel: `push-gescheitert:${run.laufId}`,
      zeitpunkt: clock.now().toISOString(),
      titel: "Push ins Daten-Repo gescheitert",
      text: `${pullError ? `Holen: ${pullError}\n\nPush: ` : ""}${pushError}\n\nDie Änderungen bleiben im lokalen Klon, der nächste Lauf pusht sie mit. Die Lesekopie ist davon nicht betroffen. Lauf ${run.laufId}.`,
    });
  }
  entry.ende = clock.now().toISOString();
  appendJobStatus(layout.jobStatus, entry);
  return entry;
}
