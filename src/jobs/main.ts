import { readFileSync } from "node:fs";
import { readConfig } from "../shared/config.ts";
import { systemClock } from "./clock.ts";
import { createHttpTransport } from "./fmp/transport.ts";
import { runScheduledJobs } from "./jobs.ts";

// Einstiegspunkt des Joblaufs im Container. FMP-Key und Deploy-Key des Daten-Repos liegen in Dateien,
// die nur der Job-Container eingebunden bekommt (CT_FMP_KEY_FILE, CT_DEPLOY_KEY_FILE).
const config = readConfig(process.env);
const keyFile = process.env.CT_FMP_KEY_FILE;
if (!keyFile) throw new Error("CT_FMP_KEY_FILE fehlt: Pfad zur Datei mit dem FMP-Key");
const transport = createHttpTransport(readFileSync(keyFile, "utf8").trim());
const remote = process.env.CT_DATA_REPO_REMOTE;
if (!remote) throw new Error("CT_DATA_REPO_REMOTE fehlt: Git-Remote des privaten Daten-Repos");

const { CT_DEPLOY_KEY_FILE: deployKey, CT_USER_DATA_BACKUP: userDataBackup } = process.env;

const context = {
  dataRoot: config.dataRoot,
  legislators: config.legislators,
  transport,
  clock: systemClock,
  dataRepo: { remote, ...(deployKey && { deployKey }) },
  ...(userDataBackup && { userDataBackup }),
};
for (const entry of await runScheduledJobs(context)) {
  console.log(JSON.stringify({ lauf: entry.lauf, abrufe: entry.abrufe, lesekopie: entry.lesekopie }));
  if (entry.lesekopie === "fehlgeschlagen") process.exitCode = 1;
}
