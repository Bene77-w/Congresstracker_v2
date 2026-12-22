import type { Problem } from "../shared/api.ts";
import { latestCommittee } from "../shared/committees.ts";
import { addDays, laterDay, TRADES_SINCE } from "../shared/dates.ts";
import { dataLayout } from "../shared/paths.ts";
import { INDEX_SYMBOL } from "../shared/prices.ts";
import type { Part, SourceSelection } from "../shared/sources.ts";
import type { Chamber } from "../shared/trade-id.ts";
import {
  appendJobStatus,
  type JobKind,
  type JobRunEntry,
  type JobStatusEntry,
  readJobStatus,
  sourcesOf,
} from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { backupUserData } from "../storage/user-data.ts";
import { type Clock, isoDay, oneMonthBefore } from "./clock.ts";
import { createDataRepo, type DataRepoRemote } from "./data-repo.ts";
import { replayPrices } from "./prices/prices.ts";
import { correctedMemberships } from "./profiles/corrections.ts";
import {
  pendingTakeoverProblem,
  readCommitteeDirectory,
  readProfiles,
  updateProfiles,
} from "./profiles/update-profiles.ts";
import { replayClassifications } from "./securities/classifications.ts";
import {
  type OpenedSources,
  openSources,
  type SourceRegistry,
  selectSources,
  type TradesPort,
} from "./sources.ts";
import { rebuildTrades } from "./trades/rebuild-trades.ts";

const CHAMBERS: readonly Chamber[] = ["house", "senate"];

export interface JobContext {
  dataRoot: string;
  clock: Clock;
  /** Quellen-Verzeichnis: alle Adapter, die gewählt werden können. */
  quellen: SourceRegistry;
  /** Gewählte Quelle je Teil (Einstellungen `CT_QUELLE_*`); ohne Wert gilt der Standard des Verzeichnisses. */
  auswahl?: { [P in Part]?: string | undefined };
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
      (fetch) => fetch.chamber === chamber && fetch.vollstaendig && fetch.zeitgrenze <= TRADES_SINCE,
    );
    return initialLoadDone ? oneMonthBefore(today) : TRADES_SINCE;
  });

/**
 * Lücke seit dem letzten vollständigen Abruf einer Kammer bei dieser Quelle: Liegt er vor `cutoff`
 * (die Quelle war gewechselt oder der Host stand still), reicht der Abruf bis einen Monat vor ihn
 * zurück, damit spät gemeldete Trades der Zwischenzeit nicht fehlen; sonst bleibt `cutoff`.
 */
function coveringGap(cutoff: string, chamber: Chamber, previous: ReturnType<TradesPort["fetches"]>): string {
  const last = previous
    .filter((f) => f.chamber === chamber && f.vollstaendig)
    .map((f) => isoDay(new Date(f.ende)))
    .sort()
    .at(-1);
  if (last === undefined || last >= cutoff) return cutoff;
  const since = oneMonthBefore(last);
  return laterDay(since, TRADES_SINCE);
}

/**
 * Wochenjob: holt die Trades 365 Tage zurück (nicht vor 2025-01-01), führt das Profil-Update aus und
 * ruft die Klassifikation jedes Symbols bei der Sektor-Quelle ab.
 * Nur ein vollständiger Wochenabruf entfernt Trades als „nicht mehr geliefert“ (beim Neubau aus den
 * Rohdaten).
 */
export const runWeeklyJob = (context: JobContext) =>
  runTradesJob(context, "woechentlich", (_chamber, _previous, today) => {
    const yearBack = addDays(today, -365);
    return laterDay(yearBack, TRADES_SINCE);
  });

/**
 * Der Wochenjob ist fällig sonntags (UTC), wenn der letzte erfolgreiche Wochenlauf (alle Abrufe
 * vollständig, Profile geholt, Lesekopie neu gebaut) mindestens 7 Tage zurückliegt oder fehlt, oder
 * wenn er eine andere Kongress- oder Sektor-Quelle hatte als `current`: Nur der Wochenjob holt diese
 * Teile, sonst zeigte die Lesekopie eine Woche lang Profile bzw. Sektoren der vorigen Quelle.
 */
