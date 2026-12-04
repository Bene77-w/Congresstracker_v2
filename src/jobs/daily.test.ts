import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { dataLayout } from "../shared/paths.ts";
import { createReadCopySource } from "../storage/read-copy.ts";
import { runDailyJob } from "./daily.ts";
import { createFakeFmp, createTestClock, type FakeDeliveries, fakeTrade } from "./testing.ts";

const newRoot = () => mkdtempSync(join(tmpdir(), "ct-job-"));

function filingsIn(dataRoot: string) {
  const lookup = createReadCopySource(dataLayout(dataRoot).readCopy).current();
  if (lookup.state !== "ok") throw new Error(`Lesekopie nicht lesbar: ${lookup.state}`);
  return lookup.readCopy.listPtrFilings();
}
const tradeIdsIn = (dataRoot: string) => filingsIn(dataRoot).flatMap((f) => f.trades.map((t) => t.tradeId));

/** Zeilen vor 2025-01-01: Eine Lieferung, die damit endet, reicht bis zum Ende des Erstabrufs. */
const OLD = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/house/alt.pdf" });
const OLD_SENATE = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/senate/alt/" });

describe("Tagesjob", () => {
  test("übernimmt jede Trade-Zeile mit allen Feldern unverändert in die Lesekopie", async () => {
    const root = newRoot();
    const trade = fakeTrade({ comment: "Teilverkauf", capitalGainsOver200USD: "True", symbol: "" });
    await runDailyJob({
      dataRoot: root,
      transport: createFakeFmp({ "house-latest": [[trade, OLD]], "senate-latest": [[OLD_SENATE]] }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });

    const filing = filingsIn(root).find((f) => f.link === trade.link);
    expect(filing?.chamber).toBe("house");
    expect(filing?.trades[0]).toMatchObject({
      comment: "Teilverkauf",
      capitalGainsOver200USD: "True",
      symbol: "",
      senateID: "X000001",
      amount: "$1,001 - $15,000",
      transactionDate: "2026-11-02",
    });
  });

  test("identische Lots derselben PTR-Meldung bekommen getrennte IDs, auch über Seiten hinweg", async () => {
    const root = newRoot();
    const lot = fakeTrade();
    await runDailyJob({
      dataRoot: root,
      transport: createFakeFmp({
        "house-latest": [
          [lot, lot],
          [lot, OLD],
        ],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });

    const filing = filingsIn(root).find((f) => f.link === lot.link);
    expect(filing?.trades).toHaveLength(3);
    expect(new Set(filing?.trades.map((t) => t.tradeId)).size).toBe(3);
  });

  test("derselbe Trade behält über Läufe hinweg seine ID", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const deliveries: FakeDeliveries = {
      "house-latest": [[fakeTrade(), fakeTrade(), OLD]],
      "senate-latest": [[fakeTrade({ senateID: "Y000002" }), OLD_SENATE]],
    };
    await runDailyJob({ dataRoot: root, transport: createFakeFmp(deliveries), clock });
    const first = tradeIdsIn(root);

    clock.set("2026-12-05T06:00:00Z");
    await runDailyJob({ dataRoot: root, transport: createFakeFmp(deliveries), clock });

    expect(tradeIdsIn(root).sort()).toEqual(first.sort());
    expect(first).toHaveLength(5);
  });

  test("der Erstabruf reicht bis 2025-01-01, danach ruft der Tagesjob einen Monat zurück", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const deliveries: FakeDeliveries = {
      "house-latest": [
        [fakeTrade({ disclosureDate: "2026-12-01" })],
        [fakeTrade({ disclosureDate: "2025-03-01" })],
        [OLD],
      ],
      "senate-latest": [[OLD_SENATE]],
    };

    const first = await runDailyJob({ dataRoot: root, transport: createFakeFmp(deliveries), clock });
    expect(first.abrufe.house).toEqual({
      vollstaendig: true,
      zeitgrenze: "2025-01-01",
      grund: "zeitgrenze erreicht",
    });

    clock.set("2026-12-05T06:00:00Z");
    const second = await runDailyJob({ dataRoot: root, transport: createFakeFmp(deliveries), clock });
    expect(second.abrufe.house?.zeitgrenze).toBe("2026-11-05");
    expect(second.abrufe.house?.vollstaendig).toBe(true);
    expect(tradeIdsIn(root)).toHaveLength(4);
  });

  test("ein abgebrochener Erstabruf wird beim nächsten Lauf bis 2025-01-01 fortgesetzt", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const recent = fakeTrade({ disclosureDate: "2026-12-01" });
    const older = fakeTrade({ disclosureDate: "2025-06-01" });

    const broken = await runDailyJob({
      dataRoot: root,
      transport: createFakeFmp({
        "house-latest": [[recent], { status: 503, body: "Service Unavailable" }],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock,
    });
    expect(broken.abrufe.house).toEqual({
      vollstaendig: false,
      zeitgrenze: "2025-01-01",
      grund: "seite fehlgeschlagen",
    });
    expect(broken.abrufe.senate?.vollstaendig).toBe(true);

    clock.set("2026-12-05T06:00:00Z");
    const resumed = await runDailyJob({
      dataRoot: root,
      transport: createFakeFmp({ "house-latest": [[recent], [older, OLD]], "senate-latest": [[OLD_SENATE]] }),
      clock,
    });
    expect(resumed.abrufe.house).toEqual({
      vollstaendig: true,
      zeitgrenze: "2025-01-01",
      grund: "zeitgrenze erreicht",
    });
    expect(resumed.abrufe.senate?.zeitgrenze).toBe("2026-11-05");
    expect(filingsIn(root).map((f) => f.link)).toEqual(expect.arrayContaining([recent.link, older.link]));
  });
});
