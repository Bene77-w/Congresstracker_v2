import type { Clock } from "../clock.ts";
import { appendRawRecord, type RawRecord } from "./raw-data.ts";
import { type FmpResponse, type FmpTransport, fmpUrl } from "./transport.ts";

/** Rund 250 Abrufe pro Minute. */
const MIN_INTERVAL_MS = 240;
/** Wartezeiten vor erneuten Versuchen bei 429, 5xx oder fehlender Antwort. */
const BACKOFF_MS = [5_000, 15_000, 45_000, 120_000];

const retryable = (status: number) => status === 0 || status === 429 || status >= 500;

export interface PageRequest {
  endpoint: string;
  params: Record<string, string>;
  rawFile: string;
  versuch: number;
  rolle: RawRecord["rolle"];
  seite: number;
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
    async fetchPage(request: PageRequest): Promise<FmpResponse> {
      for (let retry = 0; ; retry++) {
        const abrufzeit = clock.now().toISOString();
        const response = await throttled(request.endpoint, request.params);
        appendRawRecord(request.rawFile, {
          url: fmpUrl(request.endpoint, request.params),
          abrufzeit,
          status: response.status,
          body: response.body,
          versuch: request.versuch,
          rolle: request.rolle,
          seite: request.seite,
        });
        const backoff = BACKOFF_MS[retry];
        if (!retryable(response.status) || backoff === undefined) return response;
        await clock.sleep(backoff);
      }
    },
  };
}

export type FmpClient = ReturnType<typeof createFmpClient>;
