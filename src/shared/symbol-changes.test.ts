import { describe, expect, test } from "vitest";
import { symbolChanges } from "./symbol-changes.ts";

describe("Tickerwechsel mit Datum", () => {
  const changes = symbolChanges([
    { alt: "ABC", neu: "XYZ", datum: "2025-07-01" },
    // Kette: XYZ heißt später NEW.
    { alt: "XYZ", neu: "NEW", datum: "2026-03-01" },
    // Neu vergeben: Das neue ABC wechselt später selbst.
    { alt: "ABC", neu: "ABD", datum: "2026-05-01" },
  ]);

  test("leitet ein altes Symbol nur vor dem Wechsel um, am und nach dem Wechsel nicht", () => {
    expect(changes.resolve("ABC", "2025-06-30")).toBe("NEW");
    expect(changes.resolve("ABC", "2025-07-01")).toBe("ABD");
    expect(changes.resolve("ABC", "2026-04-30")).toBe("ABD");
    expect(changes.resolve("ABC", "2026-05-01")).toBe("ABC");
  });

  test("folgt Ketten nur mit Wechseln nach dem vorigen", () => {
    expect(changes.resolve("XYZ", "2025-01-01")).toBe("NEW");
    expect(changes.resolve("XYZ", "2026-03-01")).toBe("XYZ");
    // XYZ gehörte vor ABC → XYZ einem anderen Wertpapier, das zu OTH wurde.
    const reused = symbolChanges([
      { alt: "XYZ", neu: "OTH", datum: "2025-03-01" },
      { alt: "ABC", neu: "XYZ", datum: "2025-07-01" },
    ]);
    expect(reused.resolve("ABC", "2025-01-01")).toBe("XYZ");
    expect(reused.resolve("XYZ", "2025-01-01")).toBe("OTH");
  });

  test("ohne gültigen Tag gilt das Symbol vor allen Wechseln", () => {
    expect(changes.resolve("ABC")).toBe("NEW");
    expect(changes.resolve("ABC", null)).toBe("NEW");
    expect(changes.resolve("ABC", "2026-02-30")).toBe("NEW");
    expect(changes.resolve("^GSPC")).toBe("^GSPC");
  });

  test("ein Tausch zweier Symbole am selben Tag endet ohne Zyklus", () => {
    const swap = symbolChanges([
      { alt: "AAA", neu: "BBB", datum: "2025-05-01" },
      { alt: "BBB", neu: "AAA", datum: "2025-05-01" },
    ]);
    expect(swap.resolve("AAA", "2025-04-01")).toBe("BBB");
    expect(swap.resolve("BBB", "2025-04-01")).toBe("AAA");
  });

  test("Abschnitte sind die Umkehrung der Auflösung", () => {
    expect(changes.spans("NEW")).toEqual([
      { symbol: "NEW", von: null, bis: null },
      { symbol: "XYZ", von: null, bis: "2026-03-01" },
      { symbol: "ABC", von: null, bis: "2025-07-01" },
    ]);
    // Das neu vergebene ABC beginnt mit dem Wechsel des alten.
    expect(changes.spans("ABD")).toEqual([
      { symbol: "ABD", von: null, bis: null },
      { symbol: "ABC", von: "2025-07-01", bis: "2026-05-01" },
    ]);
    expect(changes.spans("ABC")).toEqual([{ symbol: "ABC", von: "2026-05-01", bis: null }]);
    // XYZ hat nach dem Wechsel ABC → XYZ selbst gewechselt: Es führt nichts mehr zu XYZ.
    expect(changes.spans("XYZ")).toEqual([{ symbol: "XYZ", von: "2026-03-01", bis: null }]);
  });
});
