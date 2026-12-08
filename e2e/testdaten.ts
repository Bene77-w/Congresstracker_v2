// Erfundene FMP-Lieferungen und Profile für die E2E-Tests: echte Feldnamen, ausgedachte Personen
// und Werte.
import {
  createFakeFmp,
  createLegislatorsRepo,
  fakeLegislator,
  fakePriceRows,
  fakeProfileRow,
  fakeSecProfileRow,
  fakeTrade,
} from "../src/jobs/testing.ts";

const house = (link: string, overrides: Record<string, unknown>) =>
  fakeTrade({ link: `https://example.org/house/ptr/${link}.pdf`, ...overrides });
const senate = (link: string, overrides: Record<string, unknown>) =>
  fakeTrade({
    link: `https://example.org/senate/ptr/${link}/`,
    district: "",
    owner: "Self",
    ...overrides,
  });

const muster = {
  firstName: "Erika",
  lastName: "Muster",
  office: "Erika Muster",
  district: "XX01",
  senateID: "X000001",
};
const beispiel = { firstName: "Max", lastName: "Beispiel", office: "Max Beispiel", senateID: "Y000002" };
const probe = {
  firstName: "Lena",
  lastName: "Probe",
  office: "Lena Probe",
  district: "YY07",
  senateID: "Z000003",
};

export const TESTDATEN = {
  /** PTR-Meldung mit zwei identischen Lots und einem Verkauf. */
  musterDezember: [
    house("9001", { ...muster, disclosureDate: "2026-12-01", symbol: "ACME", assetDescription: "Acme Corp" }),
    house("9001", { ...muster, disclosureDate: "2026-12-01", symbol: "ACME", assetDescription: "Acme Corp" }),
    house("9001", {
      ...muster,
      disclosureDate: "2026-12-01",
      symbol: "GLBX",
      assetDescription: "Globex Inc",
      type: "Sale (Full)",
      amount: "$15,001 - $50,000",
    }),
  ],
  probeNovember: [
    house("9002", {
      ...probe,
      disclosureDate: "2026-11-24",
      symbol: "",
      assetDescription: "US Treasury Note 4.25% 2030",
      assetType: "Government Securities",
      comment: "Erfundener Kommentar",
    }),
  ],
  beispielNovember: [
    senate("0b1c-erfunden", {
      ...beispiel,
      disclosureDate: "2026-11-20",
      symbol: "INIT",
      assetDescription: "Initech Holdings",
      type: "Purchase",
      amount: "$50,001 - $100,000",
    }),
  ],
};

/** Ältere Zeilen beenden den Erstabruf (Zeitgrenze 2025-01-01). */
const alt = { firstName: "Ole", lastName: "Altbestand", office: "Ole Altbestand", senateID: "W000004" };
const vorher = {
  house: house("8000", { ...alt, district: "ZZ02", disclosureDate: "2024-12-18", symbol: "OLDH" }),
  senate: senate("0a00-alt", { ...alt, disclosureDate: "2024-12-18", symbol: "OLDS" }),
};

/** Für „Meldungen“: eine Zeile ohne gültiges Meldedatum und ein Feld außerhalb der festen Feldliste. */
const fehlerhaft = house("9003", { ...probe, disclosureDate: "bald" });
const mitNeuemFeld = { ...TESTDATEN.beispielNovember[0], erfundenesFeld: "neu" };

/**
 * Erfundene Kurse bis zum Vortag des Joblaufs: Nach dem Handelstag 2026-11-02 steigt ACME von 100 auf
 * 110 und `^GSPC` von 100 auf 105, INIT fällt auf 90. Für GLBX liefert FMP nichts.
 */
const KURS_NACH_HANDELSTAG: Record<string, number> = { ACME: 110, "^GSPC": 105, INIT: 90 };

/** Erfundene Klassifikation: ACME und INIT mit Profil, für GLBX liefert FMP nichts. */
const PROFILE: Record<string, Record<string, unknown>> = {
  ACME: { sector: "Industrials", industry: "Erfundene Maschinen", isin: "US0000000ACM" },
  INIT: { sector: "Technology", industry: "Erfundene Software", isAdr: true },
};
const SIC: Record<string, Record<string, unknown>> = {
  ACME: { sicCode: "3559", sicDescription: "Erfundene Spezialmaschinen" },
  INIT: { sicCode: "7372", sicDescription: "Erfundene Fertigsoftware" },
};

/**
 * Bestand mit Menge für das Blättern: `menge` erfundene Trades von Erika Muster ohne Symbol (also
 * ohne Kursabruf), je 10 in einer PTR-Meldung vom 2026-11-30.
 */
const mengeTrades = (menge: number) =>
  Array.from({ length: menge }, (_, i) =>
    house(`7${String(Math.floor(i / 10)).padStart(3, "0")}`, {
      ...muster,
      disclosureDate: "2026-11-30",
      symbol: "",
      assetDescription: `Erfundener Fonds ${i}`,
    }),
  );

