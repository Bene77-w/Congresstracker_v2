// Startet das gebaute Dashboard für die E2E-Tests auf einer frischen, temporären Datenwurzel.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.CT_DATA_ROOT = mkdtempSync(join(tmpdir(), "ct-e2e-"));
process.env.CT_USER_ID = "e2e";
process.env.CT_WEB_ROOT = "dist/web";

await import("../src/server/main.ts");
