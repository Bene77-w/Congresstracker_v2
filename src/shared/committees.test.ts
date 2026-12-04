import { describe, expect, test } from "vitest";
import { congressOn, type Memberships, membershipPeriods, membershipsOn, roleOf } from "./committees.ts";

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
      membershipPeriods(memberships).map((p) => [p.code, p.von, p.bis, p.seat.title ?? p.seat.rank]),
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
