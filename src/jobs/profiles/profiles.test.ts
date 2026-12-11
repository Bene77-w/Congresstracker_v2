import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { CommitteeDirectory } from "../../shared/committees.ts";
import type { ProfileFile } from "../../shared/legislators.ts";
import { dataLayout } from "../../shared/paths.ts";
import { createReadCopySource } from "../../storage/read-copy.ts";
import * as jobs from "../jobs.ts";
import {
  createFakeFmp,
  createLegislatorsRepo,
  createTestClock,
  type FmpTestContext,
  fakeLegislator,
  fakeTrade,
  withSources,
} from "../testing.ts";
import { readCommitteeDirectory } from "./update-profiles.ts";

const runWeeklyJob = (context: FmpTestContext) => jobs.runWeeklyJob(withSources(context));

const newRoot = () => mkdtempSync(join(tmpdir(), "ct-profile-"));
const OLD = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/house/alt.pdf" });
const OLD_SENATE = fakeTrade({ disclosureDate: "2024-12-20", link: "https://example.org/senate/alt/" });

/** Ein Wochenlauf mit Trades im House; `legislators` ist das Remote von congress-legislators. */
function weekly(root: string, legislators: string, at: string, ...trades: Record<string, unknown>[]) {
  return runWeeklyJob({
    dataRoot: root,
    legislators,
    transport: createFakeFmp({ "house-latest": [[...trades, OLD]], "senate-latest": [[OLD_SENATE]] }),
    clock: createTestClock(at),
  });
}

function readCopyIn(root: string) {
  const lookup = createReadCopySource(dataLayout(root).readCopy).current();
  if (lookup.state !== "ok") throw new Error(`Lesekopie nicht lesbar: ${lookup.state}`);
  return lookup.readCopy;
}

const profileFile = (root: string, id: string): ProfileFile =>
  JSON.parse(readFileSync(join(dataLayout(root).profiles, "politiker", `${id}.json`), "utf8"));

const former = fakeLegislator("H000005", {
  name: { first: "Hanna", last: "Frueher" },
  terms: [
    { type: "rep", start: "2025-01-03", end: "2025-06-30", state: "TX", district: 4, party: "Republican" },
  ],
});
const before119 = fakeLegislator("W000009", {
  terms: [{ type: "sen", start: "2019-01-03", end: "2025-01-03", state: "OH", class: 1, party: "Democrat" }],
});