export function weeklyJobDue(
  entries: readonly JobStatusEntry[],
  now: Date,
  current: SourceSelection,
): boolean {
  if (now.getUTCDay() === 0) return true;
  const last = entries
    .filter(
      (e): e is JobRunEntry =>
        e.typ === "joblauf" &&
        e.art === "woechentlich" &&
        e.lesekopie === "neu gebaut" &&
        !e.profile?.fehler &&
        Object.values(e.abrufe).every((f) => f?.vollstaendig),
    )
    .sort((a, b) => b.ende.localeCompare(a.ende))[0];
  if (!last) return true;
  const sources = sourcesOf(last);
  if (sources.kongress !== current.kongress || sources.sektor !== current.sektor) return true;
  return now.getTime() - Date.parse(last.ende) >= 7 * DAY_MS;
}

/**
 * Ein Joblauf: der Tagesjob, danach der Wochenjob, wenn er fällig ist; nie gleichzeitig. Bricht der
 * Tagesjob vor dem ersten Abruf ab (ungültige Quelle), entfällt der Wochenjob.
 */
export async function runScheduledJobs(context: JobContext): Promise<JobRunEntry[]> {
  const daily = await runDailyJob(context);
  if (daily.abgebrochen) return [daily];
  const entries = readJobStatus(dataLayout(context.dataRoot).jobStatus);
  if (!weeklyJobDue(entries, context.clock.now(), sourcesOf(daily))) return [daily];
  return [daily, await runWeeklyJob(context)];
}

const DAY_MS = 24 * 60 * 60_000;

/**
 * Gemeinsamer Ablauf von Tages- und Wochenjob: Quellen je Teil prüfen und öffnen (bei ungültiger
 * Auswahl Abbruch vor dem ersten Abruf), Daten-Repo holen, je Kammer abrufen bis zur Zeitgrenze,
 * wöchentlich die Profile aktualisieren, täglich die Kurse und wöchentlich die Klassifikation der
 * Trade-Symbole abrufen (nicht bei einer Quelle, die schon beiden Trade-Abrufen nicht antwortete,
 * #77), danach die Lesekopie aus allen Rohdaten und Profilen neu bauen, Nutzerdaten
 * sichern, committen und pushen und den Job-Status samt Meldungen (unvollständiger Abruf,
 * Profil-Update, gescheiterter Neubau oder Push) anhängen.
 */
