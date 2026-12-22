import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { dataLayout } from "../shared/paths.ts";
import { ptrId } from "../shared/trade-id.ts";
import { type JobRunEntry, readJobStatus, SOURCES_BEFORE_SELECTION } from "../storage/job-status.ts";
import { createReadCopySource } from "../storage/read-copy.ts";
import { openUserData } from "../storage/user-data.ts";
import { congressLegislatorsPort } from "./adapters/congress-legislators/snapshots.ts";
import { createSourceRepo } from "./adapters/congress-legislators/source.ts";
import { readRawRecords } from "./adapters/fmp/raw-data.ts";
import { readProtocols } from "./adapters/fmp/runs.ts";
import { tradeId } from "./adapters/fmp/trade-id.ts";
import { fmpUrl } from "./adapters/fmp/transport.ts";
import { createSourceRegistry } from "./adapters/index.ts";
import * as jobs from "./jobs.ts";
import { updateProfiles } from "./profiles/update-profiles.ts";
import {
  createFakeFmp,
  createLegislatorsRepo,
  createTestClock,
  type FakeDeliveries,
  type FakePage,
  type FmpTestContext,
  fakeLegislator,
  fakePriceRows,
  fakeProfileRow,
  fakeSecProfileRow,
  fakeTrade,
  OLD,
  OLD_SENATE,
  readCopyIn,
  withSources,
} from "./testing.ts";

// Die Jobs mit den Quellen des Betriebs (FMP, congress-legislators) über erfundene Lieferungen.
const runDailyJob = (context: FmpTestContext) => jobs.runDailyJob(withSources(context));
const runWeeklyJob = (context: FmpTestContext) => jobs.runWeeklyJob(withSources(context));
const runScheduledJobs = (context: FmpTestContext) => jobs.runScheduledJobs(withSources(context));

/** Profile zu den IDs der erfundenen Trades (`X000001`, `Y000002`). */
const { url: legislators } = createLegislatorsRepo([
  {
    datum: "2026-11-01",
    current: [
      fakeLegislator("X000001"),
      fakeLegislator("Y000002", {
        name: { first: "Max", last: "Beispiel" },
        terms: [
          { type: "sen", start: "2025-01-03", end: "2031-01-03", state: "NY", class: 2, party: "Republican" },
        ],
      }),
    ],
  },
]);

/** Eine frische Datenwurzel, deren Daten-Repo schon die Profile enthält. */
function newRoot() {
  const root = mkdtempSync(join(tmpdir(), "ct-job-"));
  const layout = dataLayout(root);
  updateProfiles(
    congressLegislatorsPort(createSourceRepo(layout.legislators, legislators)),
    { name: "congress-legislators", label: "congress-legislators" },
    layout.profiles,
    { now: new Date("2026-12-01T00:00:00Z"), laufId: "vorbereitung" },
  );
  return root;
}

const filingsIn = (dataRoot: string) => readCopyIn(dataRoot).listPtrFilings();
const tradeIdsIn = (dataRoot: string) => filingsIn(dataRoot).flatMap((f) => f.trades.map((t) => t.tradeId));

describe("Tagesjob", () => {
  test("übersetzt jede Trade-Zeile in den neutralen Trade mit Originaltexten", async () => {
    const root = newRoot();
    const trade = fakeTrade({ comment: "Teilverkauf", capitalGainsOver200USD: "True", symbol: "" });
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({ "house-latest": [[trade, OLD]], "senate-latest": [[OLD_SENATE]] }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });

    const filing = filingsIn(root).find((f) => f.link === trade.link);
    expect(filing?.chamber).toBe("house");
    expect(filing?.trades[0]).toEqual({
      tradeId: expect.any(String),
      ptrId: filing?.ptrId,
      chamber: "house",
      link: trade.link,
      bioguide: "X000001",
      politicianId: "X000001",
      district: "XX01",
      name: "Erika Muster",
      disclosureDate: "2026-11-20",
      transactionDate: "2026-11-02",
      symbol: null,
      description: "Acme Corp",
      assetType: "aktie",
      type: "kauf",
      amount: { von: 1001, bis: 15000 },
      owner: null,
      comment: "Teilverkauf",
      capitalGainsOver200: true,
      original: { type: "Purchase", amount: "$1,001 - $15,000", assetType: "Stock", owner: null },
    });
    expect(filingsIn(root).map((f) => f.link)).not.toContain(OLD.link); // vor 2025 gemeldet
  });

  test("identische Lots derselben PTR-Meldung bekommen getrennte IDs, auch über Seiten hinweg", async () => {
    const root = newRoot();
    const lot = fakeTrade();
    await runDailyJob({
      dataRoot: root,
      legislators,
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
    await runDailyJob({ dataRoot: root, legislators, transport: createFakeFmp(deliveries), clock });
    const first = tradeIdsIn(root);

    clock.set("2026-12-05T06:00:00Z");
    await runDailyJob({ dataRoot: root, legislators, transport: createFakeFmp(deliveries), clock });

    expect(tradeIdsIn(root).sort()).toEqual(first.sort());
    expect(first).toHaveLength(3);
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

    const first = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp(deliveries),
      clock,
    });
    expect(first.abrufe.house).toEqual({
      vollstaendig: true,
      zeitgrenze: "2025-01-01",
      grund: "zeitgrenze erreicht",
    });

    clock.set("2026-12-05T06:00:00Z");
    const second = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp(deliveries),
      clock,
    });
    expect(second.abrufe.house?.zeitgrenze).toBe("2026-11-05");
    expect(second.abrufe.house?.vollstaendig).toBe(true);
    expect(tradeIdsIn(root)).toHaveLength(2);
  });

  test("ein abgebrochener Erstabruf wird beim nächsten Lauf bis 2025-01-01 fortgesetzt", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const recent = fakeTrade({ disclosureDate: "2026-12-01" });
    const older = fakeTrade({ disclosureDate: "2025-06-01" });

    const broken = await runDailyJob({
      dataRoot: root,
      legislators,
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
      legislators,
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

  test("ein Meldedatum ohne gültiges Datum beendet den Erstabruf nicht", async () => {
    const root = newRoot();
    const older = fakeTrade({ disclosureDate: "2025-06-01" });
    const entry = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        "house-latest": [[fakeTrade({ disclosureDate: "" })], [older, OLD]],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });
    expect(entry.abrufe.house?.vollstaendig).toBe(true);
    expect(filingsIn(root).map((f) => f.link)).toContain(older.link);
  });

  test("eine leere erste Seite gilt nicht als vollständiger Abruf", async () => {
    const entry = await runDailyJob({
      dataRoot: newRoot(),
      legislators,
      transport: createFakeFmp({ "house-latest": [[]], "senate-latest": [[OLD_SENATE]] }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });
    expect(entry.abrufe.house).toMatchObject({ vollstaendig: false, grund: "ende der daten" });
  });

  test("wiederholt nach HTTP 429 mit Backoff und legt jede Antwort ohne Key in den Rohdaten ab", async () => {
    const root = newRoot();
    const trade = fakeTrade();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        "house-latest": (params, call) =>
          call === 0 ? { status: 429, body: "Limit Reach" } : params.page === "0" ? [trade, OLD] : [],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock,
    });

    const [run] = readdirSync(join(dataLayout(root).raw("fmp"), "2026"));
    const records = readRawRecords(
      join(dataLayout(root).raw("fmp"), "2026", String(run), "house-latest.jsonl.gz"),
    );
    const [limited, retried] = records;
    expect(limited).toMatchObject({ status: 429, body: "Limit Reach", seite: 0 });
    expect(retried).toMatchObject({ status: 200, seite: 0 });
    expect(Date.parse(String(retried?.abrufzeit)) - Date.parse(String(limited?.abrufzeit))).toBe(5_000);
    expect(
      records.every((r) => r.url === fmpUrl("house-latest", { page: String(r.seite), limit: "250" })),
    ).toBe(true);
    expect(filingsIn(root).map((f) => f.link)).toContain(trade.link);
  });
});

