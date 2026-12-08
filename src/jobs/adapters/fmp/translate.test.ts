import { describe, expect, test } from "vitest";
import type { ValidTradeRow } from "./trade-id.ts";
import { assetTypeFromFmp, translateTrade } from "./translate.ts";

// Alle in den FMP-Rohdaten beobachteten Werte (Stand 2026-12-07, Spec #49, Weitere Hinweise).
describe("Übersetzung der FMP-Werte", () => {
  const translate = (fields: Partial<ValidTradeRow>) =>
    translateTrade(
      "house",
      { link: "https://example.org/1.pdf", disclosureDate: "2026-01-02", ...fields },
      "id",
    );

  test.each([
    ["Purchase", "kauf"],
    ["Sale", "verkauf"],
    ["Sale (Full)", "verkauf"],
    ["Sale (Partial)", "teilverkauf"],
    ["Exchange", "tausch"],
    ["receive", "sonstiges"],
    ["", "sonstiges"],
    [null, "sonstiges"],
  ])("Typ %j → %s", (type, expected) => {
    const trade = translate({ type });
    expect(trade.type).toBe(expected);
    expect(trade.original.type).toBe(type || null);
  });

  test.each([
    ["Self", "selbst"],
    ["Spouse", "ehepartner"],
    ["Joint", "gemeinsam"],
    ["Dependent", "kind"],
    ["", null],
    [null, null],
  ])("Besitzer %j → %s", (owner, expected) => {
    expect(translate({ owner }).owner).toBe(expected);
  });

  test.each([
    ["Stock", "aktie"],
    ["Non-Public Stock", "aktie"],
    ["ETF", "fonds"],
    ["Mutual Fund", "fonds"],
    ["Other Investment Fund", "fonds"],
    ["REIT", "fonds"],
    ["Stock Option", "option"],
    ["Government Securities", "anleihe"],
    ["Municipal Security", "anleihe"],
    ["Corporate Bond", "anleihe"],
    ["Cryptocurrency", "krypto"],
    ["Other", "sonstiges"],
    ["Other Securities", "sonstiges"],
    ["", "sonstiges"],
    [null, "sonstiges"],
    // Unbekannte Bezeichnungen, die nach Anleihe oder Option klingen, bleiben ohne Rendite.
    ["Government Bond", "anleihe"],
    ["US Treasury Bill", "anleihe"],
    ["Call Options", "option"],
    ["Real Estate", "sonstiges"],
  ])("Wertpapierart %j → %s", (assetType, expected) => {
    expect(assetTypeFromFmp(assetType)).toBe(expected);
  });

  test.each([
    ["$1,001 - $15,000", { von: 1001, bis: 15000 }],
    ["$5,000,001 - $25,000,000", { von: 5_000_001, bis: 25_000_000 }],
    ["$10,000,001 - $25,000,000", { von: 10_000_001, bis: 25_000_000 }],
    ["Over $50,000,000", { von: 50_000_001, bis: null }],
    ["$823.45", { von: 823.45, bis: 823.45 }],
    ["Spouse/DC Over $1,000,000", { von: 1_000_001, bis: null }],
    ["$15,000 - $1,001", null],
    ["unbekannt", null],
    ["", null],
    [null, null],
  ])("Betrag %j → %j", (amount, expected) => {
    const trade = translate({ amount });
    expect(trade.amount).toEqual(expected);
    expect(trade.original.amount).toBe(amount || null);
  });

  test("Name aus Vor- und Nachname, sonst office; leere Felder werden null", () => {
    expect(translate({ firstName: "Erika", lastName: "Muster", office: "Rep. Muster" }).name).toBe(
      "Erika Muster",
    );
    expect(translate({ firstName: "", lastName: null, office: "Rep. Muster" }).name).toBe("Rep. Muster");
    expect(translate({ firstName: "", office: "" }).name).toBeNull();
    expect(translate({ senateID: "", district: "", symbol: "", comment: "" })).toMatchObject({
      politicianId: null,
      district: null,
      symbol: null,
      comment: null,
    });
  });

  test("Wahlkreis nur im House; im Senat steht in `district` der Bundesstaat", () => {
    expect(translate({ district: "OH04" }).district).toBe("OH04");
    const senate = translateTrade(
      "senate",
      { link: "https://example.org/1/", disclosureDate: "2026-01-02", district: "NY" },
      "id",
    );
    expect(senate.district).toBeNull();
  });

  test("Kapitalertrag über 200 $ aus True/False", () => {
    expect(translate({ capitalGainsOver200USD: "True" }).capitalGainsOver200).toBe(true);
    expect(translate({ capitalGainsOver200USD: "False" }).capitalGainsOver200).toBe(false);
    expect(translate({ capitalGainsOver200USD: "" }).capitalGainsOver200).toBeNull();
  });
});