describe("Profil-Update im Wochenjob", () => {
  test("je Mitglied ab dem 119. Kongress ein Profil mit Versionen je Quellstand; nichts wird gelöscht", async () => {
    const root = newRoot();
    mkdirSync(dataLayout(root).legislators); // leer angelegt wie von betrieb/installieren.sh
    const repo = createLegislatorsRepo([
      { datum: "2026-10-01", current: [fakeLegislator("X000001"), before119], historical: [former] },
    ]);
    await weekly(root, repo.url, "2026-10-04T06:00:00Z");
    expect(
      readCopyIn(root)
        .listMembers()
        .map((m) => m.bioguide)
        .sort(),
    ).toEqual(["H000005", "X000001"]);

    const independent = fakeLegislator("X000001", {
      terms: [
        {
          type: "rep",
          start: "2025-01-03",
          end: "2027-01-03",
          state: "CA",
          district: 1,
          party: "Independent",
        },
      ],
    });
    repo.commit({ datum: "2026-10-15", current: [independent] }); // H000005 fehlt in der Quelle
    const entry = await weekly(root, repo.url, "2026-10-18T06:00:00Z");

    expect(entry.profile).toEqual({ quellstaende: 1 });
    expect(
      profileFile(root, "X000001").profil.map((v) => [v.datum, v.wert.terms.map((t) => t.party)]),
    ).toEqual([
      ["2026-10-01", ["Democrat"]], // nur die Amtszeit ab dem 119. Kongress
      ["2026-10-15", ["Independent"]],
    ]);
    expect(
      readCopyIn(root)
        .listMembers()
        .map((m) => m.bioguide)
        .sort(),
    ).toEqual(["H000005", "X000001"]);
  });

  test("unbekanntes Feld und fehlerhafter Eintrag: gültige Einträge kommen an, je Problem eine Meldung", async () => {
    const root = newRoot();
    const withNewField = fakeLegislator("X000001", { hobbies: ["Segeln"] });
    const broken = fakeLegislator("Y000002", {
      terms: [{ type: "rep", start: "2025-01-03", end: "2027-01-03", state: "California" }],
    });
    const repo = createLegislatorsRepo([{ datum: "2026-11-01", current: [withNewField, broken] }]);
    const first = await weekly(root, repo.url, "2026-11-08T06:00:00Z");

    expect(
      readCopyIn(root)
        .listMembers()
        .map((m) => m.bioguide),
    ).toEqual(["X000001"]);
    expect(first.meldungen.map((m) => m.titel).sort()).toEqual([
      "Fehlerhafter Eintrag in legislators-current.yaml",
      "Neues Feld „hobbies“ in legislators-current.yaml",
    ]);

    repo.commit({ datum: "2026-11-10", current: [withNewField, broken, fakeLegislator("Z000003")] });
    const second = await weekly(root, repo.url, "2026-11-15T06:00:00Z");
    expect(second.meldungen.map((m) => m.schluessel).sort()).toEqual(
      first.meldungen.map((m) => m.schluessel).sort(),
    );
  });

  test("Meldungen: Abruf fehlgeschlagen, Format geändert, Quelle 90 Tage unverändert", async () => {
    const root = newRoot();
    const failed = await weekly(root, join(root, "gibt-es-nicht"), "2026-11-08T06:00:00Z");
    expect(failed.profile?.fehler).toBeTruthy();
    expect(failed.meldungen.map((m) => m.titel)).toContain("Abruf von congress-legislators fehlgeschlagen");

    const repo = createLegislatorsRepo([{ datum: "2026-07-01", current: [fakeLegislator("X000001")] }]);
    repo.commit({ datum: "2026-07-02", current: "kein: Personenverzeichnis\n" });
    const stale = await weekly(root, repo.url, "2026-11-09T06:00:00Z");
    expect(stale.meldungen.map((m) => m.titel)).toEqual([
      "Format von legislators-current.yaml geändert",
      "Mitgliedschaften seit 90 Tagen unverändert",
    ]);
    expect(
      readCopyIn(root)
        .listMembers()
        .map((m) => m.bioguide),
    ).toEqual(["X000001"]); // voriger Stand gilt
  });

  test("Trades ohne oder mit unbekannter ID: gespeichert, nicht zugeordnet, je Person eine Meldung", async () => {
    const root = newRoot();
    const renamed = fakeLegislator("X000001", {
      id: { bioguide: "X000001", bioguide_previous: ["X000099"] },
    });
    const repo = createLegislatorsRepo([{ datum: "2026-11-01", current: [renamed] }]);
    const known = fakeTrade({ senateID: "X000001" });
    const formerId = fakeTrade({ senateID: "X000099" });
    const unknown = [
      fakeTrade({ senateID: "Q000777", lastName: "Fremd" }),
      fakeTrade({ senateID: "Q000777" }),
    ];
    const withoutId = fakeTrade({ senateID: "", firstName: "Ohne", lastName: "Kennung" });
    await weekly(root, repo.url, "2026-11-08T06:00:00Z", known, formerId, ...unknown, withoutId);

    const assigned = new Map(
      readCopyIn(root)
        .listPtrFilings()
        .flatMap((f) => f.trades)
        .map((t) => [t.link, t.bioguide]),
    );
    expect([known, formerId, ...unknown, withoutId].map((t) => assigned.get(String(t.link)))).toEqual([
      "X000001",
      "X000001",
      null,
      null,
      null,
    ]);
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.schluessel)
        .sort(),
    ).toEqual(["nicht-zugeordnet:house:Q000777", expect.stringMatching(/^nicht-zugeordnet:house:ohne-id:/)]);
  });

  test("Trades ohne ID im House: zugeordnet über den Wahlkreis, wenn genau ein Profil ihn an Handels- und Meldedatum innehat", async () => {
    const root = newRoot();
    const rep = (bioguide: string, state: string, district: number, start: string) =>
      fakeLegislator(bioguide, {
        terms: [{ type: "rep", start, end: "2027-01-03", state, district, party: "Democrat" }],
      });
    const repo = createLegislatorsRepo([
      {
        datum: "2026-11-01",
        current: [
          fakeLegislator("X000001"), // CA01
          rep("S000006", "TX", 4, "2025-07-15"), // Nachfolger in TX04
          rep("A000001", "AK", 0, "2025-01-03"), // at-large
          rep("P000001", "NJ", 9, "2024-11-12"), // Amtszeit beginnt vor dem 119. Kongress
          fakeLegislator("D000001", {
            terms: [{ type: "rep", start: "2025-01-03", end: "2027-01-03", state: "NV", party: "Democrat" }],
          }), // Amtszeit ohne Wahlkreisnummer (Datenfehler)
          fakeLegislator("O000001", {
            terms: [
              {
                type: "sen",
                start: "2025-01-03",
                end: "2031-01-03",
                state: "OH",
                class: 1,
                party: "Democrat",
              },
            ],
          }),
        ],
        historical: [former], // TX04 bis 2025-06-30
      },
    ]);
    // Zuzuordnende Trades tragen einen eigenen Namen: Eine Meldung zu ihnen fiele auf.
    const assignable = { firstName: "Zu", lastName: "Ordnen" };
    const house = (district: string, transactionDate: string | null, disclosureDate: string, more = {}) =>
      fakeTrade({ senateID: "", district, transactionDate, disclosureDate, ...more });
    type Case = [trade: Record<string, unknown>, bioguide: string | null];
    const houseCases: Case[] = [
      [house("CA01", "2026-11-02", "2026-11-20", assignable), "X000001"],
      [house("TX04", "2025-05-01", "2025-06-10", assignable), "H000005"], // ausgeschieden, beide Daten im Amt
      [house("AK00", "2026-11-02", "2026-11-20", assignable), "A000001"],
      [house("TX04", "2025-06-01", "2025-07-20"), null], // Inhaberwechsel zwischen Handel und Meldung
      [house("TX04", "2025-07-01", "2025-08-01"), null], // am Handelsdatum unbesetzt
      [house("TX04", "2025-06-01", "2025-07-05"), null], // am Meldedatum unbesetzt
      [house("TX04", "2025-06-01", "2025-06-30"), null], // Meldedatum am `end`-Tag: nicht mehr im Amt
      [house("NJ09", "2024-12-02", "2025-01-15"), null], // Handelsdatum vor dem 119. Kongress
      [house("CA01", null, "2026-11-20"), null], // ohne Handelsdatum
      [house("CA01", "2026-02-31", "2026-11-20"), null], // kein Kalendertag
      [house("CA1", "2026-11-02", "2026-11-20"), null], // unlesbarer Wahlkreis
      [house("NV00", "2026-11-02", "2026-11-20"), null], // fehlende Nummer ist nicht at-large
      [house("CA01", "2026-11-02", "2026-11-20", { senateID: "Q000777" }), null], // unbekannte ID bleibt
    ];
    // Im Senat teilen sich zwei Sitze einen Staat; ohne ID bleibt er unzugeordnet, auch mit einem Senator.
    const senateCases: Case[] = [[fakeTrade({ senateID: "", district: "OH" }), null]];
    const cases = [...houseCases, ...senateCases];
    await runWeeklyJob({
      dataRoot: root,
      legislators: repo.url,
      transport: createFakeFmp({
        // wie FMP nach Meldedatum absteigend
        "house-latest": [
          [
            ...houseCases
              .map(([t]) => t)
              .sort((x, y) => String(y.disclosureDate).localeCompare(String(x.disclosureDate))),
            OLD,
          ],
        ],
        "senate-latest": [[...senateCases.map(([t]) => t), OLD_SENATE]],
      }),
      clock: createTestClock("2026-11-22T06:00:00Z"),
    });

    const assigned = new Map(
      readCopyIn(root)
        .listPtrFilings()
        .flatMap((f) => f.trades)
        .map((t) => [t.link, t.bioguide]),
    );
    expect(cases.map(([t]) => assigned.get(String(t.link)))).toEqual(cases.map(([, bioguide]) => bioguide));
    expect(
      readCopyIn(root)
        .listProblems()
        .map((p) => p.schluessel)
        .sort(),
    ).toEqual([
      "nicht-zugeordnet:house:Q000777",
      expect.stringMatching(/^nicht-zugeordnet:house:ohne-id:/),
      expect.stringMatching(/^nicht-zugeordnet:senate:ohne-id:/),
    ]);
  });
  test("Trades ohne ID gehören zur Person ihrer PTR-Meldung, wenn deren übrige Trades genau ein Profil ergeben", async () => {
    const root = newRoot();
    const repo = createLegislatorsRepo([
      {
        datum: "2026-11-01",
        current: [
          fakeLegislator("X000001"), // CA01
          fakeLegislator("Y000002", {
            terms: [
              {
                type: "rep",
                start: "2025-01-03",
                end: "2027-01-03",
                state: "NY",
                district: 1,
                party: "Democrat",
              },
            ],
          }),
        ],
      },
    ]);
    const link = (n: number) => `https://example.org/house/ptr-${n}.pdf`;
    const trade = (ptr: number, symbol: string, overrides: Record<string, unknown>) =>
      fakeTrade({ link: link(ptr), symbol, ...overrides });
    await weekly(
      root,
      repo.url,
      "2026-11-22T06:00:00Z",
      // Der Wahlkreis ordnet einen Trade zu, dem zweiten fehlt das Handelsdatum.
      trade(1, "A", { senateID: "", district: "CA01" }),
      trade(1, "B", { senateID: "", district: "CA01", transactionDate: null }),
      // Ein Trade mit ID, einer ohne ID und ohne lesbaren Wahlkreis.
      trade(2, "A", { senateID: "X000001" }),
      trade(2, "B", { senateID: "", district: "" }),
      // Zwei Personen in einer Meldung: keine Übernahme.
      trade(3, "A", { senateID: "X000001" }),
      trade(3, "B", { senateID: "Y000002" }),
      trade(3, "C", { senateID: "", district: "" }),
    );

    const filings = new Map(
      readCopyIn(root)
        .listPtrFilings()
        .map((f) => [f.link, f]),
    );
    const bioguides = (n: number) =>
      filings
        .get(link(n))
        ?.trades.map((t) => t.bioguide ?? "-")
        .sort();
    expect([bioguides(1), bioguides(2), bioguides(3)]).toEqual([
      ["X000001", "X000001"],
      ["X000001", "X000001"],
      ["-", "X000001", "Y000002"],
    ]);
  });
});

