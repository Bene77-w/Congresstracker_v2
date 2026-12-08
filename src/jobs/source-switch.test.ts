// Wechsel der Quelle je Teil mit dem erfundenen Adapter (#49, Ticket 06): Die Schnittstellen tragen
// eine Quelle mit anderem Rohformat, ein Wechsel zeigt nur ihre Daten, ein Rückwechsel baut aus dem
// alten Bestand wieder auf, und die Kongress-Quelle schließt an die gespeicherten Profile an.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { CommitteeDirectory } from "../shared/committees.ts";
import type { ProfileFile } from "../shared/legislators.ts";
import { dataLayout } from "../shared/paths.ts";
import type { Part } from "../shared/sources.ts";
import { readJobStatus } from "../storage/job-status.ts";
import { createReadCopySource } from "../storage/read-copy.ts";
import {
  createErfundenerServer,
  ERFUNDEN,
  type ErfundenerServer,
  erfundenSource,
} from "./adapters/erfunden/index.ts";
import { createSourceRegistry } from "./adapters/index.ts";
import * as jobs from "./jobs.ts";
import { type ProcessedState, updateProfiles } from "./profiles/update-profiles.ts";
import {
  createFakeFmp,
  createLegislatorsRepo,
  createTestClock,
  fakeLegislator,
  fakePriceRows,
  fakeTrade,
} from "./testing.ts";

type Selection = { [P in Part]?: string };
type FmpFake = ReturnType<typeof createFakeFmp>;

const OLD = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/house/alt.pdf" });
const OLD_SENATE = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/senate/alt/" });

/** FMP mit einem Kauf von ACME und Kursen bis `lastDay` ab dem verlangten Tag. */
const fakeFmp = (lastDay = "2026-12-01") =>
  createFakeFmp({
    "house-latest": [[fakeTrade({ link: "https://example.org/ptr/acme.pdf" }), OLD]],
    "senate-latest": [[OLD_SENATE]],
    "historical-price-eod/full": (params) =>
      fakePriceRows(params.symbol as string, params.from ?? "2025-01-01", lastDay, () => 50),
  });

const erika = fakeLegislator("X000001");
const committees = [{ type: "house", name: "House Committee on Agriculture", thomas_id: "HSAG" }];
const seat = (rank: number) => ({ name: "Erfunden", party: "majority", rank, bioguide: "X000001" });

/** Ein Setup aus Datenwurzel, congress-legislators, FMP und der erfundenen Quelle. */
function setup(legislators = createLegislatorsRepo([{ datum: "2026-10-01", current: [erika] }])) {
  const root = mkdtempSync(join(tmpdir(), "ct-wechsel-"));
  const server = createErfundenerServer();
  const fmp = fakeFmp();
  const clock = createTestClock("2026-12-01T06:00:00Z");
  const context = (auswahl: Selection, transport: FmpFake = fmp): jobs.JobContext => {
    const registry = createSourceRegistry({ fmp: () => transport, legislators: legislators.url });
    return {
      dataRoot: root,
      clock,
      quellen: { ...registry, quellen: [...registry.quellen, erfundenSource(server)] },
      auswahl,
    };
  };
  const at = (iso: string) => {
    clock.set(iso);
    server.abrufe.length = 0;
    fmp.calls.length = 0;
  };
  return {
    root,
    server,
    fmp,
    clock,
    legislators,
    at,
    daily: (auswahl: Selection = {}) => jobs.runDailyJob(context(auswahl)),
    weekly: (auswahl: Selection = {}) => jobs.runWeeklyJob(context(auswahl)),
    scheduled: (auswahl: Selection = {}) => jobs.runScheduledJobs(context(auswahl)),
    readCopy() {
      const lookup = createReadCopySource(dataLayout(root).readCopy).current();
      if (lookup.state !== "ok") throw new Error(`Lesekopie nicht lesbar: ${lookup.state}`);
      return lookup.readCopy;
    },
  };
}

const tradesOf = (readCopy: ReturnType<ReturnType<typeof setup>["readCopy"]>) =>
  readCopy.listPtrFilings().flatMap((f) => f.trades);

/** Eine Meldung der erfundenen Quelle: Teilverkauf von BRK.B durch den Ehepartner. */
const meldung = (server: ErfundenerServer) =>
  server.meldungen.push({
    docId: "20012345",
    kammer: "H",
    eingang: "25.11.2026",
    bioguide: "X000001",
    name: "Erika Muster",
    posten: [
      {
        ticker: "BRK.B",
        bezeichnung: "Erfundene Holding Klasse B",
        art: "S (partial)",
        betrag: "$15,001 - $50,000",
        inhaber: "SP",
        handel: "10.11.2026",
      },
    ],
  });

