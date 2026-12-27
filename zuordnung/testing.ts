// Erfundene Eingaben und Modelle für Tests und E2E-Tests.
import { readFileSync } from "node:fs";
import type { Ergebnis } from "./antwort.ts";
import type { Einheit } from "./auftrag.ts";
import type { Adapter, AdapterVerzeichnis } from "./modelle.ts";

export const vorlage = (art: "jurisdiction" | "recherche" | "industries") =>
  JSON.parse(readFileSync(new URL(`vorlagen/${art}.json`, import.meta.url), "utf8"));

/** Ordnet jedem Ausschuss mit Fähren im Namen `Marine Shipping` zu, allen anderen nichts. */
export function erfundeneAntwort(einheit: Einheit): Ergebnis {
  const passt = /ferries/i.test(einheit.name);
  return {
    code: einheit.code,
    zuordnungen: passt
      ? [
          {
            industry: "Marine Shipping",
            begruendung: "Der Unterausschuss entscheidet über die Lizenzen von Fähren.",
            zitat: "licensing of inland ferries",
            url: einheit.url,
          },
        ]
      : [],
    grund: passt ? null : "Leuchttürme betreibt keine börsennotierte Firma.",
    unsicher: null,
  };
}

export const erfundenerAdapter: Adapter = async (paket) => paket.einheiten.map(erfundeneAntwort);

export const erfundeneAdapter = (ersatz: Partial<AdapterVerzeichnis> = {}): AdapterVerzeichnis => ({
  claude: erfundenerAdapter,
  codex: erfundenerAdapter,
  opencode: erfundenerAdapter,
  jev: erfundenerAdapter,
  ...ersatz,
});
