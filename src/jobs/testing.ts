// Test-Adapter für die Test-Seams FMP-Transport und Uhr sowie ein erzeugtes Test-Repo von
// congress-legislators. Nur von Tests und E2E-Testdaten genutzt.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dump } from "js-yaml";
import { dataLayout } from "../shared/paths.ts";
import { createReadCopySource } from "../storage/read-copy.ts";
import type { FmpResponse, FmpTransport } from "./adapters/fmp/transport.ts";
import { createSourceRegistry } from "./adapters/index.ts";
import type { Clock } from "./clock.ts";
import type { JobContext } from "./jobs.ts";

/** Job-Kontext mit erfundenem FMP-Transport und dem Remote eines Test-Repos von congress-legislators. */
export type FmpTestContext = Omit<JobContext, "quellen"> & { transport: FmpTransport; legislators: string };

/** Job-Kontext mit den Quellen des Betriebs: FMP über `transport`, congress-legislators aus `legislators`. */
export function withSources({ transport, legislators, ...context }: FmpTestContext): JobContext {
  return { ...context, quellen: createSourceRegistry({ fmp: () => transport, legislators }) };
}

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

/** Zeilen vor 2025-01-01: Eine Lieferung, die damit endet, reicht bis zum Ende des Erstabrufs. */
export const OLD = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/house/alt.pdf" });
export const OLD_SENATE = fakeTrade({
  disclosureDate: "2024-12-20",
  link: "https://example.org/senate/alt/",
});

/** Die aktive Lesekopie unter `dataRoot`; wirft, wenn sie fehlt oder nicht lesbar ist. */
export function readCopyIn(dataRoot: string) {
  const lookup = createReadCopySource(dataLayout(dataRoot).readCopy).current();
  if (lookup.state !== "ok") throw new Error(`Lesekopie nicht lesbar: ${lookup.state}`);
  return lookup.readCopy;
}

/**
 * Erfundene Kurszeilen von `historical-price-eod/full` mit den echten Feldnamen: je Werktag von
 * `from` bis `to` eine Zeile, neueste zuerst wie bei FMP. `close` bestimmt den Schlusskurs je Tag.
 */
export function fakePriceRows(
  symbol: string,
  from: string,
  to: string,
  close: (day: string) => number = () => 100,
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const date = new Date(t);
    if (date.getUTCDay() === 0 || date.getUTCDay() === 6) continue;
    const day = date.toISOString().slice(0, 10);
    const c = close(day);
    rows.unshift({
      symbol,
      date: day,
      open: c,
      high: c,
      low: c,
      close: c,
      volume: 1000,
      change: 0,
      changePercent: 0,
      vwap: c,
    });
  }
  return rows;
}

/** Eine erfundene Antwortzeile von `profile` mit allen Feldnamen laut FMP-Doku. */
export function fakeProfileRow(symbol: string, overrides: Record<string, unknown> = {}) {
  return {
    symbol,
    price: 100,
    marketCap: 1_000_000,
    beta: 1,
    lastDividend: 0,
    range: "90-110",
    change: 0,
    changePercentage: 0,
    volume: 1000,
    averageVolume: 1000,
    companyName: `${symbol} Erfunden Inc`,
    currency: "USD",
    cik: "0000000001",
    isin: "US0000000001",
    cusip: "000000001",
    exchangeFullName: "Erfundene Börse",
    exchange: "XXXX",
    industry: "Erfundene Industrie",
    website: "https://example.org",
    description: "Erfundenes Unternehmen.",
    ceo: "Erika Muster",
    sector: "Erfundener Sektor",
    country: "US",
    fullTimeEmployees: "100",
    phone: "000",
    address: "Musterweg 1",
    city: "Musterstadt",
    state: "XX",
    zip: "00000",
    image: "https://example.org/logo.png",
    ipoDate: "2000-01-01",
    defaultImage: false,
    isEtf: false,
    isActivelyTrading: true,
    isAdr: false,
    isFund: false,
    ...overrides,
  };
}