describe("Prüfung der Lieferungen", () => {
  const clock = () => createTestClock("2026-12-04T06:00:00Z");

  test("fehlende Seite und unerwartetes Format: Abruf unvollständig, mit Meldung", async () => {
    const entry = await runDailyJob({
      dataRoot: newRoot(),
      legislators,
      transport: createFakeFmp({
        "house-latest": [[fakeTrade()], { status: 503, body: "Service Unavailable" }],
        "senate-latest": [{ status: 200, body: '[null, "Wartung"]' }],
      }),
      clock: clock(),
    });
    expect(entry.abrufe.house).toMatchObject({ vollstaendig: false, grund: "seite fehlgeschlagen" });
    expect(entry.abrufe.senate).toMatchObject({ vollstaendig: false, grund: "unerwartetes format" });
    expect(entry.meldungen.map((m) => m.titel)).toEqual([
      "Abruf von house-latest unvollständig",
      "Abruf von senate-latest unvollständig",
    ]);
  });

  test("fehlerhafte Zeile und neues Feld: je eine Meldung über alle Läufe, gültige Zeilen bleiben mit ihrer ID", async () => {
    const root = newRoot();
    const c = clock();
    const plain = fakeTrade();
    const deliveries: FakeDeliveries = {
      "house-latest": [[{ ...plain, neuesFeld: "x" }, fakeTrade({ disclosureDate: "unbekannt" }), OLD]],
      "senate-latest": [[OLD_SENATE]],
    };
    await runDailyJob({ dataRoot: root, legislators, transport: createFakeFmp(deliveries), clock: c });
    c.set("2026-12-05T06:00:00Z");
    await runDailyJob({ dataRoot: root, legislators, transport: createFakeFmp(deliveries), clock: c });

    expect(tradeIdsIn(root)).toEqual([tradeId("house", plain as { link: string }, 1)]);
    const problems = readCopyIn(root).listProblems();
    expect(problems.map((p) => p.titel).sort()).toEqual([
      "Fehlerhafte Zeile von house-latest",
      "Neues Feld „neuesFeld“ von house-latest",
    ]);
    expect(problems.every((p) => p.zeitpunkt.startsWith("2026-12-04"))).toBe(true);
  });

  test("Seitenverschiebung: Wiederholung, bis Seite 0 stabil bleibt, Neubau ohne zusätzliche Trade-IDs", async () => {
    const root = newRoot();
    const [a, b, newer] = [fakeTrade(), fakeTrade(), fakeTrade({ disclosureDate: "2026-12-02" })];
    // Versuch 1: Zwischen Seite 0 und dem Prüfabruf kommt `newer` dazu; b erscheint dabei doppelt.
    const before = [
      [a, b],
      [b, OLD],
    ];
    const after = [
      [newer, a],
      [b, OLD],
    ];
    const entry = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        "house-latest": (params, call) => (call < 2 ? before : after)[Number(params.page)] ?? [],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock: clock(),
    });
    expect(entry.abrufe.house).toMatchObject({ vollstaendig: true, grund: "zeitgrenze erreicht" });
    expect(entry.meldungen).toEqual([]);
    expect(tradeIdsIn(root)).toHaveLength(3);
  });

  test("Seitenverschiebung in drei Versuchen mit je einer Stunde Pause: Abbruch mit Meldung, Neubau ohne Trades der Versuche", async () => {
    const root = newRoot();
    const fmp = createFakeFmp({
      "house-latest": (params) => (params.page === "0" ? [fakeTrade()] : [OLD]),
      "senate-latest": [[OLD_SENATE]],
    });
    const entry = await runDailyJob({ dataRoot: root, legislators, transport: fmp, clock: clock() });
    expect(entry.abrufe.house).toMatchObject({ vollstaendig: false, grund: "seite 0 nicht stabil" });
    // Je Versuch Seite 0, Seite 1 und der Prüfabruf von Seite 0.
    expect(fmp.calls.filter((c) => c.startsWith("house-latest"))).toHaveLength(9);
    const hours = (Date.parse(entry.ende) - Date.parse(entry.beginn)) / 3_600_000;
    expect(hours).toBeGreaterThanOrEqual(2);
    expect(hours).toBeLessThan(2.1);
    expect(entry.meldungen.map((m) => m.titel)).toEqual(["Abruf von house-latest unvollständig"]);
    expect(entry.meldungen[0]?.text).toContain("Seite 0 änderte sich in jedem von 3 Versuchen");
    expect(tradeIdsIn(root)).toEqual([]);
  });

  test("Zeitgrenze 2025-01-01 unerreichbar: Abruf endet an der Seitengrenze, unvollständig mit Meldung", async () => {
    const recent = fakeTrade({ disclosureDate: "2026-06-01" });
    const entry = await runDailyJob({
      dataRoot: newRoot(),
      legislators,
      transport: createFakeFmp({ "house-latest": () => [recent], "senate-latest": [[OLD_SENATE]] }),
      clock: clock(),
    });
    expect(entry.abrufe.house).toEqual({
      vollstaendig: false,
      zeitgrenze: "2025-01-01",
      grund: "seitengrenze",
    });
    expect(entry.meldungen[0]?.text).toContain("Seite 100");
  });

  describe("Sortierung nach Meldedatum", () => {
    /** Protokoll des letzten Abrufs eines Endpunkts. */
    const lastProtocol = (root: string, endpunkt: string) =>
      readProtocols(dataLayout(root).raw("fmp"))
        .filter((p) => p.protocol.endpunkt === endpunkt)
        .at(-1);
    const pagesFetched = (calls: readonly string[], endpoint: string) =>
      calls
        .filter((c) => c.startsWith(`${endpoint}?`))
        .map((c) => new URLSearchParams(c.split("?")[1]).get("page"));

    const existing = fakeTrade({ symbol: "ALT" });
    const [x, newer] = [
      fakeTrade({ symbol: "X" }),
      fakeTrade({ symbol: "NEU", disclosureDate: "2026-12-02" }),
    ];
    const senateTrade = fakeTrade({ symbol: "SEN", senateID: "Y000002" });

    test.each([
      {
        fall: "innerhalb einer Seite",
        pages: [[x, newer], [OLD]],
        stelle: { seite: 0, zeile: 1, vorigeSeite: 0, vorigeZeile: 0 },
        geholt: ["0", "0"],
      },
      {
        fall: "über eine Seitengrenze",
        pages: [[x], [newer], [OLD]],
        stelle: { seite: 1, zeile: 0, vorigeSeite: 0, vorigeZeile: 0 },
        geholt: ["0", "1", "0"],
      },
    ])(
      "Bruch $fall: nichts aus diesem Abruf übernommen, der übrige Lauf normal",
      async ({ pages, stelle, geholt }) => {
        const root = newRoot();
        const c = clock();
        await runDailyJob({
          dataRoot: root,
          legislators,
          transport: createFakeFmp({ "house-latest": [[existing, OLD]], "senate-latest": [[OLD_SENATE]] }),
          clock: c,
        });
        c.set("2026-12-05T06:00:00Z");
        const fmp = createFakeFmp({ "house-latest": pages, "senate-latest": [[senateTrade, OLD_SENATE]] });
        const entry = await runDailyJob({ dataRoot: root, legislators, transport: fmp, clock: c });

        expect(entry.abrufe.house).toMatchObject({ vollstaendig: false, grund: "unsortiert" });
        expect(entry.abrufe.senate).toMatchObject({ vollstaendig: true });
        expect(entry.lesekopie).toBe("neu gebaut");
        const sortierfehler = { ...stelle, meldedatum: "2026-12-02", vorigesMeldedatum: "2026-11-20" };
        expect(lastProtocol(root, "house-latest")?.protocol).toMatchObject({
          angenommenerVersuch: null,
          vollstaendig: false,
          sortierfehler,
        });
        // Nach dem Bruch nur noch der Prüfabruf von Seite 0.
        expect(pagesFetched(fmp.calls, "house-latest")).toEqual(geholt);
        const symbols = filingsIn(root).flatMap((f) => f.trades.map((t) => t.symbol));
        expect(symbols.sort()).toEqual(["ALT", "SEN"]);

        const laufId = lastProtocol(root, "house-latest")?.run.laufId;
        expect(entry.meldungen.map((m) => m.schluessel)).toEqual([
          `abruf-unvollstaendig:${laufId}:house-latest`,
        ]);
        const text = entry.meldungen[0]?.text ?? "";
        for (const part of [
          `Seite ${stelle.seite}, Zeile ${stelle.zeile} steht das Meldedatum 2026-12-02`,
          `Seite ${stelle.vorigeSeite}, Zeile ${stelle.vorigeZeile} der 2026-11-20`,
          `Lauf ${laufId}, Versuch 1, Seite ${stelle.seite}`,
          "nichts übernommen",
          "keine neuen Trades, bis die Ursache behoben ist",
          "src/jobs/adapters/fmp/fetch-trades.ts",
        ])
          expect(text).toContain(part);
      },
    );

    test("gleiche und ungültige Meldedaten sind kein Bruch", async () => {
      const root = newRoot();
      const rows = [
        fakeTrade({ disclosureDate: "2026-11-20" }),
        fakeTrade({ disclosureDate: "unbekannt" }), // als Text größer als jedes Datum
        fakeTrade({ disclosureDate: "2026-11-20" }),
        fakeTrade({ disclosureDate: "" }),
        fakeTrade({ disclosureDate: "2026-11-10" }),
      ];
      const entry = await runDailyJob({
        dataRoot: root,
        legislators,
        transport: createFakeFmp({ "house-latest": [rows, [OLD]], "senate-latest": [[OLD_SENATE]] }),
        clock: clock(),
      });
      expect(entry.abrufe.house).toMatchObject({ vollstaendig: true, grund: "zeitgrenze erreicht" });
      expect(lastProtocol(root, "house-latest")?.protocol.sortierfehler).toBeUndefined();
    });

    test("Bruch mit verschobener Seite 0, danach ein sauberer Versuch: vollständig ohne Sortierfehler", async () => {
      const root = newRoot();
      const before = [[x], [newer], [OLD]];
      const after = [[newer, x], [OLD]];
      const entry = await runDailyJob({
        dataRoot: root,
        legislators,
        transport: createFakeFmp({
          // Aufrufe 0 und 1 sind die Seiten des ersten Versuchs, danach ist Seite 0 verschoben.
          "house-latest": (params, call) => (call < 2 ? before : after)[Number(params.page)] ?? [],
          "senate-latest": [[OLD_SENATE]],
        }),
        clock: clock(),
      });
      expect(entry.abrufe.house).toMatchObject({ vollstaendig: true, grund: "zeitgrenze erreicht" });
      expect(entry.meldungen).toEqual([]);
      const protocol = lastProtocol(root, "house-latest")?.protocol;
      expect(protocol?.angenommenerVersuch).toBe(2);
      expect(protocol).not.toHaveProperty("sortierfehler");
      const symbols = filingsIn(root).flatMap((f) => f.trades.map((t) => t.symbol));
      expect(symbols.sort()).toEqual(["NEU", "X"]);
    });
  });

  test("gescheiterter Neubau: die alte Lesekopie bleibt aktiv, mit Meldung", async () => {
    const root = newRoot();
    const c = clock();
    const trade = fakeTrade();
    const deliveries: FakeDeliveries = { "house-latest": [[trade, OLD]], "senate-latest": [[OLD_SENATE]] };
    await runDailyJob({ dataRoot: root, legislators, transport: createFakeFmp(deliveries), clock: c });

    c.set("2026-12-05T06:00:00Z");
    // Der Neubau dieses Laufs kann seine Datei nicht anlegen.
    mkdirSync(join(dataLayout(root).readCopy, "lesekopie-2026-12-05T06-00-00.000Z-taeglich.sqlite.tmp"));
    const entry = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp(deliveries),
      clock: c,
    });

    expect(entry.lesekopie).toBe("fehlgeschlagen");
    expect(entry.meldungen.map((m) => m.titel)).toEqual(["Neubau der Lesekopie gescheitert"]);
    expect(filingsIn(root).map((f) => f.link)).toEqual([trade.link]);
  });
});

