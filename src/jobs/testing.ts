// Test-Adapter für die Test-Seams FMP-Transport und Uhr. Nur von Tests und E2E-Testdaten genutzt.
import type { Clock } from "./clock.ts";
import type { FmpResponse, FmpTransport } from "./fmp/transport.ts";

/** Eine erfundene Seite: Zeilen (JSON-Array) oder eine rohe Antwort, etwa ein Fehler. */
export type FakePage = Record<string, unknown>[] | FmpResponse;

/**
 * Erfundene Lieferungen je Endpunkt. Seiten jenseits der Liste sind leer (Ende der Daten).
 * Statt einer festen Liste kann eine Funktion je Abruf antworten, etwa um Verschiebungen zu zeigen.
 */
export type FakeDeliveries = Record<
  string,
  FakePage[] | ((params: Readonly<Record<string, string>>, call: number) => FakePage)
>;

export function createFakeFmp(deliveries: FakeDeliveries): FmpTransport & { calls: string[] } {
  const calls: string[] = [];
  const counts = new Map<string, number>();
  return {
    calls,
    async get(endpoint, params) {
      calls.push(`${endpoint}?${new URLSearchParams(params)}`);
      const call = counts.get(endpoint) ?? 0;
      counts.set(endpoint, call + 1);
      const source = deliveries[endpoint];
      const page =
        typeof source === "function" ? source(params, call) : (source?.[Number(params.page ?? 0)] ?? []);
      return Array.isArray(page) ? { status: 200, body: JSON.stringify(page) } : page;
    },
  };
}

/** Uhr mit vorgegebenem Start; `sleep` lässt die Zeit sofort voranschreiten. */
export function createTestClock(start: string): Clock & { set(iso: string): void } {
  let now = new Date(start).getTime();
  return {
    now: () => new Date(now),
    sleep: async (ms) => {
      now += ms;
    },
    set: (iso) => {
      now = new Date(iso).getTime();
    },
  };
}

let counter = 0;

/** Eine erfundene Trade-Zeile mit den echten Feldnamen von FMP. */
export function fakeTrade(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  counter++;
  return {
    symbol: "ACME",
    disclosureDate: "2026-11-20",
    transactionDate: "2026-11-02",
    firstName: "Erika",
    lastName: "Muster",
    office: "Erika Muster",
    district: "XX01",
    owner: "",
    assetDescription: "Acme Corp",
    assetType: "Stock",
    type: "Purchase",
    amount: "$1,001 - $15,000",
    capitalGainsOver200USD: "False",
    comment: "",
    link: `https://example.org/ptr/${counter}.pdf`,
    senateID: "X000001",
    ...overrides,
  };
}