async function runTradesJob(
  { dataRoot, clock, quellen, auswahl: wanted = {}, dataRepo, userDataBackup }: JobContext,
  art: JobKind,
  cutoffFor: (chamber: Chamber, previous: ReturnType<TradesPort["fetches"]>, today: string) => string,
): Promise<JobRunEntry> {
  const layout = dataLayout(dataRoot);
  const beginn = clock.now();
  const laufId = `${beginn.toISOString().replaceAll(":", "-")}-${art}`;
  const { auswahl, problems } = selectSources(quellen, wanted, { laufId, zeitpunkt: beginn.toISOString() });
  let sources: OpenedSources | undefined;
  if (problems.length === 0) {
    try {
      sources = openSources(quellen, auswahl, { dataRoot, clock });
    } catch (error) {
      problems.push({
        schluessel: `quelle-zugang:${laufId}`,
        zeitpunkt: clock.now().toISOString(),
        titel: "Zugang zu einer Quelle fehlt",
        text: `${error instanceof Error ? error.message : String(error)}\n\nDer Job hat vor dem ersten Abruf abgebrochen und nichts geändert; die bisherige Lesekopie bleibt. Lauf ${laufId}.`,
      });
    }
  }
  if (!sources) {
    const aborted: JobRunEntry = {
      typ: "joblauf",
      lauf: laufId,
      art,
      beginn: beginn.toISOString(),
      ende: clock.now().toISOString(),
      quellen: auswahl,
      abrufe: {},
      lesekopie: "fehlgeschlagen",
      fehler: problems.map((p) => p.titel).join("; "),
      abgebrochen: "vor dem ersten Abruf",
      meldungen: problems,
    };
    appendJobStatus(layout.jobStatus, aborted);
    return aborted;
  }

  const repo = dataRepo && createDataRepo(layout.dataRepo, dataRepo);
  const pullError = repo?.pull();
  const previous = sources.trades.fetches();

  const abrufe: JobRunEntry["abrufe"] = {};
  const meldungen: Problem[] = [];
  let tradesOhneAntwort = true;
  for (const chamber of CHAMBERS) {
    const cutoff = coveringGap(cutoffFor(chamber, previous, isoDay(beginn)), chamber, previous);
    const fetched = await sources.trades.fetch({ laufId, art, chamber, cutoff });
    abrufe[chamber] = { vollstaendig: fetched.vollstaendig, zeitgrenze: cutoff, grund: fetched.grund };
    tradesOhneAntwort &&= fetched.ohneAntwort;
    if (!fetched.vollstaendig)
      meldungen.push({
        schluessel: `abruf-unvollstaendig:${laufId}:${fetched.name}`,
        zeitpunkt: fetched.ende,
        titel: `Abruf von ${fetched.name} unvollständig`,
        text: fetched.text,
      });
  }

  // Ohne Netz kostete jedes Symbol alle Wiederholungen; der nächste Lauf holt Fehlendes nach.
  const erreichbar = (part: "kurse" | "sektor") => !(tradesOhneAntwort && auswahl[part] === auswahl.trades);

  const entry: JobRunEntry = {
    typ: "joblauf",
    lauf: laufId,
    art,
    beginn: beginn.toISOString(),
    ende: "",
    quellen: auswahl,
    abrufe,
    lesekopie: "neu gebaut",
    meldungen,
  };
  if (art === "woechentlich") {
    const { fehler, ...result } = updateProfiles(
      sources.kongress,
      {
        ...sources.aktiv.kongress,
        labelOf: (name) => quellen.quellen.find((q) => q.name === name)?.label ?? name,
      },
      layout.profiles,
      {
        now: clock.now(),
        laufId,
      },
    );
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
    const { trades, problems } = rebuildTrades(sources.trades, sources.aktiv.trades.label, members);
    const prices = replayPrices(sources.kurse);
    if (art === "taeglich" && erreichbar("kurse")) await prices.fetch(laufId, trades);
    const classifications = replayClassifications(sources.sektor);
    if (art === "woechentlich" && erreichbar("sektor")) {
      const symbols = prices.symbols(trades).filter((s) => s !== INDEX_SYMBOL);
      await classifications.fetch(laufId, symbols);
    }
    const { problems: priceProblems, ...priceData } = prices.result();
    const corrected = correctedMemberships(layout.profiles, profiles, clock.now().toISOString());
    const { problems: classificationProblems, history } = classifications.result();
    const takeover = pendingTakeoverProblem(
      layout.profiles,
      sources.aktiv.kongress.label,
      clock.now().toISOString().slice(0, 10),
    );
    publishReadCopy(layout.readCopy, laufId, {
      builtAt: clock.now().toISOString(),
      sources: sources.aktiv,
      members,
      committees: Object.entries(readCommitteeDirectory(layout.profiles)).flatMap(([code, changes]) => {
        const latest = latestCommittee(changes);
        return latest ? [{ code, ...latest, oberausschuss: latest.oberausschuss ?? null }] : [];
      }),
      memberships: corrected.memberships,
      trades,
      problems: [
        ...problems,
        ...priceProblems,
        ...corrected.problems,
        ...classificationProblems,
        ...(takeover ? [takeover] : []),
      ],
      prices: priceData,
      classifications: history,
    });
  } catch (error) {
    entry.lesekopie = "fehlgeschlagen";
    entry.fehler = error instanceof Error ? error.message : String(error);
    meldungen.push({
      schluessel: `neubau-gescheitert:${laufId}`,
      zeitpunkt: clock.now().toISOString(),
      titel: "Neubau der Lesekopie gescheitert",
      text: `${entry.fehler}\n\nDie bisherige Lesekopie bleibt aktiv. Lauf ${laufId}.`,
    });
  }
  backupUserData(layout.userData, userDataBackup ?? layout.userDataBackup);
  const pushError = repo?.commitAndPush(`Lauf ${laufId}`);
  if (pushError) {
    meldungen.push({
      schluessel: `push-gescheitert:${laufId}`,
      zeitpunkt: clock.now().toISOString(),
      titel: "Push ins Daten-Repo gescheitert",
      text: `${pullError ? `Holen: ${pullError}\n\nPush: ` : ""}${pushError}\n\nDie Änderungen bleiben im lokalen Klon, der nächste Lauf pusht sie mit. Die Lesekopie ist davon nicht betroffen. Lauf ${laufId}.`,
    });
  }
  entry.ende = clock.now().toISOString();
  appendJobStatus(layout.jobStatus, entry);
  return entry;
}
