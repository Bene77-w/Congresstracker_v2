import { readFileSync } from "node:fs";
import { readConfig } from "../shared/config.ts";
import { systemClock } from "./clock.ts";
import { createHttpTransport } from "./fmp/transport.ts";
import { runScheduledJobs } from "./jobs.ts";

// Einstiegspunkt des Joblaufs im Container. Der FMP-Key liegt in einer Datei, die nur der
// Job-Container eingebunden bekommt (CT_FMP_KEY_FILE).
const config = readConfig(process.env);
const keyFile = process.env.CT_FMP_KEY_FILE;
if (!keyFile) throw new Error("CT_FMP_KEY_FILE fehlt: Pfad zur Datei mit dem FMP-Key");
const transport = createHttpTransport(readFileSync(keyFile, "utf8").trim());

const context = { dataRoot: config.dataRoot, legislators: config.legislators, transport, clock: systemClock };
for (const entry of await runScheduledJobs(context)) {
  console.log(JSON.stringify({ lauf: entry.lauf, abrufe: entry.abrufe, lesekopie: entry.lesekopie }));
  if (entry.lesekopie === "fehlgeschlagen") process.exitCode = 1;
}