describe("Wochenjob und „nicht mehr geliefert“", () => {
  const [a, b] = [fakeTrade({ symbol: "AAA" }), fakeTrade({ symbol: "BBB" })];
  const deliver = (...rows: Record<string, unknown>[]) =>
    createFakeFmp({ "house-latest": [[...rows, OLD]], "senate-latest": [[OLD_SENATE]] });
  const symbolsIn = (root: string) =>
    filingsIn(root)
      .flatMap((f) => f.trades.map((t) => t.symbol))
      .sort();

  async function afterDailyRun() {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await runDailyJob({ dataRoot: root, legislators, transport: deliver(a, b), clock });
    clock.set("2026-12-06T06:00:00Z");
    return { root, clock };
  }

  test("ein Trade, der im vollständigen Wochenabruf fehlt, verschwindet mit Meldung und kommt mit der nächsten Lieferung zurück", async () => {
    const { root, clock } = await afterDailyRun();
    const weekly = await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(a), clock });
    expect(weekly.abrufe.house).toMatchObject({ vollstaendig: true, zeitgrenze: "2025-12-06" });
    expect(symbolsIn(root)).toEqual(["AAA"]);
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.titel),
    ).toEqual(["Nicht mehr geliefert: 1 Trade von Erika Muster"]);

    clock.set("2026-12-07T06:00:00Z");
    await runDailyJob({ dataRoot: root, legislators, transport: deliver(a, b), clock });
    expect(symbolsIn(root)).toEqual(["AAA", "BBB"]);
    expect(readCopyIn(root).listProblems()).toEqual([]);
  });

  test("ein unvollständiger Wochenabruf entfernt nichts", async () => {
    const { root, clock } = await afterDailyRun();
    const weekly = await runWeeklyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        "house-latest": [[a], { status: 503, body: "Service Unavailable" }],
        "senate-latest": [[OLD_SENATE]],
      }),
      clock,
    });
    expect(weekly.abrufe.house?.vollstaendig).toBe(false);
    expect(symbolsIn(root)).toEqual(["AAA", "BBB"]);
  });

  describe("Abdeckung des Wochenabrufs", () => {
    // Absteigend nach Meldedatum wie bei FMP; zwei Trades teilen sich den Grenztag 2026-10-01.
    const sameDay = fakeTrade({ symbol: "TAG", disclosureDate: "2026-10-01" });
    const sameDayMissing = fakeTrade({ symbol: "TAG2", disclosureDate: "2026-10-01" });
    const older = fakeTrade({ symbol: "ALT", disclosureDate: "2026-06-01" });

    async function weeklyAfter(houseLatest: FakeDeliveries[string]) {
      const root = newRoot();
      const clock = createTestClock("2026-12-04T06:00:00Z");
      await runDailyJob({
        dataRoot: root,
        legislators,
        transport: deliver(a, b, sameDay, sameDayMissing, older),
        clock,
      });
      clock.set("2026-12-06T06:00:00Z");
      const transport = createFakeFmp({ "house-latest": houseLatest, "senate-latest": [[OLD_SENATE]] });
      const weekly = await runWeeklyJob({ dataRoot: root, legislators, transport, clock });
      const problems = readCopyIn(root)
        .listProblems()
        .map((p) => p.titel)
        .sort();
      return { weekly, symbols: symbolsIn(root), problems };
    }

    test("endet er vor der Zeitgrenze mit leerer Seite, entfernt er nur Trades nach dem ältesten gelieferten Meldedatum", async () => {
      const { weekly, symbols, problems } = await weeklyAfter([[a, sameDay]]); // Seite 1 ist leer
      expect(weekly.abrufe.house).toMatchObject({ vollstaendig: true, grund: "ende der daten" });
      expect(symbols).toEqual(["AAA", "ALT", "TAG", "TAG2"]); // nur BBB (2026-11-20) fehlt
      expect(problems).toEqual([
        "Abruf von house-latest endete vor der Zeitgrenze",
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
      ]);
    });

    test("fehlerhafte Zeilen mit lesbarem Meldedatum zählen für das älteste gelieferte", async () => {
      const bad = fakeTrade({ symbol: "KAPUTT", disclosureDate: "2026-09-01", amount: 5 });
      const { symbols, problems } = await weeklyAfter([[a, sameDay, bad]]);
      expect(symbols).toEqual(["AAA", "ALT", "TAG"]); // TAG2 (2026-10-01) liegt jetzt im abgedeckten Zeitraum
      expect(problems).toEqual([
        "Abruf von house-latest endete vor der Zeitgrenze",
        "Fehlerhafte Zeile von house-latest",
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
      ]);
    });

    test("erreicht er die Zeitgrenze, entfernt er jeden fehlenden Trade bis zu ihr", async () => {
      const { weekly, symbols, problems } = await weeklyAfter([[a, sameDay, OLD]]);
      expect(weekly.abrufe.house).toMatchObject({ grund: "zeitgrenze erreicht" });
      expect(symbols).toEqual(["AAA", "TAG"]);
      expect(problems).toEqual([
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
      ]);
    });

    test("ist er nicht nach Meldedatum sortiert, übernimmt und entfernt er nichts", async () => {
      const { weekly, symbols, problems } = await weeklyAfter([
        [a, sameDay],
        [older, b, OLD],
      ]);
      expect(weekly.abrufe.house).toMatchObject({ vollstaendig: false, grund: "unsortiert" });
      expect(symbols).toEqual(["AAA", "ALT", "BBB", "TAG", "TAG2"]);
      expect(problems).toEqual([]);
    });
  });

  test("fehlerhafte Zeilen im Wochenabruf schützen ihre PTR-Meldung, ohne lesbaren link alle", async () => {
    const { root, clock } = await afterDailyRun();
    const badSamePtr = { ...b, symbol: "BBB", disclosureDate: "kaputt" };
    await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(badSamePtr), clock });
    expect(symbolsIn(root)).toEqual(["BBB"]); // AAA fehlt ungeschützt, BBB schützt die fehlerhafte Zeile

    const other = await afterDailyRun();
    await runWeeklyJob({
      dataRoot: other.root,
      legislators,
      transport: deliver({ ...a, link: "" }),
      clock: other.clock,
    });
    expect(symbolsIn(other.root)).toEqual(["AAA", "BBB"]);
  });

  test("ein nicht mehr gelieferter Trade bleibt draußen, auch wenn spätere Wochenabrufe sein Meldedatum nicht mehr abdecken", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const early = fakeTrade({ symbol: "ALT", disclosureDate: "2025-03-01" }); // vor dem Wochenzeitraum
    const corrected = fakeTrade({ symbol: "KOR", disclosureDate: "2025-12-10" });
    await runDailyJob({ dataRoot: root, legislators, transport: deliver(a, corrected, early), clock });

    // FMP korrigiert den Betrag: neuer Trade, der alte fehlt im Wochenabruf.
    const fixed = { ...corrected, amount: "$15,001 - $50,000" };
    clock.set("2026-12-06T06:00:00Z");
    await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(a, fixed), clock });
    // Eine Woche später liegt sein Meldedatum vor der Zeitgrenze des Wochenabrufs.
    clock.set("2026-12-13T06:00:00Z");
    await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(a, fixed), clock });

    const trades = filingsIn(root).flatMap((f) => f.trades);
    expect(trades.map((t) => [t.symbol, t.original.amount]).sort()).toEqual([
      ["AAA", "$1,001 - $15,000"],
      ["ALT", "$1,001 - $15,000"],
      ["KOR", "$15,001 - $50,000"],
    ]);
    const [missing] = readCopyIn(root).listProblems();
    expect(missing?.zeitpunkt.startsWith("2026-12-06")).toBe(true);
  });

  test("Zeilen vor der Zeitgrenze, die auf der letzten Seite mitkommen, ändern den Bestand nicht", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const early = fakeTrade({ symbol: "ALT", disclosureDate: "2025-11-20" });
    await runDailyJob({ dataRoot: root, legislators, transport: deliver(a, early), clock });

    // FMP schreibt die Zeile um; der Wochenabruf reicht nur bis 2025-12-06 und könnte die alte nicht entfernen.
    const rewritten = { ...early, type: "Sale (Full)" };
    clock.set("2026-12-06T06:00:00Z");
    await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(a, rewritten), clock });

    expect(symbolsIn(root)).toEqual(["AAA", "ALT"]);
  });

  test("eine geänderte Zeile ist ein neuer Trade, der alte gilt als nicht mehr geliefert", async () => {
    const { root, clock } = await afterDailyRun();
    const changed = { ...b, amount: "$15,001 - $50,000" };
    await runWeeklyJob({ dataRoot: root, legislators, transport: deliver(a, changed), clock });

    const trades = filingsIn(root).flatMap((f) => f.trades);
    expect(trades.map((t) => [t.symbol, t.original.amount]).sort()).toEqual([
      ["AAA", "$1,001 - $15,000"],
      ["BBB", "$15,001 - $50,000"],
    ]);
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.titel),
    ).toEqual(["Nicht mehr geliefert: 1 Trade von Erika Muster"]);
  });

  test("schreibt die Quelle eine PTR-Meldung um, entsteht je Wochenabruf eine Meldung mit alter und neuer Zahl der Trades", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const link = "https://example.org/ptr/umgeschrieben.pdf";
    const [x, y, z] = ["XXX", "YYY", "ZZZ"].map((symbol) => fakeTrade({ symbol, link, type: "Sale" }));
    const old = [x, y, z] as Record<string, unknown>[];
    const run = (job: typeof runDailyJob, day: string, rows: Record<string, unknown>[]) => {
      clock.set(`${day}T06:00:00Z`);
      return job({ dataRoot: root, legislators, transport: deliver(a, ...rows), clock });
    };
    await run(runDailyJob, "2026-12-04", old);

    // Alle drei Zeilen neu geschrieben, eine kommt hinzu.
    const rewritten = [...old, fakeTrade({ symbol: "NEU", link })].map((t) => ({
      ...t,
      type: "Sale (Full)",
    }));
    const first = await run(runWeeklyJob, "2026-12-06", rewritten);
    const [problem, ...others] = readCopyIn(root).listProblems();
    expect(others).toEqual([]);
    expect(problem).toMatchObject({
      schluessel: `nicht-mehr-geliefert:${ptrId(link)}:${first.lauf}`,
      titel: "Nicht mehr geliefert: 3 Trades von Erika Muster",
    });
    expect(problem?.text).toContain("Entfernte Trades: 3, jetzt vorhanden: 4");
    expect(problem?.text).toContain(link);
    for (const [i, trade] of old.entries())
      expect(problem?.text.split("\n").filter((line) => line.startsWith("•"))[i]).toMatch(
        new RegExp(
          `${trade.symbol}.*Verkauf.*2026-11-02.*2026-11-20.*${tradeId("house", trade as { link: string }, 1)}`,
        ),
      );

    // Der Schlüssel bleibt bei jedem Neubau; der nächste Wochenabruf mit Änderungen ergibt eine eigene Meldung.
    const second = await run(runWeeklyJob, "2026-12-13", rewritten.slice(1));
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => [p.schluessel, p.titel])
        .sort(),
    ).toEqual([
      [problem?.schluessel, "Nicht mehr geliefert: 3 Trades von Erika Muster"],
      [
        `nicht-mehr-geliefert:${ptrId(link)}:${second.lauf}`,
        "Nicht mehr geliefert: 1 Trade von Erika Muster",
      ],
    ]);
  });

  test("der Wochenjob läuft nach dem Tagesjob, sonntags oder 7 Tage nach dem letzten erfolgreichen", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-06T06:00:00Z"); // Sonntag
    const run = async () =>
      (await runScheduledJobs({ dataRoot: root, legislators, transport: deliver(a), clock })).map(
        (e) => e.art,
      );

    expect(await run()).toEqual(["taeglich", "woechentlich"]);
    clock.set("2026-12-07T06:00:00Z");
    expect(await run()).toEqual(["taeglich"]);
    clock.set("2026-12-14T06:00:00Z"); // Montag; der Sonntag fiel aus, der letzte Wochenlauf ist 8 Tage alt
    expect(await run()).toEqual(["taeglich", "woechentlich"]);
  });
});