describe("Wechsel der Quelle je Teil", () => {
  test("Trades und Kurse wechseln per Einstellung; der Rückwechsel baut aus dem alten Bestand auf und holt nur Fehlendes", async () => {
    const s = setup();
    meldung(s.server);
    s.server.kurse = { "BRK.B": { "2026-11-10": 300, "2026-12-01": 330 }, SPX: { "2026-11-10": 6000 } };

    s.at("2026-12-01T06:00:00Z"); // ohne Wochenlauf: Tages- und Wochenjob (Profile)
    await s.scheduled();
    expect(tradesOf(s.readCopy()).map((t) => t.symbol)).toEqual(["ACME"]);

    // Wechsel: Erstabruf nach den eigenen Protokollen der Quelle, die Lesekopie zeigt nur ihre Trades.
    s.at("2026-12-02T06:00:00Z");
    await s.daily({ trades: ERFUNDEN, kurse: ERFUNDEN });
    expect(s.server.abrufe).toEqual([
      "meldungen H ab 2025-01-01",
      "meldungen S ab 2025-01-01",
      "kurse BRK.B ab 2025-01-01",
      "kurse SPX ab 2025-01-01",
    ]);
    expect(s.fmp.calls).toEqual([]);
    const copy = s.readCopy();
    expect(copy.sources).toMatchObject({ trades: { name: ERFUNDEN }, kurse: { name: ERFUNDEN } });
    expect(tradesOf(copy)).toEqual([
      expect.objectContaining({
        symbol: "BRK-B",
        link: "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20012345.pdf",
        disclosureDate: "2026-11-25",
        transactionDate: "2026-11-10",
        type: "teilverkauf",
        owner: "ehepartner",
        amount: { von: 15001, bis: 50000 },
        bioguide: "X000001",
        original: { type: "S (partial)", amount: "$15,001 - $50,000", assetType: null, owner: "SP" },
      }),
    ]);
    expect(copy.prices("BRK-B").map((p) => p.close)).toEqual([300, 330]);
    expect(copy.prices("ACME")).toEqual([]);
    // Eigenes Rohdatenverzeichnis je Lauf, eine JSON-Zeilen-Datei je Teil.
    expect(
      existsSync(
        join(dataLayout(s.root).raw(ERFUNDEN), "2026-12-02T06-00-00.000Z-taeglich", "meldungen.jsonl"),
      ),
    ).toBe(true);

    // Rückwechsel: FMP-Trades und -Kurse aus den alten Rohdaten, Tagesabruf statt Erstabruf.
    s.at("2026-12-03T06:00:00Z");
    const back = await s.daily();
    expect(back.abrufe.house?.zeitgrenze).toBe("2026-11-03");
    expect(s.server.abrufe).toEqual([]);
    const restored = s.readCopy();
    expect(tradesOf(restored).map((t) => t.symbol)).toEqual(["ACME"]);
    expect(restored.prices("BRK-B")).toEqual([]);
    expect(restored.prices("ACME").at(-1)).toEqual({ date: "2026-12-01", close: 50 });
    const priceCalls = s.fmp.calls.filter((c) => c.startsWith("historical-price-eod/full?symbol=ACME"));
    expect(priceCalls).toEqual(["historical-price-eod/full?symbol=ACME&from=2026-11-24"]);

    // Zwei Monate bei der anderen Quelle: Der Rückwechsel reicht bis einen Monat vor den letzten
    // vollständigen Abruf von FMP zurück, damit die Meldungen der Zwischenzeit nicht fehlen.
    s.at("2026-12-04T06:00:00Z");
    await s.daily({ trades: ERFUNDEN });
    s.at("2027-02-10T06:00:00Z");
    const afterGap = await s.daily();
    expect([afterGap.abrufe.house?.zeitgrenze, afterGap.abrufe.senate?.zeitgrenze]).toEqual([
      "2026-11-03",
      "2026-11-03",
    ]);
    s.at("2027-02-11T06:00:00Z");
    expect((await s.daily()).abrufe.house?.zeitgrenze).toBe("2027-01-11");
  });

  test("Trades, Kurse und Sektor kommen gleichzeitig von verschiedenen Quellen", async () => {
    const s = setup();
    s.server.kurse = { ACME: { "2026-12-04": 42 }, SPX: { "2026-12-04": 6000 } };
    s.server.branchen = { ACME: { sektor: "Erfundene Technik", branche: "Software" } };

    s.at("2026-12-07T06:00:00Z"); // Montag ohne Wochenlauf: Tages- und Wochenjob
    const entries = await s.scheduled({ kurse: ERFUNDEN, sektor: ERFUNDEN });
    expect(entries.map((e) => e.art)).toEqual(["taeglich", "woechentlich"]);

    const copy = s.readCopy();
    expect(copy.sources).toEqual({
      trades: { name: "fmp", label: "FMP" },
      kurse: { name: ERFUNDEN, label: "Erfunden" },
      sektor: { name: ERFUNDEN, label: "Erfunden" },
      kongress: { name: "congress-legislators", label: "congress-legislators" },
    });
    expect(tradesOf(copy).map((t) => t.symbol)).toEqual(["ACME"]);
    expect(copy.prices("ACME")).toEqual([{ date: "2026-12-04", close: 42 }]);
    expect(copy.classification("ACME").at(-1)?.wert).toMatchObject({
      sector: "Erfundene Technik",
      industry: "Software",
    });
    expect(
      s.fmp.calls.filter((c) => !c.startsWith("house-latest") && !c.startsWith("senate-latest")),
    ).toEqual([]);
  });

  test("ungültige Auswahl bricht auch neben dem erfundenen Adapter vor dem Abruf ab", async () => {
    const s = setup();
    s.at("2026-12-07T06:00:00Z");
    const entries = await s.scheduled({ trades: ERFUNDEN, kongress: "gibt-es-nicht" });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ abgebrochen: "vor dem ersten Abruf" });
    expect(s.server.abrufe).toEqual([]);
    expect(s.fmp.calls).toEqual([]);
  });

  test("nach einem Wechsel der Kongress- oder Sektor-Quelle läuft der Wochenjob schon am nächsten Tag", async () => {
    const s = setup();
    s.at("2026-12-07T06:00:00Z");
    expect((await s.scheduled()).map((e) => e.art)).toEqual(["taeglich", "woechentlich"]);
    s.at("2026-12-08T06:00:00Z");
    expect((await s.scheduled()).map((e) => e.art)).toEqual(["taeglich"]);

    s.at("2026-12-09T06:00:00Z");
    expect((await s.scheduled({ kongress: ERFUNDEN })).map((e) => e.art)).toEqual([
      "taeglich",
      "woechentlich",
    ]);
    expect(s.server.abrufe).toContain("kongress aktuell");
    s.at("2026-12-10T06:00:00Z");
    expect((await s.scheduled({ kongress: ERFUNDEN })).map((e) => e.art)).toEqual(["taeglich"]);

    s.at("2026-12-11T06:00:00Z");
    expect((await s.scheduled({ kongress: ERFUNDEN, sektor: ERFUNDEN })).map((e) => e.art)).toEqual([
      "taeglich",
      "woechentlich",
    ]);
  });
});

