// Startet das gebaute Dashboard für die E2E-Tests: frische Datenwurzel, ein Tagesjob mit
// erfundenen Lieferungen, danach der Server.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDailyJob } from "../src/jobs/daily.ts";
import { createTestClock } from "../src/jobs/testing.ts";
import { testFmp } from "./testdaten.ts";

const dataRoot = mkdtempSync(join(tmpdir(), "ct-e2e-"));
await runDailyJob({ dataRoot, transport: testFmp(), clock: createTestClock("2026-12-04T06:00:00Z") });

process.env.CT_DATA_ROOT = dataRoot;
process.env.CT_USER_ID = "e2e";
process.env.CT_WEB_ROOT = "dist/web";
await import("../src/server/main.ts");