describe("Trade-Abrufe ohne Antwort", () => {
  const trade = fakeTrade({ symbol: "AAA" });
  const online: FakeDeliveries = {
    "house-latest": [[trade, OLD]],
    "senate-latest": [[OLD_SENATE]],
    "historical-price-eod/full": (params) =>
      fakePriceRows(params.symbol as string, params.from as string, "2026-12-03"),
    profile: (params) => [fakeProfileRow(params.symbol as string)],
  };
  const noAnswer = () => ({ status: 0, body: "TypeError" });
  const endpoints = (fmp: { calls: string[] }) => new Set(fmp.calls.map((c) => c.split("?")[0]));
  const incomplete = ["Abruf von house-latest unvollständig", "Abruf von senate-latest unvollständig"];

  /** Bestand aus Tages- und Wochenjob mit Netz, danach ein Tag später. */
  async function afterOnlineRuns() {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const context = { dataRoot: root, legislators, transport: createFakeFmp(online), clock };
    await runDailyJob(context);
    await runWeeklyJob(context);
    clock.set("2026-12-05T06:00:00Z");
    return { root, clock };
  }

  test.each([
    { job: "Tagesjob", run: runDailyJob },
    { job: "Wochenjob", run: runWeeklyJob },
  ])(
    "antwortet die Quelle beiden Kammern nicht, holt der $job nichts weiter von ihr und baut aus dem Bestand",
    async ({ run }) => {
      const { root, clock } = await afterOnlineRuns();
      const fmp = createFakeFmp({
        "house-latest": noAnswer,
        "senate-latest": noAnswer,
        "symbol-change": noAnswer,
        "historical-price-eod/full": noAnswer,
        profile: noAnswer,
        "sec-profile": noAnswer,
      });
      const entry = await run({ dataRoot: root, legislators, transport: fmp, clock });

      expect(endpoints(fmp)).toEqual(new Set(["house-latest", "senate-latest"]));
      expect(entry.abrufe.house).toMatchObject({ vollstaendig: false, grund: "keine antwort" });
      expect(entry.meldungen.map((m) => m.titel)).toEqual(incomplete);
      expect(entry.lesekopie).toBe("neu gebaut");
      const copy = readCopyIn(root);
      expect(filingsIn(root).map((f) => f.link)).toEqual([trade.link]);
      expect(copy.prices("AAA").at(-1)?.date).toBe("2026-12-03");
      expect(copy.classification("AAA")).toHaveLength(1);
    },
  );

  test.each([
    { fall: "eine Kammer Antwort bekommt", senate: [[OLD_SENATE]] as FakePage[] },
    { fall: "eine Kammer mit HTTP-Fehler scheitert", senate: [{ status: 503, body: "" }] as FakePage[] },
  ])("Kurse kommen weiter, wenn nur $fall", async ({ senate }) => {
    const { root, clock } = await afterOnlineRuns();
    const fmp = createFakeFmp({ ...online, "house-latest": noAnswer, "senate-latest": senate });
    await runDailyJob({ dataRoot: root, legislators, transport: fmp, clock });
    expect(endpoints(fmp)).toContain("historical-price-eod/full");
  });

  test("fällt das Netz erst während des Abrufs weg, gilt das ebenso; eine einzelne Seite ohne Antwort nicht", async () => {
    const pages = [[trade], noAnswer()];
    const { root, clock } = await afterOnlineRuns();
    // Seite 0 kommt an, danach weder Seite 1 noch der Prüfabruf.
    const lost = createFakeFmp({
      ...online,
      "house-latest": (_params, call) => (call === 0 ? [trade] : noAnswer()),
      "senate-latest": noAnswer,
    });
    await runDailyJob({ dataRoot: root, legislators, transport: lost, clock });
    expect(endpoints(lost)).toEqual(new Set(["house-latest", "senate-latest"]));

    clock.set("2026-12-06T06:00:00Z");
    // Seite 1 kommt nicht an, der Prüfabruf danach schon: Die Quelle antwortet.
    const blip = createFakeFmp({ ...online, "house-latest": pages, "senate-latest": pages });
    const entry = await runDailyJob({ dataRoot: root, legislators, transport: blip, clock });
    expect(entry.abrufe.house).toMatchObject({ grund: "seite fehlgeschlagen" });
    expect(endpoints(blip)).toContain("historical-price-eod/full");
  });
});