describe("Mitgliedschaften und Ausschüsse im Profil-Update", () => {
  const erika = fakeLegislator("X000001");
  const max = fakeLegislator("Y000002", {
    name: { first: "Max", last: "Beispiel" },
    terms: [
      { type: "sen", start: "2025-01-21", end: "2029-01-03", state: "NY", class: 1, party: "Republican" },
    ],
  });
  const committees = (subName: string) => [
    {
      type: "house",
      name: "House Committee on Agriculture",
      thomas_id: "HSAG",
      subcommittees: [{ name: subName, thomas_id: "15" }],
    },
    { type: "joint", name: "Joint Economic Committee", thomas_id: "JSEC" },
  ];
  const seat = (bioguide: string, party: string, rank: number, title?: string) => ({
    name: "Erfunden",
    party,
    rank,
    ...(title && { title }),
    bioguide,
  });

  test("Übernahme-Stand ab Kongressbeginn, danach Commit-Datum: Wiedereintritt, leere Liste und unbekannter Titel", async () => {
    const root = newRoot();
    const repo = createLegislatorsRepo([
      {
        datum: "2025-01-20",
        current: [erika, max],
        committees: committees("Forestry"),
        membership: { HSAG: [seat("X000001", "majority", 1, "Chairman")], HSAG15: [], JSEC: [] },
      },
      {
        datum: "2025-02-01",
        current: [erika, max],
        membership: {
          HSAG: [seat("Z000003", "majority", 1, "Chairman")],
          HSAG15: [seat("X000001", "majority", 3)],
          JSEC: [{ ...seat("Y000002", "minority", 1), chamber: "senate" }],
        },
      },
      {
        datum: "2025-03-01",
        current: [erika, max],
        membership: {
          HSAG: [seat("X000001", "majority", 1, "Chairman")],
          HSAG15: [seat("X000001", "majority", 3)],
          JSEC: [{ ...seat("Y000002", "minority", 1), chamber: "senate" }],
        },
      },
      {
        datum: "2025-05-01",
        current: [erika, max],
        committees: committees("Forestry and Horticulture"),
        membership: {
          HSAG: [seat("X000001", "majority", 1, "Chairman")],
          HSAG15: [],
          JSEC: [
            { ...seat("Y000002", "minority", 1, "Vice Chairman"), chamber: "senate" },
            { ...seat("X000001", "majority", 2, "Dean"), chamber: "house" },
          ],
        },
      },
    ]);
    const entry = await weekly(root, repo.url, "2025-05-04T06:00:00Z");

    const changes = (id: string, code: string) =>
      profileFile(root, id).mitgliedschaften[code]?.map((c) => [
        c.datum,
        c.wert?.title ?? c.wert?.rank ?? null,
      ]);
    // HSAG: Der erste Stand mit Sitzen ist der Übernahme-Stand (ohne Stand vor 2025 kein Bezug für die
    // 90 %) und gilt ab Kongressbeginn; danach gilt das Commit-Datum, auch für den Wiedereintritt.
    expect(changes("X000001", "119:HSAG")).toEqual([
      ["2025-01-03", "Chairman"],
      ["2025-02-01", null],
      ["2025-03-01", "Chairman"],
    ]);
    // HSAG15 wird im Mai leer: Der Sitz bleibt, es gibt eine Meldung.
    expect(changes("X000001", "119:HSAG15")).toEqual([["2025-02-01", 3]]);
    // Joint hat einen Code für beide Kammern.
    expect(changes("Y000002", "119:JSEC")).toEqual([
      ["2025-02-01", 1],
      ["2025-05-01", "Vice Chairman"],
    ]);
    expect(entry.meldungen.map((m) => m.titel)).toEqual([
      "Unbekannter Rollentitel „Dean“",
      "Mitgliederliste von 119:HSAG15 leer geworden",
    ]);

    const directory = JSON.parse(readFileSync(join(dataLayout(root).profiles, "ausschuesse.json"), "utf8"));
    expect(
      directory["119:HSAG15"].map((c: { wert: { name: string; oberausschuss: string } }) => c.wert),
    ).toEqual([
      { name: "Forestry", kammer: "house", oberausschuss: "119:HSAG" },
      { name: "Forestry and Horticulture", kammer: "house", oberausschuss: "119:HSAG" },
    ]);
    expect(directory["119:JSEC"][0].wert.kammer).toBe("joint");

    const member = readCopyIn(root).member("X000001");
    expect(member?.mitgliedschaften.map((m) => [m.code, m.von, m.bis])).toEqual([
      ["119:HSAG", "2025-01-03", "2025-02-01"],
      ["119:HSAG", "2025-03-01", "2027-01-03"],
      ["119:HSAG15", "2025-02-01", "2027-01-03"],
      ["119:JSEC", "2025-05-01", "2027-01-03"],
    ]);
  });

  describe("Kongresswechsel: Übernahme erst bei vollständigem Stand", () => {
    const term = (start: string, end: string) => ({
      type: "rep",
      start,
      end,
      state: "CA",
      district: 1,
      party: "Democrat",
    });
    const reelected = fakeLegislator("X000001", {
      terms: [term("2025-01-03", "2027-01-03"), term("2027-01-03", "2029-01-03")],
    });
    const leaving = fakeLegislator("Y000002", { terms: [term("2025-01-03", "2027-01-03")] });
    const freshman = fakeLegislator("N000001", { terms: [term("2027-01-03", "2029-01-03")] });
    const appointed = fakeLegislator("S000004", {
      terms: [
        { type: "sen", start: "2027-02-10", end: "2033-01-03", state: "NY", class: 1, party: "Democrat" },
      ],
    });
    const people = [reelected, leaving, freshman, appointed];
    const withGhost = (subName: string) => [
      ...committees(subName),
      { type: "house", name: "Erfundener Altausschuss", thomas_id: "HSXX" },
    ];
    // Vorkongress mit 4 Sitzen: Übernommen wird ab 4 Sitzen (90 %) mit einem neuen Abgeordneten.
    const previous = {
      datum: "2026-06-01",
      current: people,
      committees: withGhost("Forestry"),
      membership: {
        HSAG: [seat("X000001", "majority", 1, "Chair"), seat("Y000002", "majority", 2)],
        HSAG15: [seat("X000001", "majority", 1)],
        JSEC: [{ ...seat("Y000002", "minority", 1), chamber: "house" }],
      },
    };
    const states = [
      previous,
      // Nach Kongressbeginn noch alte Listen (genug Sitze, aber kein neuer Abgeordneter).
      {
        datum: "2027-01-05",
        current: people,
        membership: {
          HSAG: [seat("X000001", "majority", 1, "Chairman"), seat("Y000002", "majority", 3)],
          HSAG15: [seat("X000001", "majority", 1)],
          JSEC: [{ ...seat("Y000002", "minority", 1), chamber: "house" }],
        },
      },
      // Erste Daten des neuen Kongresses, erst halb gefüllt.
      {
        datum: "2027-02-01",
        current: people,
        membership: { HSAG: [seat("X000001", "majority", 1, "Chair"), seat("N000001", "minority", 1)] },
      },
      { datum: "2027-02-15", current: people, committees: withGhost("Forestry and Horticulture") },
    ];
    const full = {
      datum: "2027-03-01",
      current: people,
      membership: {
        HSAG: [seat("X000001", "majority", 1, "Chair"), seat("N000001", "minority", 1)],
        HSAG15: [seat("N000001", "minority", 1)],
        JSEC: [{ ...seat("S000004", "majority", 1), chamber: "senate" }],
      },
    };
    // Nach der Übernahme bekommt der bisher leere Altausschuss einen Sitz: Er gilt ab Commit-Datum.
    const later = {
      datum: "2027-04-01",
      current: people,
      membership: {
        ...full.membership,
        HSAG15: [seat("X000001", "majority", 1)],
        HSXX: [seat("N000001", "minority", 1)],
      },
    };
    const pending = (root: string) =>
      readCopyIn(root)
        .listProblems()
        .filter((p) => p.schluessel === "profil-kongresswechsel-offen:120");

    test("alte Listen und halb gefüllte Stände bleiben liegen, der vollständige Stand gilt ab Kongressbeginn", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo(states);
      await weekly(root, repo.url, "2027-02-20T06:00:00Z");

      const seats = (id: string) => profileFile(root, id).mitgliedschaften;
      expect(Object.keys(seats("X000001")).filter((c) => c.startsWith("120:"))).toEqual([]);
      expect(Object.keys(readCommitteeDirectory(dataLayout(root).profiles))).toEqual([
        "119:HSAG",
        "119:HSAG15",
        "119:JSEC",
      ]);
      expect(pending(root)).toEqual([
        expect.objectContaining({
          titel: "Ausschüsse des 120. Kongresses noch nicht übernommen",
          text: expect.stringContaining("(zurzeit 2 von 4 Sitzen)"),
        }),
      ]);

      repo.commit(full);
      repo.commit(later);
      await weekly(root, repo.url, "2027-04-04T06:00:00Z");

      const changes = (id: string, code: string) =>
        seats(id)[code]?.map((c) => [c.datum, c.wert?.title ?? c.wert?.rank ?? null]);
      // Die alten Listen vom 5. Januar ändern weder den alten noch den neuen Kongress.
      expect(changes("X000001", "119:HSAG")).toEqual([["2026-06-01", "Chair"]]);
      expect(changes("Y000002", "119:HSAG")).toEqual([["2026-06-01", 2]]);
      expect(changes("X000001", "120:HSAG")).toEqual([["2027-01-03", "Chair"]]);
      expect(changes("N000001", "120:HSAG15")).toEqual([
        ["2027-01-03", 1],
        ["2027-04-01", null], // nach der Übernahme gilt das Commit-Datum
      ]);
      expect(changes("X000001", "120:HSAG15")).toEqual([["2027-04-01", 1]]);
      expect(changes("S000004", "120:JSEC")).toEqual([["2027-02-10", 1]]); // späterer Amtsantritt

      // Nur Codes mit Sitzen kommen ins Verzeichnis: im Übernahme-Stand mit dessen Namen ab
      // Kongressbeginn, später ab dem Stand ihres ersten Sitzes.
      const directory = readCommitteeDirectory(dataLayout(root).profiles);
      const named = (code: string) => directory[code]?.map((c) => [c.datum, c.wert?.name]);
      expect(Object.keys(directory).sort()).toEqual([
        "119:HSAG",
        "119:HSAG15",
        "119:JSEC",
        "120:HSAG",
        "120:HSAG15",
        "120:HSXX",
        "120:JSEC",
      ]);
      expect(named("120:HSAG15")).toEqual([["2027-01-03", "Forestry and Horticulture"]]);
      expect(named("120:HSXX")).toEqual([["2027-04-01", "Erfundener Altausschuss"]]);
      expect(pending(root)).toEqual([]);

      // Ein Lauf über alle Quellstände ergibt dasselbe.
      const atOnce = newRoot();
      await weekly(atOnce, createLegislatorsRepo([...states, full, later]).url, "2027-04-04T06:00:00Z");
      const stored = (r: string) =>
        ["politiker/X000001.json", "politiker/N000001.json", "ausschuesse.json"].map((f) =>
          readFileSync(join(dataLayout(r).profiles, f), "utf8").replace(
            /congress-legislators:[0-9a-f]+/g,
            "",
          ),
        );
      expect(stored(atOnce)).toEqual(stored(root));
    });

    test("eine vor Kongressbeginn geleerte Mitgliedsdatei ergibt eine Meldung statt einer je Liste", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo([
        previous,
        { datum: "2027-01-01", current: people, membership: {} },
      ]);
      const entry = await weekly(root, repo.url, "2027-01-02T06:00:00Z");
      expect(entry.meldungen.map((m) => m.titel)).toEqual(["Mitgliedsdatei der Quelle leer"]);
      expect(profileFile(root, "X000001").mitgliedschaften["119:HSAG"]?.map((c) => c.datum)).toEqual([
        "2026-06-01",
      ]);
    });

    test("Bezug der 90 % ist der letzte nicht leere Stand vor Kongressbeginn", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo([
        previous,
        // 2021 und 2023 leerte die Quelle die Datei vor dem 3. Januar.
        { datum: "2027-01-01", current: people, membership: {} },
        // Ein Stand vom 3. Januar zählt nicht mehr zum Vorkongress.
        { datum: "2027-01-03", current: people, membership: { HSAG: [seat("X000001", "majority", 1)] } },
        ...states.slice(2),
      ]);
      await weekly(root, repo.url, "2027-02-20T06:00:00Z");
      expect(pending(root)).toEqual([
        expect.objectContaining({ text: expect.stringContaining("(zurzeit 2 von 4 Sitzen)") }),
      ]);
    });

    test("ein besetzter Unterausschuss bringt seinen Oberausschuss ins Verzeichnis", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo([
        { ...previous, membership: { HSAG: [], HSAG15: [seat("X000001", "majority", 1)], JSEC: [] } },
      ]);
      await weekly(root, repo.url, "2026-06-07T06:00:00Z");
      expect(Object.keys(readCommitteeDirectory(dataLayout(root).profiles)).sort()).toEqual([
        "119:HSAG",
        "119:HSAG15",
      ]);
    });

    test("Sitze in einem Ausschuss, den das Verzeichnis der Quelle nicht führt: Meldung", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo([
        { ...previous, membership: { ...previous.membership, HSZZ: [seat("X000001", "majority", 1)] } },
      ]);
      const entry = await weekly(root, repo.url, "2026-06-07T06:00:00Z");
      expect(entry.meldungen.map((m) => m.titel)).toEqual([
        "Ausschuss 119:HSZZ fehlt im Verzeichnis der Quelle",
      ]);
      expect(readCommitteeDirectory(dataLayout(root).profiles)["119:HSZZ"]).toBeUndefined();
    });

    test("ohne 90 % bis Tag 240 gilt der erste spätere Stand mit neuen Abgeordneten", async () => {
      const root = newRoot();
      const repo = createLegislatorsRepo(states);
      await weekly(root, repo.url, "2027-08-29T06:00:00Z");
      expect(pending(root)).toEqual([
        expect.objectContaining({ text: expect.stringContaining("spätestens am 31. August 2027") }),
      ]);

      repo.commit({ datum: "2027-08-31", current: [...people, fakeLegislator("Z000009")] });
      await weekly(root, repo.url, "2027-09-05T06:00:00Z");
      expect(profileFile(root, "N000001").mitgliedschaften["120:HSAG"]?.map((c) => c.datum)).toEqual([
        "2027-01-03",
      ]);
      expect(pending(root)).toEqual([]);
    });
  });

  test("Titelvarianten derselben Rolle ändern keinen Sitz und beenden keine Korrektur", async () => {
    const root = newRoot();
    const { profiles } = dataLayout(root);
    mkdirSync(profiles, { recursive: true });
    // Erfundene Korrektur: ab März unbesetzt, angelegt vor dem Quellstand mit „Chairman“.
    writeFileSync(
      join(profiles, "korrekturen.json"),
      JSON.stringify([
        {
          id: "vakanz",
          bioguide: "X000001",
          ausschuss: "119:HSAG",
          von: "2025-03-01",
          wert: null,
          angelegt: "2025-03-02",
          beleg: "https://clerk.house.gov/",
          notiz: "",
        },
      ]),
    );
    const repo = createLegislatorsRepo([
      {
        datum: "2025-01-03",
        current: [erika],
        committees: committees("Forestry"),
        membership: { HSAG: [seat("X000001", "majority", 1, "Chair")] },
      },
      {
        datum: "2025-04-01",
        current: [erika],
        membership: { HSAG: [seat("X000001", "majority", 1, "Chairman")] },
      },
    ]);
    await weekly(root, repo.url, "2025-04-04T06:00:00Z");

    expect(
      profileFile(root, "X000001").mitgliedschaften["119:HSAG"]?.map((c) => [c.datum, c.wert?.title]),
    ).toEqual([["2025-01-03", "Chair"]]);
    const copy = readCopyIn(root);
    // Die Vakanz aus der Korrektur gilt bis zum Kongressende, „Chairman“ hebt sie nicht auf.
    expect(
      copy
        .member("X000001")
        ?.mitgliedschaften.map((m) => [m.von, m.bis, m.seat?.title ?? null, m.korrektur?.id ?? null]),
    ).toEqual([
      ["2025-01-03", "2025-03-01", "Chair", null],
      ["2025-03-01", "2027-01-03", null, "vakanz"],
    ]);
    expect(copy.listProblems().map((p) => p.titel)).not.toContain("Korrektur durch Quelle aufgehoben");
  });

  test("Quellstände aus der Zeit vor der Auswahl der Quellen (nur Commit) setzt der nächste Lauf fort", async () => {
    const root = newRoot();
    const repo = createLegislatorsRepo([
      {
        datum: "2025-01-03",
        current: [erika],
        committees: committees("Forestry"),
        membership: { HSAG: [seat("X000001", "majority", 1)] },
      },
    ]);
    await weekly(root, repo.url, "2025-01-05T06:00:00Z");
    // Bestand wie vor #49: Liste und Verweise nur mit Commit.
    const { profiles } = dataLayout(root);
    const statesFile = join(profiles, "quellstaende.json");
    const legacy = (text: string) => text.replaceAll("congress-legislators:", "");
    const states = JSON.parse(readFileSync(statesFile, "utf8")) as { stand: string }[];
    writeFileSync(
      statesFile,
      JSON.stringify(
        states.map(({ stand, quelle: _, ...rest }: Record<string, string>) => ({ commit: stand, ...rest })),
      ),
    );
    const personFile = join(profiles, "politiker", "X000001.json");
    writeFileSync(personFile, legacy(readFileSync(personFile, "utf8")));
    const directoryFile = join(profiles, "ausschuesse.json");
    writeFileSync(directoryFile, legacy(readFileSync(directoryFile, "utf8")));
    const commit = states[0]?.stand as string;

    repo.commit({
      datum: "2025-02-01",
      current: [erika],
      membership: { HSAG: [seat("X000001", "majority", 2)] },
    });
    const entry = await weekly(root, repo.url, "2025-02-04T06:00:00Z");

    expect(entry.profile).toEqual({ quellstaende: 1 });
    const changes = profileFile(root, "X000001").mitgliedschaften["119:HSAG"] ?? [];
    expect(
      changes.map((c) => [c.quellstand.startsWith("congress-legislators:"), c.datum, c.wert?.rank]),
    ).toEqual([
      [false, "2025-01-03", 1],
      [true, "2025-02-01", 2],
    ]);
    expect(changes[0]?.quellstand).toBe(commit);
    const directory = JSON.parse(readFileSync(directoryFile, "utf8")) as CommitteeDirectory;
    expect(directory["119:HSAG"]?.map((c) => c.quellstand)).toEqual([commit]);
    expect(entry.meldungen.map((m) => m.schluessel)).not.toContainEqual(
      expect.stringMatching(/^kongress-quelle-gewechselt/),
    );
  });
});

