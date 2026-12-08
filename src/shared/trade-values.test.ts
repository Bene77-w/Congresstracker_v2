import { describe, expect, test } from "vitest";
import { amountKey, amountKeyLabel, amountLabel, amountOfKey } from "./trade-values.ts";

describe("Betrag", () => {
  test("Facettenwert und Anzeige: Spanne, offene obere Klasse, exakt, ohne Angabe", () => {
    const cases = [
      [{ von: 1001, bis: 15000 }, "1001-15000", "1.001 $ – 15.000 $"],
      [{ von: 50_000_001, bis: null }, "50000001-", "ab 50.000.001 $"],
      [{ von: 823.45, bis: 823.45 }, "exakt", "823,45 $"],
      [null, null, "ohne Angabe"],
    ] as const;
    for (const [amount, key, label] of cases) {
      expect(amountKey(amount)).toBe(key);
      expect(amountLabel(amount).replaceAll(" ", " ")).toBe(label);
    }
  });

  test("Spanne zu einem Facettenwert", () => {
    expect(amountOfKey("1001-15000")).toEqual({ von: 1001, bis: 15000 });
    expect(amountOfKey("50000001-")).toEqual({ von: 50_000_001, bis: null });
    expect(amountOfKey("exakt")).toBeNull();
    expect(amountOfKey("15000-1001")).toBeNull();
  });

  test("Anzeige der Facettenwerte", () => {
    expect(amountKeyLabel("1001-15000").replaceAll("\u00a0", " ")).toBe("1.001 $ – 15.000 $");
    expect(amountKeyLabel("exakt")).toBe("exakter Betrag");
    expect(amountKeyLabel("ohne Angabe")).toBe("ohne Angabe");
  });
});
