import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FetchProtocol } from "../trades/fetch-trades.ts";

/** Ein Abruflauf: Verzeichnis `<fmpRaw>/<Jahr>/<laufId>/` mit Rohdaten und Protokollen je Endpunkt. */
export interface RunDir {
  laufId: string;
  dir: string;
}

export function runDir(fmpRaw: string, laufId: string): RunDir {
  return { laufId, dir: join(fmpRaw, laufId.slice(0, 4), laufId) };
}

export const rawFileOf = (run: RunDir, endpoint: string) => join(run.dir, `${endpoint}.jsonl.gz`);
const protocolFileOf = (run: RunDir, endpoint: string) => join(run.dir, `${endpoint}.protokoll.json`);

/** Schreibt das Protokoll eines Endpunkts einmal, am Ende seines Abrufs. */
export function writeProtocol(run: RunDir, protocol: FetchProtocol): void {
  mkdirSync(run.dir, { recursive: true });
  writeFileSync(protocolFileOf(run, protocol.endpunkt), `${JSON.stringify(protocol, null, 2)}\n`, {
    flag: "wx",
  });
}

/** Alle Protokolle in Laufreihenfolge (die Lauf-ID beginnt mit dem Zeitpunkt). */
export function readProtocols(fmpRaw: string): { run: RunDir; protocol: FetchProtocol }[] {
  if (!existsSync(fmpRaw)) return [];
  const result: { run: RunDir; protocol: FetchProtocol }[] = [];
  for (const year of readdirSync(fmpRaw).sort()) {
    for (const laufId of readdirSync(join(fmpRaw, year)).sort()) {
      const run = runDir(fmpRaw, laufId);
      for (const file of readdirSync(run.dir).sort()) {
        if (!file.endsWith(".protokoll.json")) continue;
        result.push({
          run,
          protocol: JSON.parse(readFileSync(join(run.dir, file), "utf8")) as FetchProtocol,
        });
      }
    }
  }
  return result;
}
