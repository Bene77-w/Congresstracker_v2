import { copyFileSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { Trade } from "../shared/api.ts";
import { FAKE_SOURCES, fakeNeutralTrade } from "../shared/testing.ts";
import { createReadCopySource, publishReadCopy, READ_COPY_SCHEMA_VERSION } from "./read-copy.ts";

const NO_PRICES = { series: new Map(), changes: [] };

const content = (builtAt: string) => ({
  builtAt,
  sources: FAKE_SOURCES,
  members: [],
  committees: [],
  memberships: [],
  trades: [],
  problems: [],
  prices: NO_PRICES,
  classifications: new Map(),
});

const trade = (tradeId: string, ptrId: string, disclosureDate: string): Trade =>
  fakeNeutralTrade(tradeId, {
    ptrId,
    link: `https://example.org/${ptrId}.pdf`,
    bioguide: null,
    disclosureDate,
  });

const V = READ_COPY_SCHEMA_VERSION;
const builtAt = (dir: string, version = V) => {
  const lookup = createReadCopySource(dir, version).current();
  return lookup.state === "ok" ? lookup.readCopy.builtAt : lookup.state;
};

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
      sources: FAKE_SOURCES,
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

  test("ordnet Trades desselben Meldetags nach Nach- und Vorname des Profils, ohne Profil nach dem gelieferten Namen", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const person = (bioguide: string, first: string, last: string) => ({
      bioguide,
      profile: { name: { first, last }, terms: [] },
    });
    const by = (tradeId: string, bioguide: string | null, name: string) =>
      fakeNeutralTrade(tradeId, { bioguide, politicianId: bioguide, name, disclosureDate: "2026-11-20" });
    publishReadCopy(dir, "lauf-1", {
      ...content("2026-12-04T06:05:00Z"),
      members: [
        person("Z000001", "Anna", "Zander"),
        person("A000001", "Zoe", "Adams"),
        person("D000001", "Ada", "De La Cruz"),
        person("D000002", "Zeno", "De"),
      ],
      trades: [
        by("1", "Z000001", "Anna Zander"),
        by("5", "D000001", "Ada De La Cruz"),
        by("6", "D000002", "Zeno De"),
        by("2", null, "Carl Ohneprofil"),
        by("3", "A000001", "Zoe Adams"),
        fakeNeutralTrade("4", { name: "Älter", disclosureDate: "2026-11-19" }),
      ],
    });
    const lookup = createReadCopySource(dir).current();
    if (lookup.state !== "ok") throw new Error(lookup.state);
    expect(
      lookup.readCopy
        .listPtrFilings()
        .flatMap((f) => f.trades)
        .map((t) => t.name),
    ).toEqual(["Zoe Adams", "Carl Ohneprofil", "Zeno De", "Ada De La Cruz", "Anna Zander", "Älter"]);
  });

  test("speichert den neutralen Trade mit Betrag, Kapitalertrag und Originaltexten unverändert", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const trades = [
      fakeNeutralTrade("a"),
      fakeNeutralTrade("b", {
        amount: { von: 50_000_001, bis: null },
        capitalGainsOver200: null,
        owner: "ehepartner",
        type: "sonstiges",
        original: { type: "receive", amount: "Over $50,000,000", assetType: null, owner: "Spouse" },
      }),
      fakeNeutralTrade("c", { amount: null, capitalGainsOver200: true, symbol: null, transactionDate: null }),
    ];
    publishReadCopy(dir, "lauf-1", { ...content("eins"), trades });
    const lookup = createReadCopySource(dir).current();
    if (lookup.state !== "ok") throw new Error(lookup.state);
    for (const expected of trades) expect(lookup.readCopy.trade(expected.tradeId)?.trade).toEqual(expected);
  });

  test("öffnet nach dem Umschalten des Verweises die neue Lesekopie", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const source = createReadCopySource(dir);
    publishReadCopy(dir, "lauf-1", content("eins"));
    expect(source.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "eins" } });

    publishReadCopy(dir, "lauf-2", {
      ...content("zwei"),
      trades: [trade("a", "p1", "2026-11-01")],
    });
    expect(source.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "zwei" } });
  });

  test("öffnet keine Lesekopie mit anderer Schemaversion", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const other = mkdtempSync(join(tmpdir(), "ct-rc-"));
    publishReadCopy(dir, "lauf-1", content("eigene"));
    publishReadCopy(other, "lauf-1", content("fremde"), 999);
    copyFileSync(join(other, "lesekopie-lauf-1.sqlite"), join(dir, "lesekopie-lauf-1.sqlite"));

    expect(createReadCopySource(dir).current()).toEqual({
      state: "incompatible",
      found: 999,
      expected: V,
    });
  });

  test("Läufe mit neuerem Schema lassen das laufende Dashboard bei seiner Lesekopie (#48)", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    const dashboard = createReadCopySource(dir);
    publishReadCopy(dir, "gestern", content("gestern"));
    expect(dashboard.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "gestern" } });

    // Tagesjob und Wochenjob mit neuem Image; scheitert der Lauf, bleibt das Dashboard beim alten.
    publishReadCopy(dir, "heute-taeglich", content("heute"), V + 1);
    publishReadCopy(dir, "heute-woechentlich", content("heute"), V + 1);
    expect(dashboard.current()).toMatchObject({ state: "ok", readCopy: { builtAt: "gestern" } });
    expect(builtAt(dir, V + 1)).toBe("heute");

    // Am nächsten Tag ein Image mit zwei weiteren Schemaänderungen.
    publishReadCopy(dir, "morgen", content("morgen"), V + 3);
    expect(builtAt(dir)).toBe("gestern");
    expect(builtAt(dir, V + 3)).toBe("morgen");
  });

  test("Umstieg vom gemeinsamen Verweis aktuell.json (Version 8) auf Version 9", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    publishReadCopy(dir, "alt", content("alt"), 8);
    publishReadCopy(dir, "neu", content("neu"), 9);

    expect(builtAt(dir, 8)).toBe("alt");
    expect(builtAt(dir, 9)).toBe("neu");
  });

  test("Rückkehr zu einem älteren Image lässt das neuere Dashboard bei seiner Lesekopie", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    publishReadCopy(dir, "neu", content("neu"), V + 1);
    publishReadCopy(dir, "rueckkehr", content("rückkehr"));

    expect(builtAt(dir, V + 1)).toBe("neu");
    expect(builtAt(dir)).toBe("rückkehr");
  });

  test("Aufräumen entfernt verwaiste Lesekopien und Verweise, die 14 Tage nicht umgeschaltet wurden", () => {
    const dir = mkdtempSync(join(tmpdir(), "ct-rc-"));
    publishReadCopy(dir, "andere", content("andere"), V + 1);
    const old = new Date(Date.now() - 15 * 24 * 60 * 60_000);
    for (const entry of readdirSync(dir)) utimesSync(join(dir, entry), old, old);
    writeFileSync(join(dir, "lesekopie-verwaist.sqlite"), "");

    publishReadCopy(dir, "lauf-1", content("eins"));
    publishReadCopy(dir, "lauf-2", content("zwei"));
    publishReadCopy(dir, "lauf-3", content("drei"));

    expect(builtAt(dir, V + 1)).toBe("missing");
    expect(
      readdirSync(dir)
        .filter((f) => f.startsWith("lesekopie-"))
        .sort(),
    ).toEqual(["lesekopie-lauf-2.sqlite", "lesekopie-lauf-3.sqlite"]);
    expect(builtAt(dir)).toBe("drei");
  });
});
