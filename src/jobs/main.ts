import { readFileSync } from "node:fs";
import { readConfig } from "../shared/config.ts";
import { createHttpTransport } from "./adapters/fmp/transport.ts";
import { createSourceRegistry } from "./adapters/index.ts";
import { systemClock } from "./clock.ts";
import { type JobContext, runScheduledJobs } from "./jobs.ts";

// Einstiegspunkt des Joblaufs im Container. FMP-Key und Deploy-Key des Daten-Repos liegen in Dateien,
// die nur der Job-Container eingebunden bekommt (CT_FMP_KEY_FILE, CT_DEPLOY_KEY_FILE). Der FMP-Key wird
// nur gelesen, wenn ein Teil FMP nutzt; die Quelle je Teil wählen CT_QUELLE_TRADES, CT_QUELLE_KURSE,
// CT_QUELLE_SEKTOR und CT_QUELLE_KONGRESS (ohne Wert die heutige Quelle).
const config = readConfig(process.env);
const remote = process.env.CT_DATA_REPO_REMOTE;
if (!remote) throw new Error("CT_DATA_REPO_REMOTE fehlt: Git-Remote des privaten Daten-Repos");

const {
  CT_DEPLOY_KEY_FILE: deployKey,
  CT_USER_DATA_BACKUP: userDataBackup,
  CT_FMP_KEY_FILE: keyFile,
} = process.env;

const quellen = createSourceRegistry({
  fmp: () => {
    if (!keyFile) throw new Error("CT_FMP_KEY_FILE fehlt: Pfad zur Datei mit dem FMP-Key");
    return createHttpTransport(readFileSync(keyFile, "utf8").trim());
  },
  legislators: config.legislators,
});

const context: JobContext = {
  dataRoot: config.dataRoot,
  clock: systemClock,
  quellen,
  auswahl: {
    trades: process.env.CT_QUELLE_TRADES,
    kurse: process.env.CT_QUELLE_KURSE,
    sektor: process.env.CT_QUELLE_SEKTOR,
    kongress: process.env.CT_QUELLE_KONGRESS,
  },
  dataRepo: { remote, ...(deployKey && { deployKey }) },
  ...(userDataBackup && { userDataBackup }),
};
for (const entry of await runScheduledJobs(context)) {
  console.log(
    JSON.stringify({
      lauf: entry.lauf,
      quellen: entry.quellen,
      abrufe: entry.abrufe,
      lesekopie: entry.lesekopie,
    }),
  );
  if (entry.lesekopie === "fehlgeschlagen") process.exitCode = 1;
}
