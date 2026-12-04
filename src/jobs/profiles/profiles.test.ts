import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import type { ProfileFile } from "../../shared/legislators.ts";
import { dataLayout } from "../../shared/paths.ts";
import { createReadCopySource } from "../../storage/read-copy.ts";
import { runWeeklyJob } from "../jobs.ts";
import {
  createFakeFmp,
  createLegislatorsRepo,
  createTestClock,
  fakeLegislator,
  fakeTrade,
} from "../testing.ts";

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
      "congress-legislators seit 90 Tagen unverändert",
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
    await weekly(atOnce, remote, "2026-12-06T06:00:00Z");

    // Schrittweise: `main` steht bei jedem Lauf ein Stück weiter, wie bei wöchentlichen Läufen.
    const stepwise = newRoot();
    const stepRemote = join(stepwise, "remote.git");
    git("clone", "--quiet", "--bare", bundle, stepRemote);
    for (const [week, step] of [1, 10, 25, 40, commits.length].entries()) {
      git("-C", stepRemote, "update-ref", "refs/heads/main", String(commits[step - 1]));
      await weekly(stepwise, stepRemote, `2026-12-0${week + 1}T06:00:00Z`);
    }

    const files = (root: string) => {
      const dir = join(dataLayout(root).profiles, "politiker");
      return new Map(readdirSync(dir).map((name) => [name, readFileSync(join(dir, name), "utf8")]));
    };
    const all = files(atOnce);
    expect(files(stepwise)).toEqual(all);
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
    const members = readCopyIn(atOnce).listMembers();
    expect(members.length).toBe(all.size);
    expect(members.find((m) => m.bioguide === "S001150")?.profile.terms.map((t) => t.type)).toEqual(["sen"]);
  }, 60_000);
});
