import { describe, expect, test } from "vitest";
import {
  applyCorrections,
  type Correction,
  congressOn,
  type Memberships,
  membershipPeriods,
  membershipsOn,
  roleOf,
} from "./committees.ts";

const change = (datum: string, wert: Memberships[string][number]["wert"]) => ({
  quellstand: "c",
  datum,
  wert,
});

const memberships: Memberships = {
  "118:HSAG": [change("2023-01-10", { side: "majority", rank: 4 })],
  "119:HSAG": [
    change("2025-01-03", { side: "majority", rank: 4 }),
    change("2025-06-01", null),
    change("2025-09-15", { side: "majority", rank: 2 }),
    change("2026-03-25", { side: "majority", rank: 2 }), // zweiter Quellstand am selben Tag gewinnt
    change("2026-03-25", { side: "majority", rank: 1, title: "Chairman" }),
  ],
  "119:HSAG15": [change("2025-02-01", { side: "minority", rank: 1, title: "Ranking Member" })],
};

describe("Mitgliedschaften zu einem Datum", () => {
  test("je Ausschuss die letzte Änderung bis zum Tag, Austritt beendet den Sitz", () => {
    expect([...membershipsOn(memberships, "2025-03-01")]).toEqual([
      ["119:HSAG", { side: "majority", rank: 4 }],
      ["119:HSAG15", { side: "minority", rank: 1, title: "Ranking Member" }],
    ]);
    expect([...membershipsOn(memberships, "2025-07-01").keys()]).toEqual(["119:HSAG15"]);
    expect(membershipsOn(memberships, "2026-03-25").get("119:HSAG")?.title).toBe("Chairman");
    expect(membershipsOn(memberships, "2026-03-24").get("119:HSAG")?.rank).toBe(2);
  });

  test("am 3. Januar enden alle Mitgliedschaften des alten Kongresses", () => {
    expect([...membershipsOn(memberships, "2025-01-02").keys()]).toEqual(["118:HSAG"]);
    expect([...membershipsOn(memberships, "2027-01-03").keys()]).toEqual([]);
    expect([congressOn("2025-01-02"), congressOn("2025-01-03"), congressOn("2026-12-31")]).toEqual([
      118, 119, 119,
    ]);
  });

  test("Zeiträume entstehen aus den Änderungen, ein neuer Sitzwert beginnt einen neuen Zeitraum", () => {
    expect(
      membershipPeriods(memberships).map((p) => [p.code, p.von, p.bis, p.seat?.title ?? p.seat?.rank]),
    ).toEqual([
      ["118:HSAG", "2023-01-10", "2025-01-03", 4],
      ["119:HSAG", "2025-01-03", "2025-06-01", 4],
      ["119:HSAG15", "2025-02-01", "2027-01-03", "Ranking Member"],
      ["119:HSAG", "2025-09-15", "2026-03-25", 2],
      ["119:HSAG", "2026-03-25", "2027-01-03", "Chairman"],
    ]);
  });

  test("Rollen kommen nur aus dem Titel, ohne Titel `member`", () => {
    expect(
      [undefined, "Chairwoman", "Cochairman", "Vice Chairman", "Ranking Member", "Ex Officio", "Dean"].map(
        roleOf,
      ),
    ).toEqual(["member", "chair", "chair", "vice_chair", "ranking_member", "ex_officio", null]);
  });
});

