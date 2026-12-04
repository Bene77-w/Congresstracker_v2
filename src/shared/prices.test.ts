import { describe, expect, test } from "vitest";
import { noPriceReason, type PricePoint, tradeReturns } from "./prices.ts";

/** Schlusskurse an aufeinanderfolgenden Kalendertagen ab `from`; `null` heißt kein Handel. */
function series(from: string, closes: (number | null)[]): PricePoint[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return closes.flatMap((close, i) =>
    close === null ? [] : [{ date: new Date(start + i * 86_400_000).toISOString().slice(0, 10), close }],
  );
}

describe("Rendite eines Trades", () => {
  test("startet am Handelstag und endet nach 30 Kalendertagen, für Aktie, ^GSPC und Differenz", () => {
    // 2026-01-01 bis 2026-02-10, täglich gehandelt.
    const stock = series(
      "2026-01-01",
      Array.from({ length: 41 }, (_, i) => (i === 31 ? 120 : 100)),
    );
    const index = series(
      "2026-01-01",
      Array.from({ length: 41 }, (_, i) => (i === 31 ? 105 : 100)),
    );
    const returns = tradeReturns(stock, index, "2026-01-01");

    expect(returns?.startDate).toBe("2026-01-01");
    expect(returns?.horizons[0]).toEqual({
      days: 30,
      span: { endDate: "2026-01-31", stock: 0, index: 0, difference: 0 },
    });
    // Ab dem 2026-01-02 liegt der Zieltag auf dem 2026-02-01 mit den höheren Kursen.
    const shifted = tradeReturns(stock, index, "2026-01-02");
    expect(shifted?.horizons[0]?.span).toEqual({
      endDate: "2026-02-01",
      stock: expect.closeTo(0.2),
      index: expect.closeTo(0.05),
      difference: expect.closeTo(0.15),
    });
  });

  test("an Tagen ohne Handel gilt der letzte Schlusskurs davor, für Start und Ende", () => {
    // Fr 2026-01-02 = 100, Sa/So ohne Handel, Mo 2026-01-05 = 130; Zieltag Fr + 30 = So 2026-02-01.
    const closes = Array.from({ length: 35 }, (_, i) => {
      const day = (4 + i) % 7; // 2026-01-01 ist ein Donnerstag (4); Sa = 6, So = 0
      if (day === 6 || day === 0) return null;
      return i === 1 ? 100 : i === 29 ? 110 : 130;
    });
    const stock = series("2026-01-01", closes);
    const returns = tradeReturns(stock, stock, "2026-01-03"); // Samstag

    expect(returns?.startDate).toBe("2026-01-02");
    // Zieltag 2026-02-02 ist ein Montag mit Handel.
    expect(returns?.horizons[0]?.span?.endDate).toBe("2026-02-02");
    const fromFriday = tradeReturns(stock, stock, "2026-01-02");
    // Zieltag 2026-02-01 ist ein Sonntag: letzter Schlusskurs davor ist Freitag 2026-01-30 (i = 29).
    expect(fromFriday?.horizons[0]?.span).toEqual({
      endDate: "2026-01-30",
      stock: expect.closeTo(0.1),
      index: expect.closeTo(0.1),
      difference: 0,
    });
    // Fehlt der Aktie ein Handelstag, misst ^GSPC trotzdem denselben Zeitraum wie die Aktie.
    const gap = tradeReturns(
      stock.filter((p) => p.date !== "2026-01-05"),
      stock,
      "2026-01-05",
    );
    expect(gap?.startDate).toBe("2026-01-02");
    expect(gap?.horizons[0]?.span?.difference).toBe(0);
  });

  test("ein noch nicht erreichter Horizont bleibt leer, „bis heute“ endet am letzten Kurs", () => {
    const stock = series(
      "2026-01-01",
      Array.from({ length: 100 }, (_, i) => 100 + i),
    );
    const index = series(
      "2026-01-01",
      Array.from({ length: 100 }, () => 50),
    );
    const returns = tradeReturns(stock, index, "2026-01-01");

    expect(returns?.horizons.map((h) => [h.days, h.span?.endDate ?? null])).toEqual([
      [30, "2026-01-31"],
      [90, "2026-04-01"],
      [180, null],
    ]);
    expect(returns?.untilLatest).toEqual({
      endDate: "2026-04-10",
      stock: expect.closeTo(0.99),
      index: 0,
      difference: expect.closeTo(0.99),
    });
  });

  test("bei einem delisteten Wertpapier endet ^GSPC am letzten Kurs des Wertpapiers", () => {
    const stock = series(
      "2026-01-01",
      Array.from({ length: 40 }, () => 80),
    ); // letzter Kurs 2026-02-09
    const index = series(
      "2026-01-01",
      Array.from({ length: 300 }, (_, i) => (i < 40 ? 100 : 200)),
    );
    const returns = tradeReturns(stock, index, "2026-01-20");

    expect(returns?.untilLatest).toEqual({ endDate: "2026-02-09", stock: 0, index: 0, difference: 0 });
    expect(returns?.horizons.map((h) => h.span)).toEqual([null, null, null]);
  });

  test("endet ^GSPC früher als die Aktie (gescheiterter Abruf), enden beide dort", () => {
    const stock = series("2026-01-01", [100, 100, 100, 100, 100, 150]); // letzter Kurs 2026-01-06
    const index = series("2026-01-01", [100, 100, 110]); // letzter Kurs 2026-01-03
    expect(tradeReturns(stock, index, "2026-01-01")?.untilLatest).toEqual({
      endDate: "2026-01-03",
      stock: 0,
      index: expect.closeTo(0.1),
      difference: expect.closeTo(-0.1),
    });
  });

  test("ohne Kurs am oder vor dem Handelstag gibt es keine Rendite, ohne ^GSPC keine Differenz", () => {
    const stock = series("2026-01-10", [100, 110]);
    expect(tradeReturns(stock, [], "2026-01-09")).toBeNull();
    expect(tradeReturns(stock, [], "kein Datum")).toBeNull();
    expect(tradeReturns(stock, [], "2026-01-10")?.untilLatest).toEqual({
      endDate: "2026-01-11",
      stock: expect.closeTo(0.1),
      index: null,
      difference: null,
    });
  });
});

describe("Kurse eines Trades", () => {
  test("ohne Symbol, bei Anleihen und Optionen gibt es einen Hinweis statt Kursen", () => {
    expect(noPriceReason({ symbol: "", assetType: "Stock" })).toMatch(/ohne Symbol/);
    expect(noPriceReason({ symbol: null, assetType: null })).toMatch(/ohne Symbol/);
    expect(noPriceReason({ symbol: "XYZ", assetType: "Corporate Bond" })).toMatch(/Anleihe/);
    expect(noPriceReason({ symbol: "XYZ", assetType: "Municipal Security" })).toMatch(/Anleihe/);
    expect(noPriceReason({ symbol: "ACME", assetType: "Stock Option" })).toMatch(/Option/);
    expect(noPriceReason({ symbol: "ACME", assetType: "Stock" })).toBeNull();
    expect(noPriceReason({ symbol: "ACME", assetType: null })).toBeNull();
  });
});
