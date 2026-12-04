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

/** Alle Abrufläufe in Laufreihenfolge (die Lauf-ID beginnt mit dem Zeitpunkt). */
export function listRuns(fmpRaw: string): RunDir[] {
  if (!existsSync(fmpRaw)) return [];
  return readdirSync(fmpRaw)
    .sort()
    .flatMap((year) =>
      readdirSync(join(fmpRaw, year))
        .sort()
        .map((laufId) => runDir(fmpRaw, laufId)),
    );
}

/** Alle Protokolle in Laufreihenfolge. */
export function readProtocols(fmpRaw: string): { run: RunDir; protocol: FetchProtocol }[] {
  return listRuns(fmpRaw).flatMap((run) =>
    readdirSync(run.dir)
      .filter((file) => file.endsWith(".protokoll.json"))
      .sort()
      .map((file) => ({
        run,
        protocol: JSON.parse(readFileSync(join(run.dir, file), "utf8")) as FetchProtocol,
      })),
  );
}