describe("Quelle je Teil", () => {
  const deliveries: FakeDeliveries = {
    "house-latest": [[fakeTrade(), OLD]],
    "senate-latest": [[OLD_SENATE]],
  };

  test("der Wochenjob ist fällig, wenn Kongress- oder Sektor-Quelle von der des letzten erfolgreichen Wochenlaufs abweicht", () => {
    // Erfolgreicher Wochenlauf vom Montag, vor der Auswahl der Quellen (zählt als FMP und congress-legislators).
    const weekly: JobRunEntry = {
      typ: "joblauf",
      lauf: "w",
      art: "woechentlich",
      beginn: "2026-12-07T06:00:00.000Z",
      ende: "2026-12-07T06:10:00.000Z",
      abrufe: { house: { vollstaendig: true, zeitgrenze: "2025-01-01", grund: "zeitgrenze erreicht" } },
      profile: { quellstaende: 1 },
      lesekopie: "neu gebaut",
      meldungen: [],
    };
    const tuesday = new Date("2026-12-08T06:00:00Z");
    const current = { ...SOURCES_BEFORE_SELECTION };
    expect(jobs.weeklyJobDue([weekly], tuesday, current)).toBe(false);
    expect(jobs.weeklyJobDue([weekly], tuesday, { ...current, trades: "erfunden", kurse: "erfunden" })).toBe(
      false,
    );
    expect(jobs.weeklyJobDue([weekly], tuesday, { ...current, kongress: "erfunden" })).toBe(true);
    expect(jobs.weeklyJobDue([weekly], tuesday, { ...current, sektor: "erfunden" })).toBe(true);
    // Nach dem erfolgreichen Wochenlauf mit der neuen Quelle ist er nicht mehr fällig.
    const switched = { ...current, kongress: "erfunden" };
    const after = { ...weekly, lauf: "w2", ende: "2026-12-08T06:10:00.000Z", quellen: switched };
    expect(jobs.weeklyJobDue([weekly, after], new Date("2026-12-09T06:00:00Z"), switched)).toBe(false);
  });

  test("ohne Einstellung gelten FMP und congress-legislators, der Job-Status nennt sie je Teil", async () => {
    const root = newRoot();
    const entry = await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp(deliveries),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });
    expect(entry.quellen).toEqual({
      trades: "fmp",
      kurse: "fmp",
      sektor: "fmp",
      kongress: "congress-legislators",
    });
    expect(readJobStatus(dataLayout(root).jobStatus).at(-1)).toMatchObject({ quellen: entry.quellen });
    expect(tradeIdsIn(root)).toHaveLength(1);
  });

  test("eine unbekannte Quelle oder eine, die den Teil nicht bedient, bricht vor dem ersten Abruf ab", async () => {
    const root = newRoot();
    const fmp = createFakeFmp(deliveries);
    const entries = await jobs.runScheduledJobs({
      ...withSources({
        dataRoot: root,
        legislators,
        transport: fmp,
        clock: createTestClock("2026-12-06T06:00:00Z"), // Sonntag: der Wochenjob wäre fällig
      }),
      auswahl: { trades: "quiver", kongress: "fmp", kurse: "" },
    });

    expect(fmp.calls).toEqual([]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ lesekopie: "fehlgeschlagen", abgebrochen: "vor dem ersten Abruf" });
    expect(entries[0]?.meldungen.map((m) => [m.schluessel.replace(/:[^:]+:/, ":<lauf>:"), m.titel])).toEqual([
      ["quelle-ungueltig:<lauf>:trades", "Ungültige Quelle für Trades: „quiver“"],
      ["quelle-ungueltig:<lauf>:kongress", "Ungültige Quelle für Kongress: „fmp“"],
    ]);
    expect(entries[0]?.meldungen[1]?.text).toContain("bedient den Teil Kongress nicht");
    expect(createReadCopySource(dataLayout(root).readCopy).current().state).toBe("missing");
    expect(readJobStatus(dataLayout(root).jobStatus)).toEqual(entries);
  });

  test("fehlt der Zugang einer gewählten Quelle, bricht der Job mit Meldung ab, ohne etwas abzurufen", async () => {
    const root = newRoot();
    const entry = await jobs.runDailyJob({
      dataRoot: root,
      clock: createTestClock("2026-12-04T06:00:00Z"),
      quellen: createSourceRegistry({
        fmp: () => {
          throw new Error("CT_FMP_KEY_FILE fehlt");
        },
        legislators,
      }),
    });
    expect(entry).toMatchObject({ lesekopie: "fehlgeschlagen", abgebrochen: "vor dem ersten Abruf" });
    expect(entry.meldungen[0]?.text).toContain(
      "Zugang zu FMP fehlt (FMP-Key (CT_FMP_KEY_FILE)): CT_FMP_KEY_FILE fehlt",
    );
  });
});

describe("Daten-Repo", () => {
  /** Ein leeres Bare-Repo als Remote des Daten-Repos. */
  function newRemote() {
    const remote = mkdtempSync(join(tmpdir(), "ct-daten-remote-"));
    git(remote, "init", "--quiet", "--bare", "--initial-branch=main");
    return remote;
  }
  const git = (dir: string, ...args: string[]) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=Test", "-c", "user.email=test@example.org", ...args], {
      encoding: "utf8",
    });
  /** Ein frischer Klon des Remotes, so wie ihn ein anderer Rechner sähe. */
  function cloneOf(remote: string) {
    const dir = mkdtempSync(join(tmpdir(), "ct-daten-klon-"));
    execFileSync("git", ["clone", "--quiet", remote, dir]);
    return dir;
  }
  const commitsTouching = (remote: string, path: string) =>
    git(remote, "log", "--format=%H", "main", "--", path).split("\n").filter(Boolean).length;
  const rejectPushes = (remote: string, reject: boolean) =>
    reject
      ? writeFileSync(join(remote, "hooks/pre-receive"), "#!/bin/sh\necho abgelehnt >&2\nexit 1\n", {
          mode: 0o755,
        })
      : rmSync(join(remote, "hooks/pre-receive"));

  const deliveries: FakeDeliveries = {
    "house-latest": [[fakeTrade(), OLD]],
    "senate-latest": [[OLD_SENATE]],
  };
  const job = (root: string, remote: string, clock: ReturnType<typeof createTestClock>) =>
    runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp(deliveries),
      clock,
      dataRepo: { remote },
    });

  test("committet und pusht Rohdaten und eine lesbare Sicherung der Nutzerdaten, ohne Lesekopie", async () => {
    const root = mkdtempSync(join(tmpdir(), "ct-job-"));
    const remote = newRemote();
    openUserData(dataLayout(root).userData).write("ich", "gelesen", ["ptr:a", "meldung:b"], "2026-12-03");

    const entry = await job(root, remote, createTestClock("2026-12-04T06:00:00Z"));

    expect(entry.meldungen).toEqual([]);
    const clone = cloneOf(remote);
    expect(readdirSync(clone).filter((name) => name !== ".git")).toEqual(["nutzerdaten", "rohdaten"]);
    const backup = openUserData(join(clone, "nutzerdaten/nutzerdaten.sqlite"));
    expect(backup.entries("ich", "gelesen").map((e) => e.key)).toEqual(["meldung:b", "ptr:a"]);
  });

  test("committet die Sicherung der Nutzerdaten nur, wenn sie sich inhaltlich geändert hat", async () => {
    const root = mkdtempSync(join(tmpdir(), "ct-job-"));
    const remote = newRemote();
    const userData = openUserData(dataLayout(root).userData);
    userData.write("ich", "gelesen", ["ptr:a"], "2026-12-03");
    const clock = createTestClock("2026-12-04T06:00:00Z");

    await job(root, remote, clock);
    // Hin und zurück: gleicher Inhalt wie vorher.
    userData.write("ich", "gelesen", ["ptr:b"], "2026-12-04");
    userData.write("ich", "gelesen", ["ptr:b"], null);
    clock.set("2026-12-05T06:00:00Z");
    await job(root, remote, clock);
    expect(commitsTouching(remote, "rohdaten")).toBe(2);
    expect(commitsTouching(remote, "nutzerdaten")).toBe(1);

    userData.write("ich", "filter", ["Senat"], "{}");
    clock.set("2026-12-06T06:00:00Z");
    await job(root, remote, clock);
    expect(commitsTouching(remote, "nutzerdaten")).toBe(2);
  });

  test("gescheiterter Push: Lesekopie ist veröffentlicht, Meldung im Job-Status, der nächste Lauf pusht nach", async () => {
    const root = mkdtempSync(join(tmpdir(), "ct-job-"));
    const remote = newRemote();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await job(root, remote, clock);

    rejectPushes(remote, true);
    clock.set("2026-12-05T06:00:00Z");
    const failed = await job(root, remote, clock);

    expect(failed.lesekopie).toBe("neu gebaut");
    expect(failed.meldungen).toEqual([
      expect.objectContaining({
        schluessel: `push-gescheitert:${failed.lauf}`,
        titel: "Push ins Daten-Repo gescheitert",
        text: expect.stringContaining("abgelehnt"),
      }),
    ]);
    expect(readCopyIn(root).builtAt).toMatch(/^2026-12-05T/);
    expect(commitsTouching(remote, "rohdaten")).toBe(1);

    rejectPushes(remote, false);
    clock.set("2026-12-06T06:00:00Z");
    expect((await job(root, remote, clock)).meldungen).toEqual([]);
    expect(readdirSync(join(cloneOf(remote), "rohdaten/fmp/2026"))).toHaveLength(3);
  });

  test("holt vor dem Lauf Änderungen von Hand und pusht danach darauf aufbauend", async () => {
    const root = mkdtempSync(join(tmpdir(), "ct-job-"));
    const remote = newRemote();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await job(root, remote, clock);

    const elsewhere = cloneOf(remote);
    writeFileSync(join(elsewhere, "korrektur.json"), "[]\n");
    git(elsewhere, "add", "-A");
    git(elsewhere, "commit", "--quiet", "-m", "Korrektur von Hand");
    git(elsewhere, "push", "--quiet");

    clock.set("2026-12-05T06:00:00Z");
    expect((await job(root, remote, clock)).meldungen).toEqual([]);
    expect(readFileSync(join(dataLayout(root).dataRepo, "korrektur.json"), "utf8")).toBe("[]\n");
    expect(commitsTouching(remote, "korrektur.json")).toBe(1);
    expect(commitsTouching(remote, "rohdaten")).toBe(2);
  });
});

