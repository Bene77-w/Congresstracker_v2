// Erfundene FMP-Lieferungen für die E2E-Tests: echte Feldnamen, ausgedachte Personen und Werte.
import { createFakeFmp, fakeTrade } from "../src/jobs/testing.ts";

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
      assetType: "Government Bond",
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

export function testFmp() {
  return createFakeFmp({
    "house-latest": [[...TESTDATEN.musterDezember, ...TESTDATEN.probeNovember, fehlerhaft], [vorher.house]],
    "senate-latest": [[mitNeuemFeld, vorher.senate]],
  });
}