/** Eine erfundene Antwortzeile von `sec-profile` mit allen Feldnamen laut FMP-Doku. */
export function fakeSecProfileRow(symbol: string, overrides: Record<string, unknown> = {}) {
  return {
    symbol,
    cik: "0000000001",
    registrantName: `${symbol} Erfunden Inc`,
    sicCode: "0000",
    sicDescription: "Erfundene SIC-Beschreibung",
    sicGroup: "Erfundene Gruppe",
    isin: "US0000000001",
    businessAddress: "Musterweg 1",
    mailingAddress: "Musterweg 1",
    phoneNumber: "000",
    postalCode: "00000",
    city: "Musterstadt",
    state: "XX",
    country: "US",
    description: "Erfundenes Unternehmen.",
    ceo: "Erika Muster",
    website: "https://example.org",
    exchange: "XXXX",
    stateLocation: "XX",
    stateOfIncorporation: "XX",
    fiscalYearEnd: "12-31",
    ipoDate: "2000-01-01",
    employees: "100",
    secFilingsUrl: "https://example.org/sec",
    taxIdentificationNumber: "00-0000000",
    fiftyTwoWeekRange: "90-110",
    isActive: true,
    assetType: "stock",
    openFigiComposite: "BBG000000000",
    priceCurrency: "USD",
    marketSector: "Erfundener Sektor",
    securityType: null,
    isEtf: false,
    isAdr: false,
    isFund: false,
    ...overrides,
  };
}

/** Ein erfundenes Mitglied im Format von congress-legislators. */
export function fakeLegislator(bioguide: string, overrides: Record<string, unknown> = {}) {
  return {
    id: { bioguide, govtrack: 400001 },
    name: { first: "Erika", last: "Muster", official_full: "Erika Muster" },
    bio: { birthday: "1970-01-01", gender: "F" },
    terms: [
      { type: "rep", start: "2023-01-03", end: "2025-01-03", state: "CA", district: 1, party: "Democrat" },
      { type: "rep", start: "2025-01-03", end: "2027-01-03", state: "CA", district: 1, party: "Democrat" },
    ],
    ...overrides,
  };
}

/**
 * Ein Quellstand: Inhalt je Datei als YAML-Wert oder als Text (unverändert geschrieben). Personen
 * fehlen ohne Angabe; Ausschüsse und Mitgliedschaften bleiben ohne Angabe wie im vorigen Stand.
 */
export interface FakeSourceState {
  datum: string;
  current?: unknown[] | string;
  historical?: unknown[] | string;
  committees?: unknown[] | string;
  membership?: Record<string, unknown[]> | string;
}

/** Ein erzeugtes Git-Repo wie congress-legislators: je Quellstand ein Commit auf `main`. */
export function createLegislatorsRepo(states: FakeSourceState[] = []) {
  const dir = mkdtempSync(join(tmpdir(), "ct-legislators-"));
  const git = (args: string[], env: Record<string, string> = {}) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.org", ...args], {
      env: { ...process.env, ...env },
      stdio: "ignore",
    });
  git(["init", "--quiet", "--initial-branch=main"]);
  const repo = {
    url: dir,
    commit({ datum, current = [], historical = [], committees, membership }: FakeSourceState) {
      const write = (file: string, content: unknown, empty: unknown) => {
        if (content === undefined && existsSync(join(dir, file))) return;
        const value = content ?? empty;
        writeFileSync(join(dir, file), typeof value === "string" ? value : dump(value));
      };
      write("legislators-current.yaml", current, []);
      write("legislators-historical.yaml", historical, []);
      write("committees-current.yaml", committees, []);
      write("committee-membership-current.yaml", membership, {});
      const at = `${datum}T12:00:00-05:00`;
      git(["add", "-A"]);
      git(["commit", "--quiet", "--allow-empty", "-m", `Stand ${datum}`], {
        GIT_AUTHOR_DATE: at,
        GIT_COMMITTER_DATE: at,
      });
      return repo;
    },
  };
  for (const state of states) repo.commit(state);
  return repo;
}
