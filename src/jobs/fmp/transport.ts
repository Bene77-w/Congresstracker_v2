/** Antwort von FMP, unverändert: HTTP-Status und Body als Text. Status 0 heißt: keine Antwort. */
export interface FmpResponse {
  status: number;
  body: string;
}

/**
 * Test-Seam FMP-Transport: ein einzelner HTTP-Abruf ohne Wiederholung. Drosselung, Backoff und
 * Ablage in den Rohdaten übernimmt der Aufrufer, damit jede Antwort in den Rohdaten landet.
 */
export interface FmpTransport {
  get(endpoint: string, params: Readonly<Record<string, string>>): Promise<FmpResponse>;
}

export const FMP_BASE_URL = "https://financialmodelingprep.com/stable/";

/** URL ohne Key, so wie sie in den Rohdaten steht. */
export function fmpUrl(endpoint: string, params: Readonly<Record<string, string>>): string {
  const query = new URLSearchParams(params).toString();
  return `${FMP_BASE_URL}${endpoint}${query ? `?${query}` : ""}`;
}

export function createHttpTransport(apiKey: string): FmpTransport {
  return {
    async get(endpoint, params) {
      const url = new URL(fmpUrl(endpoint, params));
      url.searchParams.set("apikey", apiKey);
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
        return { status: response.status, body: await response.text() };
      } catch (error) {
        // Fehlermeldung ohne URL, damit der Key nicht in den Rohdaten landet.
        return { status: 0, body: error instanceof Error ? error.name : "Netzwerkfehler" };
      }
    },
  };
}