describe("Wechsel der Kongress-Quelle", () => {
  test("A → B → A schließt an die gespeicherten Profile an, ohne die Stände aus der Zeit von B nachzuspielen", async () => {
    const legislators = createLegislatorsRepo([
      { datum: "2026-10-01", current: [erika], committees, membership: { HSAG: [seat(1)] } },
    ]);
    const s = setup(legislators);
    const { profiles } = dataLayout(s.root);
    const profile = (): ProfileFile =>
      JSON.parse(readFileSync(join(profiles, "politiker", "X000001.json"), "utf8"));
    const seats = () => (profile().mitgliedschaften["119:HSAG"] ?? []).map((c) => [c.datum, c.wert?.rank]);
    const states = (): ProcessedState[] =>
      JSON.parse(readFileSync(join(profiles, "quellstaende.json"), "utf8"));
    const switchMessages = (entry: { meldungen: { schluessel: string; text: string }[] }) =>
      entry.meldungen.filter((m) => m.schluessel.startsWith("kongress-quelle-gewechselt:"));

    s.at("2026-10-02T06:00:00Z");
    await s.weekly();
    expect(seats()).toEqual([["2026-10-01", 1]]);

    // congress-legislators ändert in der Zeit von B zweimal.
    legislators.commit({ datum: "2026-10-15", current: [erika], membership: { HSAG: [seat(3)] } });
    legislators.commit({ datum: "2026-10-18", current: [erika], membership: { HSAG: [seat(5)] } });

    // B liefert dieselbe Person und dasselbe Verzeichnis, aber einen anderen Rang.
    const directory: CommitteeDirectory = JSON.parse(
      readFileSync(join(profiles, "ausschuesse.json"), "utf8"),
    );
    const stand = (id: string, zeitpunkt: string, rank: number) => ({
      id,
      zeitpunkt,
      personen: { X000001: profile().profil.at(-1)?.wert as ProfileFile["profil"][number]["wert"] },
      ausschuesse: Object.fromEntries(
        Object.entries(directory).map(([code, c]) => [code, c.at(-1)?.wert as never]),
      ),
      sitze: { "119:HSAG": { X000001: { side: "majority" as const, rank } } },
    });
    const b1 = stand("b1", "2026-10-20T10:00:00Z", 2);
    // Bis zum abgebrochenen Lauf führt B noch einen Ausschuss, den der erneute Lauf nicht mehr sieht.
    const extra = { "119:HSXX": { name: "Erfundener Ausschuss", kammer: "house" as const } };
    s.server.kongress = [
      stand("b0", "2026-09-01T00:00:00Z", 9),
      { ...b1, id: "b1x", ausschuesse: { ...b1.ausschuesse, ...extra } },
    ];

    // Ein Wechsel, der nach dem Schreiben der Profile und vor der Liste der Quellstände abbricht.
    s.at("2026-10-21T06:00:00Z");
    const before = readFileSync(join(profiles, "quellstaende.json"), "utf8");
    const port = erfundenSource(s.server).open({ dataRoot: s.root, clock: s.clock }).kongress;
    if (!port) throw new Error("erfunden ohne Kongress");
    updateProfiles(port, { name: ERFUNDEN, label: "Erfunden" }, profiles, {
      now: s.clock.now(),
      laufId: "abbruch",
    });
    writeFileSync(join(profiles, "quellstaende.json"), before);
    expect(readFileSync(join(profiles, "ausschuesse.json"), "utf8")).toContain("119:HSXX");
    s.server.kongress = [stand("b0", "2026-09-01T00:00:00Z", 9), b1];

    // Wechsel zu B: nur der aktuelle Stand, Unterschiede ab dessen Tag, eine Meldung mit Zahlen.
    s.at("2026-10-22T06:00:00Z");
    const toB = await s.weekly({ kongress: ERFUNDEN });
    expect(s.server.abrufe).toEqual(["kongress aktuell"]);
    expect(toB.profile).toEqual({ quellstaende: 1 });
    expect(seats()).toEqual([
      ["2026-10-01", 1],
      ["2026-10-20", 2],
    ]);
    expect(switchMessages(toB).map((m) => m.text)).toEqual([
      expect.stringContaining("weicht bei 0 Personen und 1 Sitzen vom gespeicherten Stand ab"),
    ]);
    // Die verworfenen Änderungen des Abbruchs sind auch aus den Dateien verschwunden.
    expect(readFileSync(join(profiles, "ausschuesse.json"), "utf8")).not.toContain("119:HSXX");

    // B läuft weiter: Cursor je Quelle, keine Wechselmeldung.
    s.server.kongress.push(stand("b2", "2026-10-28T10:00:00Z", 4));
    s.at("2026-10-29T06:00:00Z");
    const onB = await s.weekly({ kongress: ERFUNDEN });
    expect(s.server.abrufe).toEqual(["kongress nach b1"]);
    expect(switchMessages(onB)).toEqual([]);

    // Zurück zu A: nur dessen aktueller Stand (18.10.), nicht der vom 15.10.; er ist älter als die
    // letzte Änderung von B und gilt deshalb erst ab deren Tag.
    s.at("2026-11-02T06:00:00Z");
    const toA = await s.weekly();
    expect(toA.profile).toEqual({ quellstaende: 1 });
    expect(seats()).toEqual([
      ["2026-10-01", 1],
      ["2026-10-20", 2],
      ["2026-10-28", 4],
      ["2026-10-28", 5],
    ]);
    expect(switchMessages(toA).map((m) => m.text)).toEqual([
      expect.stringContaining("Statt Erfunden ist congress-legislators die Kongress-Quelle"),
    ]);
    expect(s.readCopy().member("X000001")?.mitgliedschaften.at(-1)).toMatchObject({
      von: "2026-10-28",
      seat: { rank: 5 },
    });

    // Noch einmal B und wieder A mit demselben Stand: je Wechsel ein eigener Eintrag und eine Meldung.
    s.at("2026-11-04T06:00:00Z");
    await s.weekly({ kongress: ERFUNDEN });
    s.at("2026-11-05T06:00:00Z");
    const againA = await s.weekly();
    expect(seats().map(([, rank]) => rank)).toEqual([1, 2, 4, 5, 4, 5]);
    const latestA = states().filter((p) => "quelle" in p && p.quelle === "congress-legislators" && p.wechsel);
    expect(latestA).toHaveLength(2);
    expect(new Set(latestA.map((p) => ("stand" in p ? p.stand : "")))).toHaveProperty("size", 1);
    expect(switchMessages(againA)[0]?.schluessel).not.toBe(switchMessages(toA)[0]?.schluessel);
    expect(states().map((p) => ("quelle" in p ? p.quelle : "commit"))).toEqual([
      "congress-legislators",
      ERFUNDEN,
      ERFUNDEN,
      "congress-legislators",
      ERFUNDEN,
      "congress-legislators",
    ]);
    expect(
      readJobStatus(dataLayout(s.root).jobStatus).every((e) => e.typ !== "joblauf" || !e.profile?.fehler),
    ).toBe(true);
  });
});