describe("Profil-Replay", () => {
  // Echte Quellstände von congress-legislators (CC0) seit 2025, gebaut mit
  // scripts/congress-legislators-fixture.sh.
  const bundle = join(import.meta.dirname, "testdata", "congress-legislators.bundle");
  const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();

  test("alle Quellstände seit 2025 in einem Lauf und schrittweise ergeben dieselben Profile", async () => {
    const remote = join(newRoot(), "remote.git");
    git("clone", "--quiet", "--bare", bundle, remote);
    const commits = git("-C", remote, "rev-list", "--reverse", "main").split("\n");

    const atOnce = newRoot();
    // Korrekturen von Hand: Kevin Kileys Vakanz und Wiederwahl im Unterausschuss HSED14 (die Quelle
    // trägt die Rückkehr als Chairman am 15. Juli nach und hebt damit die Wiederwahl auf) sowie eine
    // rückwirkend angelegte Lücke bei G000553 in HSBA.
    const correction = (id: string, bioguide: string, ausschuss: string, fields: object) => ({
      id,
      bioguide,
      ausschuss,
      beleg: "https://clerk.house.gov/",
      notiz: "",
      ...fields,
    });
    mkdirSync(dataLayout(atOnce).profiles, { recursive: true });
    writeFileSync(
      join(dataLayout(atOnce).profiles, "korrekturen.json"),
      JSON.stringify([
        correction("kiley-vakanz", "K000401", "119:HSED14", {
          ...{ von: "2026-03-18", bis: "2026-04-15", wert: null, angelegt: "2026-03-20" },
        }),
        correction("kiley-wiederwahl", "K000401", "119:HSED14", {
          ...{ von: "2026-04-15", wert: { side: "majority" }, angelegt: "2026-04-20" },
        }),
        correction("gl-luecke", "G000553", "119:HSBA", {
          ...{ von: "2025-06-01", bis: "2025-06-15", wert: null, angelegt: "2026-12-01" },
        }),
        // Fehlerhaft und doppelt: eine Meldung, der Neubau gelingt trotzdem.
        correction("ohne-anlage", "K000401", "119:HSED14", { von: "2025-02-01", wert: null }),
        correction("ohne-anlage", "K000401", "119:HSED14", { von: "2025-02-01", wert: null }),
      ]),
    );
    const replay = await weekly(atOnce, remote, "2026-12-06T06:00:00Z");
    expect(replay.meldungen).toEqual([]); // jedes Feld und jeder Rollentitel der Quelle ist bekannt

    // Schrittweise: `main` steht bei jedem Lauf ein Stück weiter, wie bei wöchentlichen Läufen.
    const stepwise = newRoot();
    const stepRemote = join(stepwise, "remote.git");
    git("clone", "--quiet", "--bare", bundle, stepRemote);
    const states = join(dataLayout(stepwise).profiles, "quellstaende.json");
    // Commit 1 ist der Stand von 2024 vor dem Bestand; Stand 2 der erste abgespielte.
    for (const [week, step] of [2, 10, 25, 40, commits.length].entries()) {
      git("-C", stepRemote, "update-ref", "refs/heads/main", String(commits[step - 1]));
      await weekly(stepwise, stepRemote, `2026-12-0${week + 1}T06:00:00Z`);
      // Bis zur Übernahme (Stand 10 liegt im Januar 2025) steht die Meldung zur Aufbauphase auf „Meldungen“.
      if (week === 1)
        expect(readCopyIn(stepwise).listProblems()).toContainEqual(
          expect.objectContaining({
            schluessel: "profil-kongresswechsel-offen:119",
            text: expect.stringMatching(/\(zurzeit [\d.]+ von 3\.870 Sitzen\)/),
          }),
        );
      // Nach dem dritten Lauf ein Abbruch vor dem Schreiben der Quellstände: Der nächste Lauf spielt
      // die letzten 15 Stände erneut ab, über bereits geschriebene Profile.
      if (week === 2)
        writeFileSync(states, JSON.stringify(JSON.parse(readFileSync(states, "utf8")).slice(0, 10)));
    }

    const files = (root: string) => {
      const dir = join(dataLayout(root).profiles, "politiker");
      return new Map(readdirSync(dir).map((name) => [name, readFileSync(join(dir, name), "utf8")]));
    };
    const all = files(atOnce);
    expect(files(stepwise)).toEqual(all);
    const directory = (root: string) =>
      readFileSync(join(dataLayout(root).profiles, "ausschuesse.json"), "utf8");
    expect(directory(stepwise)).toEqual(directory(atOnce));
    expect(readFileSync(join(dataLayout(stepwise).profiles, "quellstaende.json"), "utf8")).toEqual(
      readFileSync(join(dataLayout(atOnce).profiles, "quellstaende.json"), "utf8"),
    );

    // Stichproben: Wer vor dem 119. Kongress ausschied, fehlt; Rücktritte und Parteiwechsel sind versioniert.
    expect(all.has("G000578.json")).toBe(false); // Matt Gaetz, ausgeschieden 2024
    const versions = (id: string) =>
      profileFile(atOnce, id).profil.map((v) => [
        v.datum,
        v.wert.terms.at(-1)?.end,
        v.wert.terms.at(-1)?.party,
      ]);
    expect(versions("R000595")).toEqual([
      ["2025-01-03", "2029-01-03", "Republican"],
      ["2025-01-21", "2025-01-20", "Republican"], // Marco Rubio, Rücktritt als Senator
    ]);
    expect(versions("K000401")).toEqual([
      ["2025-01-03", "2027-01-03", "Republican"],
      ["2026-03-24", "2027-01-03", "Independent"], // Kevin Kiley, Parteiwechsel
    ]);
    // Übernahme-Stand des 119. Kongresses ist der Stand vom 3. April 2025 (3.807 von 3.870 Sitzen):
    // Verzeichnis und Sitze gelten ab Kongressbeginn, Codes ohne Sitze fehlen, Namen sind die neuen.
    const committees = readCommitteeDirectory(dataLayout(atOnce).profiles);
    const first = committees["119:HSBA"]?.[0];
    expect(first?.datum).toBe("2025-01-03");
    expect(git("-C", remote, "log", "-1", "--format=%s", first?.quellstand.split(":")[1] ?? "")).toBe(
      "upstream 647223f5cf5c335839b6e75481fa6bd64a749deb",
    );
    for (const ghost of ["HSBA01", "HSFA06", "HSHA06", "HSVC", "HSFD", "HSZT", "SSCM39", "SSJU27"])
      expect(committees[`119:${ghost}`]).toBeUndefined();
    expect(committees["119:SSGA20"]?.map((c) => [c.datum, c.wert?.name])).toEqual([
      ["2025-01-03", "Disaster Management, District of Columbia, and Census"],
    ]);
    expect(replay.meldungen.map((m) => m.schluessel)).not.toContainEqual(
      expect.stringMatching(/^profil-ausschuss-ohne-verzeichnis/),
    );

    // Mitgliedschaften: Übernahme-Stand, späterer Amtsantritt, Austritt, Lücke und Rückkehr.
    const seats = (id: string, code: string) =>
      profileFile(atOnce, id).mitgliedschaften[code]?.map((c) => [
        c.datum,
        c.wert?.title ?? c.wert?.rank ?? null,
      ]);
    expect(seats("K000401", "119:HSED14")).toEqual([
      ["2025-01-03", "Chairman"], // eingetragen am 3. April 2025, Übernahme-Stand
      ["2026-03-25", null], // Kevin Kiley verliert seine Sitze, die Quelle trägt es am 25. März nach
      ["2026-07-15", "Chairman"], // Rückkehr behält das Commit-Datum
    ]);
    expect(seats("H001104", "119:SSHR")?.[0]?.[0]).toBe("2025-01-21"); // Jon Husted, Amtsantritt 21. Januar
    // Al Green fehlt im Übernahme-Stand vom 3. April 2025: Sein Sitz gilt erst ab der Rückkehr.
    expect(seats("G000553", "119:HSBA")?.slice(0, 2)).toEqual([
      ["2025-05-13", 7],
      ["2026-07-15", 6],
    ]);

    // Korrekturen wirken beim Lesen; die gespeicherten Änderungen oben bleiben unverändert.
    const periods = (id: string, code: string) =>
      readCopyIn(atOnce)
        .member(id)
        ?.mitgliedschaften.filter((m) => m.code === code)
        .map((m) => [m.von, m.bis, m.seat?.title ?? m.seat?.rank ?? null, m.korrektur?.id ?? null]);
    expect(periods("K000401", "119:HSED14")).toEqual([
      ["2025-01-03", "2026-03-18", "Chairman", null],
      ["2026-03-18", "2026-04-15", null, "kiley-vakanz"],
      ["2026-04-15", "2026-07-15", null, "kiley-wiederwahl"],
      ["2026-07-15", "2027-01-03", "Chairman", null],
    ]);
    expect(periods("G000553", "119:HSBA")?.slice(0, 3)).toEqual([
      ["2025-05-13", "2025-06-01", 7, null],
      ["2025-06-01", "2025-06-15", null, "gl-luecke"],
      ["2025-06-15", "2026-07-15", 7, null],
    ]);
    // Der fehlerhafte Eintrag ohne Anlagedatum wird gemeldet und ignoriert.
    expect(
      readCopyIn(atOnce)
        .listProblems()
        .map((p) => p.schluessel.replace(/:[0-9a-f]{16}$/, ":<hash>"))
        .toSorted(),
    ).toEqual(["korrektur-aufgehoben:kiley-wiederwahl", "korrektur-fehlerhaft:<hash>"]);

    const members = readCopyIn(atOnce).listMembers();
    expect(members.length).toBe(all.size);
    expect(members.find((m) => m.bioguide === "S001150")?.profile.terms.map((t) => t.type)).toEqual(["sen"]);
  }, 60_000);
});
