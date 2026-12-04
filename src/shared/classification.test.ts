import { describe, expect, test } from "vitest";
import { type Classification, type ClassificationChange, classificationOn } from "./classification.ts";

const value = (sector: string): Classification => ({
  sector,
  industry: null,
  sicCode: null,
  sicDescription: null,
  isEtf: false,
  isFund: false,
  isAdr: false,
  isActivelyTrading: true,
  cik: null,
  cusip: null,
  isin: null,
});
const history: ClassificationChange[] = [
  { seit: "2026-01-04T06:10:00.000Z", wert: value("Technology") },
  { seit: "2026-06-07T06:10:00.000Z", wert: value("Industrials") },
];

describe("Klassifikation an einem Tag", () => {
  test("gilt die letzte Änderung bis zum Tag, ab dem Tag des Abrufs", () => {
    expect(classificationOn(history, "2026-06-06")?.sector).toBe("Technology");
    expect(classificationOn(history, "2026-06-07")?.sector).toBe("Industrials");
    expect(classificationOn(history, "2026-12-01")?.sector).toBe("Industrials");
  });

  test("für Trades vor dem ersten Abruf gilt der erste Stand", () => {
    expect(classificationOn(history, "2025-02-03")?.sector).toBe("Technology");
  });

  test("ohne Verlauf oder ohne gültiges Handelsdatum gibt es keine", () => {
    expect(classificationOn([], "2026-06-07")).toBeNull();
    expect(classificationOn(history, "bald")).toBeNull();
    expect(classificationOn(history, null)).toBeNull();
  });
});