describe("Kurse", () => {
  const PRICES = "historical-price-eod/full";
  const trade = fakeTrade({ symbol: "ACME" });
  const trades = {
    "house-latest": [[trade, fakeTrade({ symbol: "" }), OLD]],
    "senate-latest": [[OLD_SENATE]],
  };
  /** Kursabrufe als `symbol ab from`, in Abrufreihenfolge. */
  const priceCalls = (fmp: { calls: string[] }) =>
    fmp.calls
      .filter((call) => call.startsWith(`${PRICES}?`))
      .map((call) => {
        const params = new URLSearchParams(call.slice(PRICES.length + 1));
        return `${params.get("symbol")} ab ${params.get("from")}`;
      });
  const closes = (root: string, symbol: string) =>
    Object.fromEntries(
      readCopyIn(root)
        .prices(symbol)
        .map((p) => [p.date, p.close]),
    );
  /** Kurse je Symbol bis `to`; `close` bestimmt den Schlusskurs je Tag. */
  const pricesUntil =
    (to: string, close: (symbol: string, day: string) => number = () => 100) =>
    (params: Readonly<Record<string, string>>) =>
      fakePriceRows(String(params.symbol), String(params.from), to, (day) =>
        close(String(params.symbol), day),
      );

  test("erstes Nachladen ab 2025-01-01 für jedes Symbol und ^GSPC, danach ab dem letzten Kurstag minus 7 Tage", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const first = createFakeFmp({ ...trades, [PRICES]: pricesUntil("2026-12-03") });
    await runDailyJob({ dataRoot: root, legislators, transport: first, clock });

    expect(priceCalls(first).sort()).toEqual(["ACME ab 2025-01-01", "^GSPC ab 2025-01-01"]);
    expect(closes(root, "ACME")).toMatchObject({ "2025-01-02": 100, "2026-12-03": 100 });
    expect(readCopyIn(root).prices("^GSPC").at(-1)).toEqual({ date: "2026-12-03", close: 100 });

    clock.set("2026-12-07T06:00:00Z");
    const next = createFakeFmp({
      ...trades,
      [PRICES]: pricesUntil("2026-12-04", (_s, day) => (day === "2026-12-04" ? 104 : 100)),
    });
    await runDailyJob({ dataRoot: root, legislators, transport: next, clock });

    expect(priceCalls(next).sort()).toEqual(["ACME ab 2026-11-26", "^GSPC ab 2026-11-26"]);
    expect(closes(root, "ACME")).toMatchObject({ "2025-01-02": 100, "2026-12-03": 100, "2026-12-04": 104 });
  });

  test("weicht ein Kurs im Überlappungsfenster ab, lädt derselbe Lauf die ganze Reihe neu", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({ ...trades, [PRICES]: pricesUntil("2026-12-03", () => 100) }),
      clock,
    });

    clock.set("2026-12-05T06:00:00Z");
    // Split 2:1 bei ACME: FMP rechnet die bereinigte Reihe rückwirkend neu.
    const split = createFakeFmp({
      ...trades,
      [PRICES]: pricesUntil("2026-12-04", (symbol) => (symbol === "ACME" ? 50 : 100)),
    });
    await runDailyJob({ dataRoot: root, legislators, transport: split, clock });

    expect(priceCalls(split)).toEqual(["ACME ab 2026-11-26", "ACME ab 2025-01-01", "^GSPC ab 2026-11-26"]);
    expect(new Set(Object.values(closes(root, "ACME")))).toEqual(new Set([50]));
    expect(closes(root, "ACME")["2026-12-04"]).toBe(50);
  });

  test("scheitert der Vollabruf nach einer Abweichung, bleibt die bisherige Reihe, der nächste Lauf lädt neu", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({ ...trades, [PRICES]: pricesUntil("2026-12-03", () => 100) }),
      clock,
    });

    clock.set("2026-12-05T06:00:00Z");
    const failing = createFakeFmp({
      ...trades,
      [PRICES]: (params) =>
        params.from === "2025-01-01"
          ? { status: 500, body: "Internal Server Error" }
          : pricesUntil("2026-12-04", () => 50)(params),
    });
    const entry = await runDailyJob({ dataRoot: root, legislators, transport: failing, clock });

    expect(priceCalls(failing).filter((c) => c === "ACME ab 2025-01-01")).toHaveLength(5); // mit Backoff
    expect(new Set(Object.values(closes(root, "ACME")))).toEqual(new Set([100])); // keine gemischte Reihe
    expect(closes(root, "ACME")["2026-12-04"]).toBeUndefined();
    expect(entry.meldungen).toEqual([]); // fehlende Kurse erzeugen keine Meldung

    clock.set("2026-12-06T06:00:00Z");
    const recovered = createFakeFmp({ ...trades, [PRICES]: pricesUntil("2026-12-05", () => 50) });
    await runDailyJob({ dataRoot: root, legislators, transport: recovered, clock });

    expect(priceCalls(recovered)).toContain("ACME ab 2025-01-01");
    expect(closes(root, "ACME")).toMatchObject({ "2025-01-02": 50, "2026-12-04": 50 });
  });

  test("Tickerwechsel gelten nur vor ihrem Datum, über Ketten; die Liste kommt einmal mit limit", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    // OLDCO → MIDCO → NEWCO; OLDCO wird nach dem ersten Wechsel neu vergeben.
    const changes = [
      { date: "2026-06-01", companyName: "Newco Inc", oldSymbol: "MIDCO", newSymbol: "NEWCO" },
      { date: "2026-03-02", companyName: "Midco Inc", oldSymbol: "OLDCO", newSymbol: "MIDCO" },
    ];
    const deliver = (symbolChange: (params: Readonly<Record<string, string>>) => FakePage) =>
      createFakeFmp({
        "house-latest": [
          [
            fakeTrade({ symbol: "OLDCO", transactionDate: "2026-03-01" }), // vor dem Wechsel
            fakeTrade({ symbol: "OLDCO", transactionDate: "2026-03-02" }), // am Wechsel: neuer Inhaber
            fakeTrade({ symbol: "MIDCO", transactionDate: "2026-05-29" }),
            OLD,
          ],
        ],
        "senate-latest": [[OLD_SENATE]],
        "symbol-change": symbolChange,
        [PRICES]: pricesUntil("2026-12-03", (symbol) => (symbol === "NEWCO" ? 42 : 1)),
      });
    const symbolChangeCalls = (fmp: { calls: string[] }) =>
      fmp.calls.filter((c) => c.startsWith("symbol-change?"));

    // Der erste Abruf mit limit scheitert: Der nächste Lauf versucht es wieder mit limit.
    const failed = deliver(() => ({ status: 500, body: "Internal Server Error" }));
    await runDailyJob({ dataRoot: root, legislators, transport: failed, clock });
    // Derselbe Lauf holt danach wie üblich ohne Parameter (hier scheitert auch das).
    expect(new Set(symbolChangeCalls(failed))).toEqual(
      new Set(["symbol-change?limit=2000", "symbol-change?"]),
    );

    clock.set("2026-12-05T06:00:00Z");
    const first = deliver(() => changes);
    await runDailyJob({ dataRoot: root, legislators, transport: first, clock });
    expect(symbolChangeCalls(first)).toEqual(["symbol-change?limit=2000"]);
    expect(priceCalls(first).sort()).toEqual([
      "NEWCO ab 2025-01-01",
      "OLDCO ab 2026-11-26",
      "^GSPC ab 2026-11-26",
    ]);

    const readCopy = readCopyIn(root);
    expect(readCopy.resolveSymbol("OLDCO", "2026-03-01")).toBe("NEWCO");
    expect(readCopy.resolveSymbol("OLDCO", "2026-03-02")).toBe("OLDCO");
    expect(readCopy.resolveSymbol("MIDCO", "2026-05-29")).toBe("NEWCO");
    expect(closes(root, "NEWCO")["2026-12-03"]).toBe(42);

    clock.set("2026-12-06T06:00:00Z");
    const next = deliver(() => []);
    await runDailyJob({ dataRoot: root, legislators, transport: next, clock });
    expect(symbolChangeCalls(next)).toEqual(["symbol-change?"]);
    // Die Wechsel aus früheren Läufen gelten weiter; das in Lauf 1 abgerufene MIDCO bleibt bei NEWCO.
    expect(priceCalls(next).sort()).toEqual([
      "NEWCO ab 2026-11-26",
      "OLDCO ab 2026-11-26",
      "^GSPC ab 2026-11-26",
    ]);
  });

  test("nach einem Inhaberwechsel lädt der Tagesjob das alte Symbol ganz neu, ohne Kurse fallen die alten weg", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-05-28T06:00:00Z");
    const before = [
      fakeTrade({ symbol: "FREI", transactionDate: "2026-05-04" }),
      fakeTrade({ symbol: "WIEDER", transactionDate: "2026-05-04" }),
    ];
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        "house-latest": [[...before, OLD]],
        "senate-latest": [[OLD_SENATE]],
        [PRICES]: pricesUntil("2026-05-27", () => 7),
      }),
      clock,
    });
    expect(closes(root, "WIEDER")["2026-05-27"]).toBe(7);

    // FREI wird zu FREI2 und bleibt frei, WIEDER wird zu WIEDER2 und am 2026-06-03 neu vergeben.
    // Mitglieder melden beide alten Symbole nach dem Wechsel weiter.
    const afterChange = (prices: (params: Readonly<Record<string, string>>) => FakePage) =>
      createFakeFmp({
        "house-latest": [
          [
            ...before,
            fakeTrade({ symbol: "FREI", transactionDate: "2026-06-05" }),
            fakeTrade({ symbol: "WIEDER", transactionDate: "2026-06-05" }),
            OLD,
          ],
        ],
        "senate-latest": [[OLD_SENATE]],
        "symbol-change": [
          [
            { date: "2026-06-01", companyName: "Frei Inc", oldSymbol: "FREI", newSymbol: "FREI2" },
            { date: "2026-06-01", companyName: "Wieder Inc", oldSymbol: "WIEDER", newSymbol: "WIEDER2" },
          ],
        ],
        [PRICES]: prices,
      });

    // Scheitert das Neuladen (Fehler, unerwartetes Format), bleibt alles; der nächste Lauf lädt neu.
    clock.set("2026-06-09T06:00:00Z");
    const failed = afterChange((params) =>
      params.symbol === "FREI"
        ? { status: 500, body: "Internal Server Error" }
        : params.symbol === "WIEDER"
          ? { status: 200, body: "{}" }
          : pricesUntil("2026-06-08")(params),
    );
    await runDailyJob({ dataRoot: root, legislators, transport: failed, clock });
    expect(priceCalls(failed)).toEqual(
      expect.arrayContaining(["FREI ab 2025-01-01", "WIEDER ab 2025-01-01"]),
    );
    expect(closes(root, "FREI")["2026-05-27"]).toBe(7);
    expect(closes(root, "WIEDER")["2026-05-27"]).toBe(7);

    clock.set("2026-06-10T06:00:00Z");
    const after = afterChange((params) =>
      params.symbol === "FREI"
        ? []
        : params.symbol === "WIEDER"
          ? fakePriceRows("WIEDER", "2026-06-03", "2026-06-09", () => 20)
          : pricesUntil("2026-06-09")(params),
    );
    await runDailyJob({ dataRoot: root, legislators, transport: after, clock });

    expect(priceCalls(after)).toEqual(expect.arrayContaining(["FREI ab 2025-01-01", "WIEDER ab 2025-01-01"]));
    expect(closes(root, "FREI")).toEqual({});
    expect(new Set(Object.values(closes(root, "WIEDER")))).toEqual(new Set([20]));

    // Nach dem Vollabruf schreibt der Tagesjob wieder fort.
    clock.set("2026-06-11T06:00:00Z");
    const next = afterChange(pricesUntil("2026-06-10", () => 20));
    await runDailyJob({ dataRoot: root, legislators, transport: next, clock });
    expect(priceCalls(next)).toContain("WIEDER ab 2026-06-02");

    // Ein späterer leerer Vollabruf des neuen Inhabers ersetzt nichts (Regel aus #30).
    clock.set("2026-06-12T06:00:00Z");
    const deviating = afterChange((params) =>
      params.symbol === "WIEDER"
        ? params.from === "2025-01-01"
          ? []
          : fakePriceRows("WIEDER", String(params.from), "2026-06-11", () => 99)
        : pricesUntil("2026-06-11")(params),
    );
    await runDailyJob({ dataRoot: root, legislators, transport: deviating, clock });
    expect(priceCalls(deviating)).toContain("WIEDER ab 2025-01-01");
    const daily = { frei: closes(root, "FREI"), wieder: closes(root, "WIEDER") };
    expect(daily.wieder["2026-06-10"]).toBe(20);

    // Der Neubau aus den Rohdaten (Wochenjob ruft keine Kurse ab) ergibt dieselben Reihen.
    clock.set("2026-06-14T06:00:00Z");
    await runWeeklyJob({ dataRoot: root, legislators, transport: afterChange(() => []), clock });
    expect({ frei: closes(root, "FREI"), wieder: closes(root, "WIEDER") }).toEqual(daily);
  });

  test("fehlt einem Tickerwechsel das Datum, gilt er nicht und erscheint auf „Meldungen“", async () => {
    const root = newRoot();
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        ...trades,
        "symbol-change": [[{ companyName: "Newco Inc", oldSymbol: "ACME", newSymbol: "NEWCO" }]],
        [PRICES]: pricesUntil("2026-12-03"),
      }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });
    expect(readCopyIn(root).resolveSymbol("ACME", "2026-11-02")).toBe("ACME");
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.schluessel),
    ).toContainEqual(expect.stringMatching(/^fehlerhafte-zeile:symbol-change:/));
  });

  test("ein delistetes Wertpapier behält seine Kurse, ohne Meldung", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    const delisted = (to: string) =>
      createFakeFmp({
        ...trades,
        [PRICES]: (params) =>
          params.symbol === "ACME"
            ? fakePriceRows("ACME", params.from ?? "", "2026-06-30")
            : pricesUntil(to)(params),
      });
    await runDailyJob({ dataRoot: root, legislators, transport: delisted("2026-12-03"), clock });

    clock.set("2026-12-05T06:00:00Z");
    const next = delisted("2026-12-04");
    const entry = await runDailyJob({ dataRoot: root, legislators, transport: next, clock });

    expect(priceCalls(next).sort()).toEqual(["ACME ab 2026-06-23", "^GSPC ab 2026-11-26"]);
    expect(readCopyIn(root).prices("ACME").at(-1)).toEqual({ date: "2026-06-30", close: 100 });
    expect(entry.meldungen).toEqual([]);
  });

  test("kein Symbol fällt wieder heraus, auch wenn sein Trade nicht mehr geliefert wird", async () => {
    const root = newRoot();
    const clock = createTestClock("2026-12-04T06:00:00Z");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({ ...trades, [PRICES]: pricesUntil("2026-12-03") }),
      clock,
    });
    clock.set("2026-12-06T06:00:00Z"); // Sonntag: Wochenabruf ohne den ACME-Trade
    const withoutAcme = { "house-latest": [[OLD]], "senate-latest": [[OLD_SENATE]] };
    await runWeeklyJob({ dataRoot: root, legislators, transport: createFakeFmp(withoutAcme), clock });
    expect(tradeIdsIn(root)).toEqual([]);

    clock.set("2026-12-07T06:00:00Z");
    const fmp = createFakeFmp({ ...withoutAcme, [PRICES]: pricesUntil("2026-12-04") });
    await runDailyJob({ dataRoot: root, legislators, transport: fmp, clock });
    expect(priceCalls(fmp).sort()).toEqual(["ACME ab 2026-11-26", "^GSPC ab 2026-11-26"]);
  });

  test("fehlerhafte Kurszeilen und neue Felder erscheinen auf „Meldungen“, gültige Kurse bleiben", async () => {
    const root = newRoot();
    const rows = fakePriceRows("ACME", "2026-12-01", "2026-12-03");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: createFakeFmp({
        ...trades,
        [PRICES]: (params) =>
          params.symbol === "ACME"
            ? [{ ...rows[0], erfundenesFeld: 1 }, { ...rows[1], close: "teuer" }, rows[2] ?? {}]
            : params.symbol === "^GSPC"
              ? { status: 200, body: '{"Error Message": "erfunden"}' }
              : [],
      }),
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });

    expect(Object.keys(closes(root, "ACME"))).toEqual(["2026-12-01", "2026-12-03"]);
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.schluessel.replace(/:[0-9a-f]{16}$/, "")),
    ).toEqual(
      expect.arrayContaining([
        `neues-feld:${PRICES}:erfundenesFeld`,
        `fehlerhafte-zeile:${PRICES}`,
        `unerwartetes-format:${PRICES}`,
      ]),
    );
  });
});

