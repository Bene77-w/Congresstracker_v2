import type { Clock } from "../../clock.ts";
import { appendRawRecord, type RawRecord } from "./raw-data.ts";
import { type FmpResponse, type FmpTransport, fmpUrl } from "./transport.ts";

/** Rund 250 Abrufe pro Minute. */
const MIN_INTERVAL_MS = 240;
/** Wartezeiten vor erneuten Versuchen bei 429, 5xx oder fehlender Antwort. */
const BACKOFF_MS = [5_000, 15_000, 45_000, 120_000];

const retryable = (status: number) => status === 0 || status === 429 || status >= 500;

export interface PageRequest extends Pick<RawRecord, "versuch" | "rolle" | "seite"> {
  endpoint: string;
  params: Record<string, string>;
  rawFile: string;
}

/**
 * Ruft FMP gedrosselt ab, wiederholt bei 429 und Serverfehlern mit Backoff und legt jede Antwort,
 * auch fehlgeschlagene, unverändert in den Rohdaten ab.
 */
export function createFmpClient(transport: FmpTransport, clock: Clock) {
  let lastRequestAt = Number.NEGATIVE_INFINITY;

  async function throttled(endpoint: string, params: Record<string, string>): Promise<FmpResponse> {
    const wait = lastRequestAt + MIN_INTERVAL_MS - clock.now().getTime();
    if (wait > 0) await clock.sleep(wait);
    lastRequestAt = clock.now().getTime();
    return transport.get(endpoint, params);
  }

  return {
    /** Liefert die zuletzt abgelegte Zeile der Rohdaten, also die angenommene Antwort. */
    async fetchPage({ endpoint, params, rawFile, ...trade }: PageRequest): Promise<RawRecord> {
      for (let retry = 0; ; retry++) {
        const abrufzeit = clock.now().toISOString();
        const response = await throttled(endpoint, params);
        const record: RawRecord = {
          url: fmpUrl(endpoint, params),
          abrufzeit,
          status: response.status,
          body: response.body,
          ...trade,
        };
        appendRawRecord(rawFile, record);
        const backoff = BACKOFF_MS[retry];
        if (!retryable(response.status) || backoff === undefined) return record;
        await clock.sleep(backoff);
      }
    },
  };
}

export type FmpClient = ReturnType<typeof createFmpClient>;