/** Erfundene FMP-Lieferungen; `menge` ergänzt so viele weitere Trades (Standard: keine). */
export function testFmp(menge = 0) {
  return createFakeFmp({
    "house-latest": [
      [...TESTDATEN.musterDezember, ...mengeTrades(menge), ...TESTDATEN.probeNovember, fehlerhaft],
      [vorher.house],
    ],
    "senate-latest": [[mitNeuemFeld, vorher.senate]],
    "historical-price-eod/full": ({ symbol = "", from = "" }) => {
      const after = KURS_NACH_HANDELSTAG[symbol];
      if (after === undefined) return [];
      return fakePriceRows(symbol, from, "2026-12-03", (day) => (day > "2026-11-02" ? after : 100));
    },
    profile: ({ symbol = "" }) => {
      const fields = PROFILE[symbol];
      return fields ? [fakeProfileRow(symbol, fields)] : [];
    },
    "sec-profile": ({ symbol = "" }) => {
      const fields = SIC[symbol];
      return fields ? [fakeSecProfileRow(symbol, fields)] : [];
    },
  });
}

const people = {
  current: [
    fakeLegislator("X000001"),
    fakeLegislator("Y000002", {
      name: { first: "Max", last: "Beispiel", official_full: "Max Beispiel" },
      terms: [
        { type: "sen", start: "2025-01-03", end: "2031-01-03", state: "NY", class: 2, party: "Republican" },
      ],
      leadership_roles: [{ title: "Erfundene Führungsrolle", chamber: "senate", start: "2025-01-03" }],
    }),
  ],
  historical: [
    fakeLegislator("H000005", {
      name: { first: "Hanna", last: "Frueher", official_full: "Hanna Frueher" },
      terms: [
        {
          type: "rep",
          start: "2025-01-03",
          end: "2025-06-30",
          state: "TX",
          district: 4,
          party: "Republican",
        },
      ],
    }),
  ],
};
const seat = (bioguide: string, party: string, rank: number, title?: string) => ({
  name: "Erfunden",
  party,
  rank,
  ...(title && { title }),
  bioguide,
});

/**
 * congress-legislators für die E2E-Tests: Profile zu Erika Muster (House) und Max Beispiel (Senate)
 * sowie ein ausgeschiedenes Mitglied ohne Trades; Lena Probe hat kein Profil („nicht zugeordnet“).
 * Ausschüsse und Namen sind echt (CC0), die Besetzung ist erfunden: Erika Muster wechselt im
 * November 2026 in den Vorsitz von Agriculture, Hanna Frueher tritt im Juli 2025 aus.
 */
export function testLegislators(): string {
  return createLegislatorsRepo([
    {
      datum: "2025-01-25",
      ...people,
      committees: [
        {
          type: "house",
          name: "House Committee on Agriculture",
          thomas_id: "HSAG",
          subcommittees: [{ name: "Forestry and Horticulture", thomas_id: "15" }],
        },
        {
          type: "senate",
          name: "Senate Committee on Banking, Housing, and Urban Affairs",
          thomas_id: "SSBK",
        },
        { type: "joint", name: "Joint Economic Committee", thomas_id: "JSEC" },
      ],
      membership: {
        HSAG: [seat("X000001", "majority", 2), seat("H000005", "minority", 1, "Ranking Member")],
        HSAG15: [],
        SSBK: [seat("Y000002", "majority", 1, "Chairman")],
        JSEC: [{ ...seat("Y000002", "majority", 1, "Vice Chairman"), chamber: "senate" }],
      },
    },
    {
      datum: "2025-07-10",
      ...people,
      membership: {
        HSAG: [seat("X000001", "majority", 2)],
        HSAG15: [seat("X000001", "majority", 1, "Chairwoman")],
        SSBK: [seat("Y000002", "majority", 1, "Chairman")],
        JSEC: [{ ...seat("Y000002", "majority", 1, "Vice Chairman"), chamber: "senate" }],
      },
    },
    {
      datum: "2026-11-15",
      ...people,
      membership: {
        HSAG: [seat("X000001", "majority", 1, "Chairwoman")],
        HSAG15: [seat("X000001", "majority", 1, "Chairwoman")],
        SSBK: [seat("Y000002", "majority", 1, "Chairman")],
        JSEC: [{ ...seat("Y000002", "majority", 1, "Vice Chairman"), chamber: "senate" }],
      },
    },
  ]).url;
}

/** Korrektur von Hand: Erika Muster führte Forestry and Horticulture schon vor dem Eintrag der Quelle. */
export const testCorrections = [
  {
    id: "muster-vorsitz",
    bioguide: "X000001",
    ausschuss: "119:HSAG15",
    von: "2025-06-01",
    bis: "2025-07-10",
    wert: { side: "majority", rank: 1, title: "Chairwoman" },
    angelegt: "2025-06-05",
    beleg: "https://example.org/forestry-vorsitz",
    notiz: "Vorsitz laut Ausschuss-Website",
  },
];