describe("Korrekturen beim Lesen", () => {
  // Quellstand je Commit-Datum; `datum` kann davor liegen (Aufbauphase).
  const at = (commit: string, datum: string, wert: Memberships[string][number]["wert"]) => ({
    quellstand: commit,
    datum,
    wert,
  });
  const commitDay = (quellstand: string) => quellstand;
  const correction = (fields: Partial<Correction>): Correction => ({
    id: "k1",
    bioguide: "X000001",
    ausschuss: "119:HSAG",
    von: "2025-03-01",
    wert: null,
    angelegt: "2025-03-10",
    beleg: "https://clerk.house.gov/",
    notiz: "",
    ...fields,
  });
  const member = { side: "majority" } as const;
  const chair = { side: "majority", rank: 1, title: "Chairman" } as const;
  const read = (source: Memberships, ...corrections: Correction[]) => {
    const { memberships, lifted } = applyCorrections(source, corrections, commitDay);
    return {
      periods: membershipPeriods(memberships).map((p) => [
        p.von,
        p.bis,
        p.seat === null ? "kein Mitglied" : (p.seat.title ?? "-"),
        p.korrektur?.id,
      ]),
      lifted: lifted.map((l) => [l.correction.id, l.datum]),
    };
  };

  test("im Fenster gilt die Korrektur, danach wieder die Quelle; gespeicherte Änderungen bleiben", () => {
    const source = { "119:HSAG": [at("2025-01-20", "2025-01-03", member)] };
    const before = structuredClone(source);
    expect(read(source, correction({ wert: chair, bis: "2025-04-01" }))).toEqual({
      periods: [
        ["2025-01-03", "2025-03-01", "-", undefined],
        ["2025-03-01", "2025-04-01", "Chairman", "k1"],
        ["2025-04-01", "2027-01-03", "-", undefined],
      ],
      lifted: [],
    });
    expect(source).toEqual(before);
  });

  test("ein späterer Quellstand mit anderem Wert hebt die Korrektur ab seinem Commit-Datum auf", () => {
    // Die Quelle meldet am 2025-05-20 einen Eintritt, rückdatiert auf den Kongressbeginn (Übernahme-Stand).
    const source = { "119:HSAG": [at("2025-05-20", "2025-01-03", member)] };
    expect(read(source, correction({ wert: chair }))).toEqual({
      periods: [
        ["2025-01-03", "2025-03-01", "-", undefined],
        ["2025-03-01", "2025-05-20", "Chairman", "k1"],
        ["2025-05-20", "2027-01-03", "-", undefined],
      ],
      lifted: [["k1", "2025-05-20"]],
    });
  });

  test("gilt eine Änderung erst nach ihrem Commit-Datum (Wechsel der Quelle), hebt sie die Korrektur erst dann auf", () => {
    // Der Stand vom 2025-05-20 kam per Quellenwechsel und gilt erst ab der letzten Änderung am 2025-05-25.
    const source = {
      "119:HSAG": [at("2025-01-20", "2025-01-03", member), at("2025-05-20", "2025-05-25", chair)],
    };
    expect(read(source, correction({ wert: null }))).toEqual({
      periods: [
        ["2025-01-03", "2025-03-01", "-", undefined],
        ["2025-03-01", "2025-05-25", "kein Mitglied", "k1"],
        ["2025-05-25", "2027-01-03", "Chairman", undefined],
      ],
      lifted: [["k1", "2025-05-25"]],
    });
  });

  test("derselbe Wert der Quelle und eine unveränderte Lücke heben nicht auf", () => {
    const same = { "119:HSAG": [at("2025-05-20", "2025-05-20", chair)] };
    expect(read(same, correction({ wert: chair })).lifted).toEqual([]);
    const gap = {
      "119:HSAG": [at("2025-01-20", "2025-01-03", member), at("2025-02-01", "2025-02-01", null)],
    };
    expect(read(gap, correction({ wert: member, bis: "2025-06-01" }))).toEqual({
      periods: [
        ["2025-01-03", "2025-02-01", "-", undefined],
        ["2025-03-01", "2025-06-01", "-", "k1"],
      ],
      lifted: [],
    });
  });

  test("Quellstände bis zum Anlagedatum heben nie auf, auch bei rückwirkendem Fenster", () => {
    const source = {
      "119:HSAG": [at("2025-01-20", "2025-01-03", member), at("2025-06-01", "2025-06-01", chair)],
    };
    const retro = correction({ von: "2025-02-01", bis: "2025-03-01", angelegt: "2026-12-01" });
    expect(read(source, retro)).toEqual({
      periods: [
        ["2025-01-03", "2025-02-01", "-", undefined],
        ["2025-02-01", "2025-03-01", "kein Mitglied", "k1"], // die Vakanz bleibt als Zeitraum sichtbar
        ["2025-03-01", "2025-06-01", "-", undefined],
        ["2025-06-01", "2027-01-03", "Chairman", undefined],
      ],
      lifted: [],
    });
  });
});
