// Startet das gebaute Dashboard für die E2E-Tests. Ohne Lesekopie in der Datenwurzel (Standard:
// eine frische) läuft vorher ein Joblauf (Tages- und Wochenjob) mit erfundenen Lieferungen und Korrekturen; mit `CT_DATA_ROOT` startet
// ein Test das Dashboard mehrmals auf derselben Datenwurzel (Neustart). Die Uhr des Servers steht
// fest (`E2E_NOW`), damit die 168-Stunden-Grenze nicht vom Testtag abhängt. `E2E_MENGE` ergänzt den
// Bestand um so viele erfundene Trades (Blättern in der Trade-Tabelle).
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { runScheduledJobs } from "../src/jobs/jobs.ts";
import { createTestClock, withSources } from "../src/jobs/testing.ts";
import { createApp } from "../src/server/app.ts";
import { readConfig } from "../src/shared/config.ts";
import { dataLayout } from "../src/shared/paths.ts";
import { testCorrections, testFmp, testLegislators } from "./testdaten.ts";

const dataRoot = process.env.CT_DATA_ROOT ?? mkdtempSync(join(tmpdir(), "ct-e2e-"));
if (!existsSync(dataLayout(dataRoot).readCopy)) {
  const { profiles } = dataLayout(dataRoot);
  mkdirSync(profiles, { recursive: true });
  writeFileSync(join(profiles, "korrekturen.json"), JSON.stringify(testCorrections));
  await runScheduledJobs(
    withSources({
      dataRoot,
      transport: testFmp(Number(process.env.E2E_MENGE ?? 0)),
      clock: createTestClock("2026-12-04T06:00:00Z"),
      legislators: testLegislators(),
    }),
  );
}

const config = readConfig({
  ...process.env,
  CT_DATA_ROOT: dataRoot,
  CT_USER_ID: "e2e",
  CT_WEB_ROOT: "dist/web",
});
const now = new Date(process.env.E2E_NOW ?? "2026-12-04T08:00:00Z");
serve({ fetch: createApp({ ...config, now: () => now }).fetch, port: config.port, hostname: "127.0.0.1" });
