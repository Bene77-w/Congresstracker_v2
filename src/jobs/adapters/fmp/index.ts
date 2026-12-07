// Adapter FMP (Financial Modeling Prep): bedient Trades, Kurse und Sektor mit einem Zugang (Key).
// Rohdaten liegen je Abruflauf unter `rohdaten/fmp/` (ADR: Antworten der Quellen werden unverändert
// gespeichert).
import { TRADE_ENDPOINTS } from "../../../shared/fmp.ts";
import { dataLayout } from "../../../shared/paths.ts";
import { replayPrices } from "../../prices/prices.ts";
import { replayClassifications } from "../../securities/classifications.ts";
import type { SourceDefinition } from "../../sources.ts";
import { rebuildTrades } from "../../trades/rebuild-trades.ts";
import { createFmpClient } from "./client.ts";
import { fetchTrades, incompleteText } from "./fetch-trades.ts";
import { rawFileOf, readProtocols, runDir, writeProtocol } from "./runs.ts";
import type { FmpTransport } from "./transport.ts";

/** FMP im Quellen-Verzeichnis; `transport` initialisiert den Zugang erst beim Öffnen. */
export function fmpSource(transport: () => FmpTransport): SourceDefinition {
  return {
    name: "fmp",
    label: "FMP",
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
              zeitgrenze: cutoff,
              grund: protocol.grund,
              ende: protocol.ende,
              text: protocol.vollstaendig ? "" : incompleteText(laufId, protocol),
            };
          },
          fetches: () =>
            readProtocols(raw).map(({ protocol }) => ({
              chamber: protocol.kammer,
              vollstaendig: protocol.vollstaendig,
              zeitgrenze: protocol.zeitgrenze,
            })),
          rebuild: (members) => rebuildTrades(raw, members),
        },
        kurse: {
          replay() {
            const book = replayPrices(raw);
            return {
              symbols: book.symbols,
              fetch: (laufId, trades) => book.fetch(client, runDir(raw, laufId), trades),
              result: book.result,
            };
          },
        },
        sektor: {
          replay() {
            const book = replayClassifications(raw);
            return {
              fetch: (laufId, symbols) => book.fetch(client, runDir(raw, laufId), symbols),
              result: book.result,
            };
          },
        },
      };
    },
  };
}
