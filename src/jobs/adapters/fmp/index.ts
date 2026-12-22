// Adapter FMP (Financial Modeling Prep): bedient Trades, Kurse und Sektor mit einem Zugang (Key).
// Rohdaten liegen je Abruflauf unter `rohdaten/fmp/` (ADR: Antworten der Quellen werden unverändert
// gespeichert).
import { dataLayout } from "../../../shared/paths.ts";
import type { SourceDefinition } from "../../sources.ts";
import { fmpSector } from "./classifications.ts";
import { createFmpClient } from "./client.ts";
import { fetchTrades, incompleteText } from "./fetch-trades.ts";
import { fmpPrices } from "./prices.ts";
import { replayTrades } from "./replay-trades.ts";
import { rawFileOf, readProtocols, runDir, writeProtocol } from "./runs.ts";
import { FMP_LABEL } from "./schemas.ts";
import { TRADE_ENDPOINTS } from "./trade-id.ts";
import type { FmpTransport } from "./transport.ts";

/** FMP im Quellen-Verzeichnis; `transport` initialisiert den Zugang erst beim Öffnen. */
export function fmpSource(transport: () => FmpTransport): SourceDefinition {
  return {
    name: "fmp",
    label: FMP_LABEL,
    parts: ["trades", "kurse", "sektor"],
    zugaenge: ["FMP-Key (CT_FMP_KEY_FILE)"],
    open({ dataRoot, clock }) {
      const client = createFmpClient(transport(), clock);
      const raw = dataLayout(dataRoot).raw("fmp");
      return {
        trades: {
          async fetch({ laufId, art, chamber, cutoff }) {
            const run = runDir(raw, laufId);
            const protocol = await fetchTrades({
              client,
              clock,
              chamber,
              cutoff,
              rawFile: rawFileOf(run, TRADE_ENDPOINTS[chamber]),
            });
            writeProtocol(run, { ...protocol, art });
            return {
              name: protocol.endpunkt,
              vollstaendig: protocol.vollstaendig,
              grund: protocol.grund,
              ohneAntwort: protocol.grund === "keine antwort",
              ende: protocol.ende,
              text: protocol.vollstaendig ? "" : incompleteText(laufId, protocol),
            };
          },
          fetches: () =>
            readProtocols(raw).map(({ protocol }) => ({
              chamber: protocol.kammer,
              vollstaendig: protocol.vollstaendig,
              zeitgrenze: protocol.zeitgrenze,
              ende: protocol.ende,
            })),
          replay: (log) => replayTrades(raw, log),
        },
        kurse: fmpPrices(client, raw),
        sektor: fmpSector(client, raw),
      };
    },
  };
}
