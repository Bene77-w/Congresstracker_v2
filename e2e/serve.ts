// Startet das gebaute Dashboard für die E2E-Tests. Ohne Lesekopie in der Datenwurzel (Standard:
// eine frische) läuft vorher ein Tagesjob mit erfundenen Lieferungen; mit `CT_DATA_ROOT` startet
// ein Test das Dashboard mehrmals auf derselben Datenwurzel (Neustart).
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDailyJob } from "../src/jobs/daily.ts";
import { createTestClock } from "../src/jobs/testing.ts";
import { dataLayout } from "../src/shared/paths.ts";
import { testFmp } from "./testdaten.ts";

const dataRoot = process.env.CT_DATA_ROOT ?? mkdtempSync(join(tmpdir(), "ct-e2e-"));
if (!existsSync(dataLayout(dataRoot).readCopy)) {
  await runDailyJob({ dataRoot, transport: testFmp(), clock: createTestClock("2026-12-04T06:00:00Z") });
}

process.env.CT_DATA_ROOT = dataRoot;
process.env.CT_USER_ID = "e2e";
process.env.CT_WEB_ROOT = "dist/web";
await import("../src/server/main.ts");
