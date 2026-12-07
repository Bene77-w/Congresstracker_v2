import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { Trade } from "../shared/api.ts";
import { createReadCopySource, publishReadCopy, READ_COPY_SCHEMA_VERSION } from "./read-copy.ts";
import { openDatabase } from "./sqlite.ts";

const NO_PRICES = { series: new Map(), changes: [] };

const trade = (tradeId: string, ptrId: string, disclosureDate: string): Trade =>
  ({
    tradeId,
    ptrId,
    chamber: "house",
    link: `https://example.org/${ptrId}.pdf`,
    bioguide: null,
    disclosureDate,
  }) as Trade;

describe("Lesekopie", () => {
  test("ohne veröffentlichte Lesekopie meldet die Quelle ‚fehlt‘", () => {
    expect(createReadCopySource(mkdtempSync(join(tmpdir(), "ct-rc-"))).current()).toEqual({
      state: "missing",
    });
  });

  test("gruppiert Trades zu PTR-Meldungen, neueste Meldetage zuerst", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    publishReadCopy(dir, "lauf-1", {
      builtAt: "2026-12-04T06:05:00Z",
      trades: [
        trade("a", "p1", "2026-11-01"),
        trade("b", "p2", "2026-11-20"),
        trade("c", "p1", "2026-11-01"),
      ],
      members: [],
      committees: [],
      memberships: [],
      problems: [],
      prices: NO_PRICES,
      classifications: new Map(),
    });
    const lookup = createReadCopySource(dir).current();
    if (lookup.state !== "ok") throw new Error(lookup.state);
    expect(lookup.readCopy.listPtrFilings().map((f) => [f.ptrId, f.trades.length])).toEqual([
      ["p2", 1],
      ["p1", 2],
    ]);
  });

  test("öffnet nach dem Umschalten des Verweises die neue Lesekopie", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const source = createReadCopySource(dir);
    publishReadCopy(dir, "lauf-1", {
      builtAt: "eins",
      members: [],
      committees: [],
      memberships: [],
      trades: [],
      problems: [],
      prices: NO_PRICES,
      classifications: new Map(),
    });
    expect(source.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "eins" } });

    publishReadCopy(dir, "lauf-2", {
      builtAt: "zwei",
      trades: [trade("a", "p1", "2026-11-01")],
      members: [],
      committees: [],
      memberships: [],
      problems: [],
      prices: NO_PRICES,
      classifications: new Map(),
    });
    expect(source.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "zwei" } });
  });

  test("öffnet keine Lesekopie mit anderer Schemaversion", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const db = openDatabase(join(dir, "lesekopie-alt.sqlite"));
    db.exec(
      "CREATE TABLE meta (schluessel TEXT PRIMARY KEY, wert TEXT); INSERT INTO meta VALUES ('schema_version', '999')",
    );
    db.close();
    writeFileSync(join(dir, "aktuell.json"), JSON.stringify({ datei: "lesekopie-alt.sqlite" }));

    expect(createReadCopySource(dir).current()).toEqual({
      state: "incompatible",
      found: 999,
      expected: READ_COPY_SCHEMA_VERSION,
    });
  });

  test("Kurse eines neu vergebenen Symbols: Neulistung ab dem Wechsel, Umbenennung mit ganzer Reihe", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const day = (date: string) => ({ date, close: 1 });
    publishReadCopy(dir, "lauf-1", {
      builtAt: "2026-12-04T06:05:00Z",
      trades: [],
      members: [],
      committees: [],
      memberships: [],
      problems: [],
      prices: {
        series: new Map([
          // NEU: vor dem 2025-03-01 Kurse des vorigen Inhabers, danach die der Neulistung.
          ["NEU", [day("2025-02-27"), day("2025-03-03")]],
          // XYZ: FMP führt die ganze Reihe des umbenannten ABC unter XYZ.
          ["XYZ", [day("2025-01-15"), day("2025-08-01")]],
        ]),
        changes: [
          { alt: "NEU", neu: "ALT", datum: "2025-03-01" },
          { alt: "XYZ", neu: "OTH", datum: "2025-03-01" },
          { alt: "ABC", neu: "XYZ", datum: "2025-07-01" },
        ],
      },
      classifications: new Map(),
    });
    const lookup = createReadCopySource(dir).current();
    if (lookup.state !== "ok") throw new Error(lookup.state);
    const { readCopy } = lookup;
    expect(readCopy.prices("NEU").map((p) => p.date)).toEqual(["2025-03-03"]);
    expect(readCopy.resolveSymbol("ABC", "2025-01-15")).toBe("XYZ");
    expect(readCopy.prices("XYZ").map((p) => p.date)).toEqual(["2025-01-15", "2025-08-01"]);
  });
});
