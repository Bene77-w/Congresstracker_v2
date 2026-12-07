import { describe, expect, test } from "vitest";
import { ptrId } from "../../../shared/trade-id.ts";
import { numberTrades, tradeId } from "./trade-id.ts";

// Erwartete Hashes unabhängig mit `printf '%s' '<kanonisches Array>' | sha256sum` berechnet.
const row = {
  link: "https://example.org/ptr/1.pdf",
  symbol: "ACME",
  senateID: "X000001",
  disclosureDate: "2025-02-03",
  transactionDate: "2025-01-15",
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
};

describe("Trade-ID", () => {
  test("ist SHA-256 über link, feste Feldliste und laufende Nummer, gekürzt auf 16 Hex-Zeichen", () => {
    expect(tradeId("house", row, 1)).toBe("579064f858dd6f83");
  });

  test("setzt fehlende Felder als null", () => {
    expect(tradeId("senate", { link: "https://example.org/ptr/1.pdf" }, 2)).toBe("974f70788deeabb9");
  });

  test("ein neues, unbekanntes FMP-Feld ändert die ID nicht", () => {
    expect(tradeId("house", { ...row, neuesFeld: "x" }, 1)).toBe("579064f858dd6f83");
  });
});

describe("PTR-ID", () => {
  test("ist ein Hash des link", () => {
    expect(ptrId("https://example.org/ptr/1.pdf")).toBe("78fa635a31ba7c14");
  });
});

describe("laufende Nummer", () => {
  test("zählt identische Zeilen derselben PTR-Meldung in Lieferreihenfolge ab 1", () => {
    const other = { ...row, symbol: "BETA" };
    const otherFiling = { ...row, link: "https://example.org/ptr/2.pdf" };
    const ids = numberTrades("house", [row, other, row, otherFiling, row]).map((t) => t.tradeId);
    expect(ids[0]).toBe("579064f858dd6f83");
    expect(new Set(ids).size).toBe(5);
    expect(numberTrades("house", [row, row]).map((t) => t.seq)).toEqual([1, 2]);
    expect(numberTrades("house", [otherFiling, row]).map((t) => t.seq)).toEqual([1, 1]);
  });
});