describe("Klassifikation", () => {
  const trades = {
    "house-latest": [
      [fakeTrade({ symbol: "ACME" }), fakeTrade({ symbol: "OLDCO", transactionDate: "2026-05-04" }), OLD],
    ],
    "senate-latest": [[OLD_SENATE]],
    "symbol-change": [
      [{ date: "2026-06-01", companyName: "Newco Inc", oldSymbol: "OLDCO", newSymbol: "NEWCO" }],
    ],
  };
  /** Abgerufene Symbole je Endpunkt, sortiert. */
  const fetched = (fmp: { calls: string[] }, endpoint: string) =>
    fmp.calls
      .filter((call) => call.startsWith(`${endpoint}?`))
      .map((call) => new URLSearchParams(call.slice(endpoint.length + 1)).get("symbol"))
      .sort();
  const sectorsOf = (root: string, symbol: string) =>
    readCopyIn(root)
      .classification(symbol)
      .map((c) => `${c.seit.slice(0, 10)} ${c.wert.sector} ${c.wert.sicCode}`);
  const deliver = (sector: (symbol: string) => string, sicCode = "1111") =>
    createFakeFmp({
      ...trades,
      profile: ({ symbol = "" }) => [fakeProfileRow(symbol, { sector: sector(symbol) })],
      "sec-profile": ({ symbol = "" }) => [fakeSecProfileRow(symbol, { sicCode })],
    });

  /** Tagesjob (Kurse, Tickerwechsel), danach der Wochenjob mit den gegebenen Lieferungen. */
  async function weeklyRun(root: string, at: string, fmp: ReturnType<typeof createFakeFmp>) {
    const clock = createTestClock(at);
    return runScheduledJobs({ dataRoot: root, legislators, transport: fmp, clock });
  }

  test("der Wochenjob holt profile und sec-profile für jedes Symbol nach Tickerwechsel, der Tagesjob nicht", async () => {
    const root = newRoot();
    const daily = deliver(() => "Technology");
    await runDailyJob({
      dataRoot: root,
      legislators,
      transport: daily,
      clock: createTestClock("2026-12-04T06:00:00Z"),
    });
    expect(fetched(daily, "profile")).toEqual([]);

    const fmp = deliver(() => "Technology");
    await weeklyRun(root, "2026-12-06T06:00:00Z", fmp);
    expect(fetched(fmp, "profile")).toEqual(["ACME", "NEWCO"]);
    expect(fetched(fmp, "sec-profile")).toEqual(["ACME", "NEWCO"]);
    const [first] = readCopyIn(root).classification("NEWCO");
    expect(first?.wert).toEqual({
      sector: "Technology",
      industry: "Erfundene Industrie",
      sicCode: "1111",
      sicDescription: "Erfundene SIC-Beschreibung",
      isEtf: false,
      isFund: false,
      isAdr: false,
      isActivelyTrading: true,
      cik: "0000000001",
      cusip: "000000001",
      isin: "US0000000001",
    });
  });

  test("vom alten Symbol gelten nur Stände vor dem Tickerwechsel, ein neu vergebenes beginnt am Wechsel", async () => {
    const root = newRoot();
    const sectors: Record<string, string> = { OLDCO: "Energy", NEWCO: "Technology", ACME: "Technology" };
    await weeklyRun(
      root,
      "2026-05-31T06:00:00Z",
      createFakeFmp({
        ...trades,
        "symbol-change": [[]],
        profile: ({ symbol = "" }) => [fakeProfileRow(symbol, { sector: sectors[symbol] ?? "" })],
        "sec-profile": ({ symbol = "" }) => [fakeSecProfileRow(symbol)],
      }),
    );
    expect(sectorsOf(root, "OLDCO")).toEqual(["2026-05-31 Energy 0000"]);

    // Nach dem Wechsel am 2026-06-01 gehört OLDCO einem anderen Wertpapier.
    sectors.OLDCO = "Health Care";
    await weeklyRun(
      root,
      "2026-06-07T06:00:00Z",
      createFakeFmp({
        ...trades,
        // Vor den älteren Meldungen, wie FMP nach Meldedatum absteigend liefert.
        "house-latest": [
          [
            fakeTrade({ symbol: "OLDCO", transactionDate: "2026-06-02" }),
            ...(trades["house-latest"][0] ?? []),
          ],
        ],
        profile: ({ symbol = "" }) => [fakeProfileRow(symbol, { sector: sectors[symbol] ?? "" })],
        "sec-profile": ({ symbol = "" }) => [fakeSecProfileRow(symbol)],
      }),
    );
    expect(sectorsOf(root, "NEWCO")).toEqual(["2026-05-31 Energy 0000", "2026-06-07 Technology 0000"]);
    expect(sectorsOf(root, "OLDCO")).toEqual(["2026-06-07 Health Care 0000"]);
  });

  test("eine geänderte Klassifikation ergibt einen neuen Eintrag im Verlauf, ein unveränderter Stand keinen", async () => {
    const root = newRoot();
    await weeklyRun(
      root,
      "2026-12-06T06:00:00Z",
      deliver(() => "Technology"),
    );
    await weeklyRun(
      root,
      "2026-12-13T06:00:00Z",
      deliver(() => "Technology"),
    );
    await weeklyRun(
      root,
      "2026-12-20T06:00:00Z",
      deliver((s) => (s === "ACME" ? "Industrials" : "Technology")),
    );
    await weeklyRun(
      root,
      "2026-12-27T06:00:00Z",
      deliver((s) => (s === "ACME" ? "Industrials" : "Technology"), "2222"),
    );

    expect(sectorsOf(root, "ACME")).toEqual([
      "2026-12-06 Technology 1111",
      "2026-12-20 Industrials 1111",
      "2026-12-27 Industrials 2222",
    ]);
    expect(sectorsOf(root, "NEWCO")).toEqual(["2026-12-06 Technology 1111", "2026-12-27 Technology 2222"]);
  });

  test("ohne gültige Antwort eines Endpunkts bleibt dessen Teil beim letzten Stand, fehlerhafte Zeilen und neue Felder erscheinen auf „Meldungen“", async () => {
    const root = newRoot();
    await weeklyRun(
      root,
      "2026-12-06T06:00:00Z",
      deliver(() => "Technology"),
    );
    await weeklyRun(
      root,
      "2026-12-13T06:00:00Z",
      createFakeFmp({
        ...trades,
        profile: ({ symbol = "" }) =>
          symbol === "ACME"
            ? [fakeProfileRow(symbol, { isEtf: "ja" })]
            : [fakeProfileRow(symbol, { sector: "Technology", erfundenesFeld: 1 })],
        "sec-profile": () => ({ status: 404, body: "Not Found" }),
      }),
    );

    expect(sectorsOf(root, "ACME")).toEqual(["2026-12-06 Technology 1111"]);
    expect(sectorsOf(root, "NEWCO")).toEqual(["2026-12-06 Technology 1111"]);
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.schluessel.replace(/:[0-9a-f]{16}$/, "")),
    ).toEqual(expect.arrayContaining(["neues-feld:profile:erfundenesFeld", "fehlerhafte-zeile:profile"]));
  });
});
