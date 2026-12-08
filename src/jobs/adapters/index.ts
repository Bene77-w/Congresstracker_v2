// Die Quellen des Betriebs. Nur der Einstiegspunkt des Jobs, E2E und Tests setzen sie zusammen;
// der Kern kennt keinen Adapter.
import type { SourceRegistry } from "../sources.ts";
import { congressLegislatorsSource } from "./congress-legislators/index.ts";
import { fmpSource } from "./fmp/index.ts";
import type { FmpTransport } from "./fmp/transport.ts";

/** Quellen-Verzeichnis mit FMP und congress-legislators; ohne Einstellung gelten sie wie bisher. */
export function createSourceRegistry({
  fmp,
  legislators,
}: {
  /** Initialisiert den FMP-Zugang, erst wenn ein Teil FMP nutzt. */
  fmp: () => FmpTransport;
  /** Git-Remote von congress-legislators. */
  legislators: string;
}): SourceRegistry {
  return {
    quellen: [fmpSource(fmp), congressLegislatorsSource(legislators)],
    standard: { trades: "fmp", kurse: "fmp", sektor: "fmp", kongress: "congress-legislators" },
  };
}
