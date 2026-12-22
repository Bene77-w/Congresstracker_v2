import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import type {
  Committee,
  CommitteeDetail,
  CommitteeSummary,
  InboxPage,
  MemberDetail,
  MemberSummary,
  OperationsStatus,
  Problem,
  PtrFiling,
  SecurityDetail,
  Trade,
  TradeDetail,
} from "../shared/api.ts";
import type { ProfileValue } from "../shared/legislators.ts";
import { dataLayout } from "../shared/paths.ts";
import type { ActiveSources, SourceSelection } from "../shared/sources.ts";
import { FAKE_SOURCES, fakeNeutralTrade } from "../shared/testing.ts";
import {
  type CountedTradeListPage,
  NOT_ASSIGNED,
  type SavedFilter,
  type TradeListPage,
  type TradeListQuery,
  type TradeRow,
  tradeListSearch,
} from "../shared/trade-filter.ts";
import { appendJobStatus } from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { readCopyContent } from "../storage/testing.ts";
import { openUserData } from "../storage/user-data.ts";
import { type AppOptions, createApp } from "./app.ts";

let webRoot: string;

/** Alle Trades der Tabelle zum Filter (Standard: alle); kleine Bestände passen auf die erste Seite. */
async function allTradeRows(
  server: { request: (path: string) => Response | Promise<Response> },
  query: TradeListQuery = { status: "alle" },
) {
  const page = (await (
    await server.request(`/api/trades?${tradeListSearch(query)}`)
  ).json()) as TradeListPage;
  expect(page.seiten).toBe(1);
  return page.gruppen.flatMap((g): TradeRow[] => g.zeilen);
}
const image = { tag: "main", sha: "abc123" };
const newDataRoot = () => mkdtempSync(join(tmpdir(), "ct-data-"));
const NOW = new Date("2026-12-04T08:00:00Z");
const app = (dataRoot = newDataRoot(), options: Partial<AppOptions> = {}) =>
  createApp({ webRoot, dataRoot, userId: "ich", image, now: () => NOW, ...options });

beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), "ct-web-"));
  writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>SPA</title>");
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(join(webRoot, "assets", "app.js"), "console.log('app')");
});

describe("Dashboard-Server", () => {
  test("liefert die SPA unter der Wurzel aus", async () => {
    const res = await app().request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>SPA</title>");
    expect(res.headers.get("cache-control")).toBe("no-cache"); // sonst fehlen nach einem neuen Image die Dateien
  });

  test("liefert unbekannte Seitenpfade als SPA aus, damit Direktlinks funktionieren", async () => {
    const res = await app().request("/abgeordnete/X000001?tab=trades");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("<title>SPA</title>");
  });

  test("liefert statische Dateien der SPA aus", async () => {
    const res = await app().request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log('app')");
    expect(res.headers.get("cache-control")).toContain("immutable"); // Hash im Dateinamen
  });

  test("antwortet auf unbekannte API-Pfade mit 404 als JSON", async () => {
    const res = await app().request("/api/gibt-es-nicht");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ fehler: "Unbekannter API-Pfad: /api/gibt-es-nicht" });
  });

  test("liefert fehlende statische Dateien nicht als SPA aus", async () => {
    const res = await app().request("/assets/fehlt.js");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBeNull();
  });
});

describe("Betriebsstatus", () => {
  test("ohne Joblauf gibt es keinen vollständigen Abruf und keine Lesekopie", async () => {
    const res = await app().request("/api/status");
    expect(await res.json()).toEqual({
      lastCompleteFetch: null,
      fetchOverdue: false,
      readCopy: { state: "missing" },
      sources: null,
      image,
    } satisfies OperationsStatus);
  });

  test("letzter vollständiger Abruf nur aus Läufen der Trade-Quelle der Lesekopie; alte Einträge zählen als FMP", async () => {
    const dataRoot = newDataRoot();
    const complete = { vollstaendig: true, zeitgrenze: "2026-11-01", grund: "zeitgrenze erreicht" };
    const run = (ende: string, quellen?: SourceSelection) => ({
      typ: "joblauf" as const,
      lauf: ende,
      art: "taeglich" as const,
      beginn: ende,
      ende,
      ...(quellen && { quellen }),
      abrufe: { house: complete, senate: complete },
      lesekopie: "neu gebaut" as const,
      meldungen: [],
    });
    const other = { name: "erfunden", label: "Erfunden" };
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2026-12-01T06:10:00.000Z"));
    appendJobStatus(
      dataLayout(dataRoot).jobStatus,
      run("2026-12-03T06:10:00.000Z", { trades: "erfunden", kurse: "fmp", sektor: "fmp", kongress: "x" }),
    );
    const publish = (sources: ActiveSources) =>
      publishReadCopy(
        dataLayout(dataRoot).readCopy,
        `lauf-${sources.trades.name}`,
        readCopyContent({
          builtAt: "2026-12-03T06:05:00Z",
          sources,
        }),
      );
    const status = async () =>
      (await (await app(dataRoot).request("/api/status")).json()) as OperationsStatus;

    publish(FAKE_SOURCES);
    expect(await status()).toMatchObject({
      lastCompleteFetch: "2026-12-01T06:10:00.000Z",
      sources: FAKE_SOURCES,
    });

    publish({ ...FAKE_SOURCES, trades: other });
    expect(await status()).toMatchObject({
      lastCompleteFetch: "2026-12-03T06:10:00.000Z",
      sources: { trades: other },
    });
  });

  test("der letzte vollständige Abruf ist das Ende des letzten Laufs mit vollständigen Trade-Abrufen", async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), "ct-data-"));
    const run = (ende: string, senateComplete: boolean) => ({
      typ: "joblauf" as const,
      lauf: ende,
      art: "taeglich" as const,
      beginn: ende,
      ende,
      abrufe: {
        house: { vollstaendig: true, zeitgrenze: "2026-11-01", grund: "zeitgrenze erreicht" },
        senate: { vollstaendig: senateComplete, zeitgrenze: "2026-11-01", grund: "seite fehlgeschlagen" },
      },
      lesekopie: "neu gebaut" as const,
      meldungen: [],
    });
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2026-12-02T06:10:00.000Z", true));
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2026-12-03T06:10:00.000Z", false));

    const status = (await (await app(dataRoot).request("/api/status")).json()) as OperationsStatus;
    expect(status.lastCompleteFetch).toBe("2026-12-02T06:10:00.000Z");
    expect(status.fetchOverdue).toBe(false);

    // 168 Stunden nach dem letzten vollständigen Abruf: rote Anzeige und eine Meldung.
    const later = app(dataRoot, { now: () => new Date("2026-12-09T06:10:01Z") });
    expect(((await (await later.request("/api/status")).json()) as OperationsStatus).fetchOverdue).toBe(true);
    const problems = (await (await later.request("/api/meldungen")).json()) as Problem[];
    expect(problems.map((p) => p.schluessel)).toEqual(["abruf-ueberfaellig:2026-12-02T06:10:00.000Z"]);
  });
});

describe("Meldungen", () => {
  test("vereint Job-Status und Lesekopie, jede Meldung einmal, neueste zuerst", async () => {
    const dataRoot = newDataRoot();
    const problem = (schluessel: string, zeitpunkt: string): Problem => ({
      schluessel,
      zeitpunkt,
      titel: schluessel,
      text: "",
    });
    const run = (lauf: string, meldungen: Problem[]) => ({
      typ: "joblauf" as const,
      lauf,
      art: "taeglich" as const,
      beginn: lauf,
      ende: lauf,
      abrufe: {},
      lesekopie: "fehlgeschlagen" as const,
      meldungen,
    });
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("1", [problem("neubau:1", "2026-12-01T06:00:00Z")]));
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2", [problem("neubau:2", "2026-12-03T06:00:00Z")]));
    publishReadCopy(
      dataLayout(dataRoot).readCopy,
      "lauf",
      readCopyContent({
        builtAt: "2026-12-03T06:00:00Z",
        problems: [problem("neues-feld:x", "2026-12-02T06:00:00Z")],
      }),
    );

    const problems = (await (await app(dataRoot).request("/api/meldungen")).json()) as Problem[];
    expect(problems.map((p) => p.schluessel)).toEqual(["neubau:2", "neues-feld:x", "neubau:1"]);
  });
});

describe("PTR-Meldungen", () => {
  test("ohne Lesekopie antwortet die API mit 503 und einem klaren Hinweis", async () => {
    for (const path of ["/api/ptr-meldungen", "/api/ptr-meldungen/p1", "/api/trades"]) {
      const res = await app().request(path);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({
        fehler: "Noch keine Lesekopie vorhanden. Sie entsteht beim ersten Joblauf.",
      });
    }
  });

  test("liefert die PTR-Meldungen der Lesekopie samt Trades", async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), "ct-data-"));
    const trade = fakeNeutralTrade("t1", {
      ptrId: "p1",
      chamber: "senate",
      link: "https://example.org/ptr/p1/",
      bioguide: null,
    });
    publishReadCopy(
      dataLayout(dataRoot).readCopy,
      "lauf",
      readCopyContent({
        trades: [trade],
      }),
    );

    const inbox = (await (await app(dataRoot).request("/api/ptr-meldungen?ordner=alle")).json()) as InboxPage;
    expect(inbox).toMatchObject({ meldungen: 1, ungelesen: 1, seite: 1, seiten: 1 });
    expect(inbox.eintraege[0]).toMatchObject({
      ptrId: "p1",
      chamber: "senate",
      disclosureDate: "2026-11-20",
      name: "Erika Muster",
      tradeCount: 1,
    });
    expect(inbox.eintraege[0]?.preview.map((t) => t.symbol)).toEqual(["ACME"]);

    const filing = (await (await app(dataRoot).request("/api/ptr-meldungen/p1")).json()) as PtrFiling;
    expect(filing.trades.map((t) => t.symbol)).toEqual(["ACME"]);
    expect((await app(dataRoot).request("/api/ptr-meldungen/p2")).status).toBe(404);
  });

  describe("Bestand mit Menge (#44)", () => {
    // Erfundener Bestand in der Größe des echten (rund 17.500 Trades seit 2025): 1.800 PTR-Meldungen
    // mit je 10 Trades. Die Antworten dürfen nicht mit dem Bestand wachsen.
    const FILINGS = 1_800;
    const PER_FILING = 10;
    const hex = (n: number) => n.toString(16).padStart(16, "0");
    let dataRoot: string;

    beforeAll(() => {
      dataRoot = newDataRoot();
      const trades = Array.from({ length: FILINGS * PER_FILING }, (_, i): Trade => {
        const filing = Math.floor(i / PER_FILING);
        const day = `2026-${String(12 - (filing % 12)).padStart(2, "0")}-01`;
        return fakeNeutralTrade(hex(1_000_000 + i), {
          ptrId: hex(filing),
          chamber: filing % 5 === 0 ? "senate" : "house",
          link: `https://example.org/ptr/${filing}.pdf`,
          bioguide: null,
          symbol: `SYM${i % 400}`,
          politicianId: null,
          disclosureDate: day,
          transactionDate: day,
          name: `Erika Muster${filing % 300}`,
          owner: "selbst",
          description: `Erfundene Firma ${i % 400}`,
          type: i % 3 === 0 ? "verkauf" : "kauf",
          original: {
            type: i % 3 === 0 ? "Sale" : "Purchase",
            amount: "$1,001 - $15,000",
            assetType: "Stock",
            owner: "Self",
          },
        });
      });
      publishReadCopy(
        dataLayout(dataRoot).readCopy,
        "lauf",
        readCopyContent({
          trades,
        }),
      );
    });

    const get = async <T>(path: string) => {
      const response = await app(dataRoot).request(path);
      const text = await response.text();
      return { status: response.status, kb: text.length / 1024, body: JSON.parse(text) as T };
    };

    test("der Posteingang liefert eine Seite, je PTR-Meldung nur Kopf und Vorschau", async () => {
      const list = await get<InboxPage>("/api/ptr-meldungen?ordner=alle");
      expect(list.body).toMatchObject({ meldungen: FILINGS, ungelesen: FILINGS, seite: 1, seiten: 18 });
      expect(list.body.eintraege).toHaveLength(100);
      expect(list.body.eintraege[0]).not.toHaveProperty("trades");
      expect(list.body.eintraege[0]?.tradeCount).toBe(PER_FILING);
      expect(list.body.eintraege[0]?.preview).toHaveLength(6);
      expect(list.kb).toBeLessThan(100); // unter 1 KB je Meldung, unabhängig von ihren Trades

      const second = await get<InboxPage>("/api/ptr-meldungen?ordner=alle&seite=2");
      const ids = [...list.body.eintraege, ...second.body.eintraege].map((f) => f.ptrId);
      expect(new Set(ids).size).toBe(200);
      const behind = await get<InboxPage>("/api/ptr-meldungen?ordner=alle&seite=99");
      expect(behind.body.seite).toBe(18);
      expect((await app(dataRoot).request("/api/ptr-meldungen?ordner=sonstwas")).status).toBe(400);

      const filing = await get<PtrFiling>(`/api/ptr-meldungen/${hex(7)}`);
      expect(filing.body.trades).toHaveLength(PER_FILING);
    });

    test("die Trade-Tabelle liefert eine Seite mit höchstens 100 Trades, auf Anfrage Zähler über den ganzen Bestand", async () => {
      const first = await get<CountedTradeListPage>("/api/trades?zaehler=true");
      expect(first.body).toMatchObject({ trades: FILINGS * PER_FILING, seite: 1, seiten: 180 });
      expect(first.body.gruppen.flatMap((g) => g.zeilen)).toHaveLength(100);
      expect(first.body.zaehler.status).toEqual({ neu: 18_000, alle: 18_000 });
      expect(first.kb).toBeLessThan(200);

      const filtered = await get<CountedTradeListPage>(
        `/api/trades?kammer=${encodeURIComponent('["senate"]')}&seite=4&zaehler=true`,
      );
      expect(filtered.body).toMatchObject({ trades: 3_600, seite: 4, seiten: 36 });
      expect(filtered.body.gruppen[0]?.zeilen[0]?.trade.chamber).toBe("senate");
      expect(filtered.body.zaehler.facets.kammer).toEqual([
        ["house", 14_400],
        ["senate", 3_600],
      ]);

      // Fest gefilterte Listen (Profil, Ausschuss) bekommen keine Zähler.
      const plain = await get<TradeListPage>(`/api/trades?kammer=${encodeURIComponent('["senate"]')}`);
      expect(plain.body).not.toHaveProperty("zaehler");
      expect(plain.kb).toBeLessThan(first.kb);
    });

    test("„neu“ folgt dem Gelesen-Status des Nutzers", async () => {
      const server = app(dataRoot, { userId: "leser" });
      await server.request("/api/gelesen/ptr", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ids: [hex(0), hex(1)], gelesen: true }),
      });
      const page = (await (await server.request("/api/trades?zaehler=true")).json()) as CountedTradeListPage;
      expect(page.trades).toBe(17_980);
      expect(page.zaehler.status).toEqual({ neu: 17_980, alle: 18_000 });
      const shown = new Set(page.gruppen.flatMap((g) => g.zeilen.map((r) => r.trade.ptrId)));
      expect(shown.has(hex(0)) || shown.has(hex(1))).toBe(false);
    });

    test("„Neu“ zeigt nur ungelesene, „Alle als gelesen markieren“ gilt für alle Seiten", async () => {
      const server = app(dataRoot, { userId: "aufräumer" });
      const post = (path: string, body: unknown) =>
        server.request(path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      const inbox = async (folder: string) =>
        (await (await server.request(`/api/ptr-meldungen?ordner=${folder}`)).json()) as InboxPage;
      const first = (await inbox("neu")).eintraege[0]?.ptrId as string;
      await post("/api/gelesen/ptr", { ids: [first], gelesen: true });
      const neu = await inbox("neu");
      expect(neu).toMatchObject({ meldungen: FILINGS - 1, ungelesen: FILINGS - 1 });
      expect(neu.eintraege.map((f) => f.ptrId)).not.toContain(first);
      expect(await inbox("alle")).toMatchObject({ meldungen: FILINGS, ungelesen: FILINGS - 1 });

      // Ein anderer Stand enthält womöglich Meldungen, die der Nutzer nie gesehen hat.
      expect((await post("/api/ptr-meldungen/gelesen", {})).status).toBe(400);
      expect((await post("/api/ptr-meldungen/gelesen", { stand: "veraltet" })).status).toBe(409);
      expect((await inbox("neu")).meldungen).toBe(FILINGS - 1);

      expect((await post("/api/ptr-meldungen/gelesen", { stand: neu.stand })).status).toBe(204);
      expect(await inbox("neu")).toMatchObject({ meldungen: 0, seite: 1, seiten: 1, eintraege: [] });
      expect(await inbox("alle")).toMatchObject({ meldungen: FILINGS, ungelesen: 0 });
    });

    test("komprimiert Antworten, wenn der Browser es anbietet", async () => {
      const response = await app(dataRoot).request("/api/ptr-meldungen?ordner=alle", {
        headers: { "accept-encoding": "gzip" },
      });
      expect(response.headers.get("content-encoding")).toBe("gzip");
      const raw = await new Response(response.body).arrayBuffer();
      expect(raw.byteLength / 1024).toBeLessThan(20);
    });
  });

  describe("Gelesen-Status", () => {
    const A = "aaaaaaaaaaaaaaaa";
    const B = "bbbbbbbbbbbbbbbb";
    const setRead = (server: ReturnType<typeof app>, body: unknown) =>
      server.request("/api/gelesen/ptr", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const readIds = async (server: ReturnType<typeof app>) =>
      (await (await server.request("/api/gelesen/ptr")).json()) as string[];

    test("setzt gelesen für viele PTR-Meldungen auf einmal und setzt einzelne zurück", async () => {
      const server = app();
      expect(await readIds(server)).toEqual([]);

      expect((await setRead(server, { ids: [A, B], gelesen: true })).status).toBe(204);
      expect(await readIds(server)).toEqual([A, B]);

      expect((await setRead(server, { ids: [A], gelesen: false })).status).toBe(204);
      expect(await readIds(server)).toEqual([B]);
    });

    test("gilt je user_id und übersteht einen Neustart des Servers", async () => {
      const dataRoot = newDataRoot();
      await setRead(app(dataRoot), { ids: [A], gelesen: true });

      expect(await readIds(app(dataRoot))).toEqual([A]);
      expect(await readIds(app(dataRoot, { userId: "jemand-anderes" }))).toEqual([]);
    });

    test("weist ungültige IDs und unbekannte Bereiche ab, ohne etwas zu schreiben", async () => {
      const server = app();
      const invalid = await setRead(server, { ids: [A, "../x"], gelesen: true });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toHaveProperty("fehler");
      expect((await setRead(server, { ids: [A] })).status).toBe(400);
      const asText = await server.request("/api/gelesen/ptr", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: JSON.stringify({ ids: [A], gelesen: true }),
      });
      expect(asText.status).toBe(415); // eine fremde Seite käme so ohne CORS-Vorabfrage durch
      expect((await server.request("/api/gelesen/sonstwas")).status).toBe(404);
      expect(await readIds(server)).toEqual([]);
    });
  });
});

describe("Abgeordnete und Ausschüsse", () => {
  const profile = (last: string, end: string): ProfileValue => ({
    name: { first: "Erika", last },
    terms: [{ type: "rep", start: "2025-01-03", end, state: "CA", district: 1, party: "Democrat" }],
  });
  const trade = (tradeId: string, bioguide: string | null, disclosureDate: string, transactionDate = "") =>
    fakeNeutralTrade(tradeId, { ptrId: tradeId, bioguide, disclosureDate, transactionDate });
  const committee = (code: string, name: string, oberausschuss: string | null = null): Committee => ({
    code,
    name,
    kammer: "house",
    oberausschuss,
    aktiv: true,
  });

  function withMembers() {
    const dataRoot = newDataRoot();
    publishReadCopy(
      dataLayout(dataRoot).readCopy,
      "lauf",
      readCopyContent({
        members: [
          { bioguide: "X000001", profile: profile("Muster", "2027-01-03") },
          { bioguide: "Y000002", profile: profile("Ausgeschieden", "2025-06-30") },
        ],
        committees: [committee("119:HSAG", "Agriculture"), committee("119:HSAG15", "Forestry", "119:HSAG")],
        memberships: [
          {
            bioguide: "X000001",
            code: "119:HSAG",
            von: "2025-01-03",
            bis: "2026-03-01",
            seat: { side: "majority" },
            korrektur: null,
          },
          {
            bioguide: "X000001",
            code: "119:HSAG",
            von: "2026-03-01",
            bis: "2027-01-03",
            seat: { side: "majority", rank: 1, title: "Chairman" },
            korrektur: { id: "k1", beleg: "https://clerk.house.gov/", notiz: "Vorsitz laut Clerk" },
          },
          {
            bioguide: "Y000002",
            code: "119:HSAG",
            von: "2025-01-03",
            bis: "2025-06-30",
            seat: { side: "minority" },
            korrektur: null,
          },
        ],
        trades: [
          { ...trade("t1", "X000001", "2026-11-01", "2026-10-30"), type: "verkauf" },
          trade("t2", "X000001", "2026-11-20"),
          trade("t3", null, "2026-11-21", "2026-11-01"),
          trade("t4", "Y000002", "2025-03-10", "2025-03-01"),
          trade("t5", "Y000002", "2025-08-10", "2025-08-01"),
        ],
      }),
    );
    return app(dataRoot);
  }

  test("listet alle Mitglieder mit Amtsstatus und Zahl der Trades, auch ausgeschiedene ohne Trades", async () => {
    const members = (await (await withMembers().request("/api/abgeordnete")).json()) as MemberSummary[];
    expect(members.map((m) => [m.bioguide, m.serving, m.tradeCount])).toEqual([
      ["X000001", true, 2],
      ["Y000002", false, 2],
    ]);
  });

  test("liefert ein Profil mit Kennzahlen seiner Trades, die Trade-Liste je Person; unbekannte ID ergibt 404", async () => {
    const server = withMembers();
    const detail = (await (await server.request("/api/abgeordnete/X000001")).json()) as MemberDetail;
    expect(detail.profile.name.last).toBe("Muster");
    expect(detail.kennzahlen).toEqual({
      trades: 2,
      ptrMeldungen: 2,
      kaeufe: 1,
      verkaeufe: 1,
      letzteMeldung: "2026-11-20",
    });
    const trades = await allTradeRows(server, { status: "alle", person: ["X000001"] });
    expect(trades.map((r) => r.trade.tradeId)).toEqual(["t2", "t1"]);
    const unassigned = await allTradeRows(server, { status: "alle", person: [NOT_ASSIGNED] });
    expect(unassigned.map((r) => r.trade.tradeId)).toEqual(["t3"]);
    expect(
      detail.mitgliedschaften.map((m) => [m.committee.name, m.von, m.seat?.title, m.korrektur?.id]),
    ).toEqual([
      ["Agriculture", "2025-01-03", undefined, undefined],
      ["Agriculture", "2026-03-01", "Chairman", "k1"],
    ]);
    expect((await server.request("/api/abgeordnete/Z000003")).status).toBe(404);
  });

  test("listet die Ausschüsse mit der Zahl der heutigen Mitglieder", async () => {
    const list = (await (await withMembers().request("/api/ausschuesse")).json()) as CommitteeSummary[];
    expect(list.map((c) => [c.code, c.oberausschuss, c.mitglieder])).toEqual([
      ["119:HSAG", null, 1],
      ["119:HSAG15", "119:HSAG", 0],
    ]);
  });

  test("Ausschuss-Seite: Unterausschüsse, Mitglieder mit Zeitraum, Trades nur während der Mitgliedschaft", async () => {
    const server = withMembers();
    const detail = (await (
      await server.request(`/api/ausschuesse/${encodeURIComponent("119:HSAG")}`)
    ).json()) as CommitteeDetail;
    expect(detail.parent).toBeNull();
    expect(detail.unterausschuesse.map((c) => c.code)).toEqual(["119:HSAG15"]);
    expect(detail.mitglieder.map((m) => [m.bioguide, m.von, m.bis, m.aktuell])).toEqual([
      ["X000001", "2025-01-03", "2026-03-01", false],
      ["Y000002", "2025-01-03", "2025-06-30", false],
      ["X000001", "2026-03-01", "2027-01-03", true],
    ]);
    const trades = await allTradeRows(server, { status: "alle", ausschuss: ["119:HSAG"] });
    expect(trades.map((r) => r.trade.tradeId)).toEqual(["t1", "t4"]);

    const sub = (await (await server.request("/api/ausschuesse/119:HSAG15")).json()) as CommitteeDetail;
    expect(sub.parent?.name).toBe("Agriculture");
    expect((await server.request("/api/ausschuesse/119:XXXX")).status).toBe(404);
  });

  test("Ausschuss am Handelsdatum: dieselben korrigierten Zeiträume wie die Ausschuss-Seite, je Trade", async () => {
    const server = withMembers();
    const rows = await allTradeRows(server);
    // t1 fällt in den durch Korrektur k1 festgelegten Zeitraum, t5 liegt nach dem Austritt, t2 hat
    // kein Handelsdatum und t3 kein Profil.
    expect(Object.fromEntries(rows.map((r) => [r.trade.tradeId, r.committees]))).toEqual({
      t1: ["119:HSAG"],
      t2: [],
      t3: [],
      t4: ["119:HSAG"],
      t5: [],
    });

    const t1 = (await (await server.request("/api/trades/t1")).json()) as TradeDetail;
    expect(t1.mitgliedschaften).toMatchObject([
      {
        code: "119:HSAG",
        seat: { title: "Chairman" },
        korrektur: { id: "k1" },
        committee: { name: "Agriculture" },
      },
    ]);
    expect(((await (await server.request("/api/trades/t5")).json()) as TradeDetail).mitgliedschaften).toEqual(
      [],
    );
  });
});

describe("Gespeicherte Filter", () => {
  const A = "aaaaaaaaaaaaaaaa";
  const B = "bbbbbbbbbbbbbbbb";
  const send = (server: ReturnType<typeof app>, method: "PUT" | "DELETE", id: string, body?: unknown) =>
    server.request(`/api/filter/${id}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
  const list = async (server: ReturnType<typeof app>) =>
    (await (await server.request("/api/filter")).json()) as SavedFilter[];

  test("legt Filter an, benennt sie um und löscht sie, nach Namen geordnet", async () => {
    const server = app();
    expect(await list(server)).toEqual([]);

    const kaeufe = { name: "Käufe im House", filter: { kammer: ["house"], typ: ["kauf"] } };
    expect((await send(server, "PUT", A, kaeufe)).status).toBe(204);
    expect((await send(server, "PUT", A, kaeufe)).status).toBe(204); // Wiederholung legt nichts doppelt an
    await send(server, "PUT", B, { name: "Alle nach Person", filter: { status: "alle", gruppe: "person" } });
    expect(await list(server)).toEqual([
      { id: B, name: "Alle nach Person", filter: { status: "alle", gruppe: "person" } },
      { id: A, ...kaeufe },
    ]);

    expect((await send(server, "PUT", A, { ...kaeufe, name: "  Zukäufe  " })).status).toBe(204);
    expect((await list(server)).map((f) => f.name)).toEqual(["Alle nach Person", "Zukäufe"]);

    expect((await send(server, "DELETE", B)).status).toBe(204);
    expect(await list(server)).toEqual([{ id: A, ...kaeufe, name: "Zukäufe" }]);
  });

  test("alte Werte in gespeicherten Filtern und Abfragen werden übersetzt, die Nutzerdaten bleiben", async () => {
    const dataRoot = newDataRoot();
    const trades = [
      fakeNeutralTrade("p", { ptrId: "p1" }),
      fakeNeutralTrade("s", { ptrId: "p1", type: "verkauf" }),
      fakeNeutralTrade("x", { ptrId: "p2", type: "sonstiges", amount: { von: 823.45, bis: 823.45 } }),
    ];
    publishReadCopy(
      dataLayout(dataRoot).readCopy,
      "lauf",
      readCopyContent({
        trades,
      }),
    );
    const stored = JSON.stringify({
      name: "Alt",
      filter: { typ: ["Purchase", "Sale (Full)"], betrag: ["$1,001 - $15,000"] },
    });
    const userData = openUserData(dataLayout(dataRoot).userData);
    userData.write("ich", "filter", [A], stored);

    expect(await list(app(dataRoot))).toEqual([
      { id: A, name: "Alt", filter: { typ: ["kauf", "verkauf"], betrag: ["1001-15000"] } },
    ]);
    expect(userData.entries("ich", "filter")).toEqual([{ key: A, value: stored }]);

    const hits = async (query: Record<string, string[]>) => {
      const search = tradeListSearch({ status: "alle", ...query });
      const page = (await (await app(dataRoot).request(`/api/trades?${search}`)).json()) as TradeListPage;
      return page.gruppen.flatMap((g) => g.zeilen.map((r) => r.trade.tradeId)).sort();
    };
    expect(await hits({ typ: ["Purchase"] })).toEqual(["p"]);
    expect(await hits({ typ: ["Sale"] })).toEqual(["s"]);
    expect(await hits({ typ: ["receive"] })).toEqual(["x"]);
    expect(await hits({ betrag: ["$1,001 - $15,000"] })).toEqual(["p", "s"]);
    expect(await hits({ betrag: ["$5.00"] })).toEqual(["x"]);
  });

  test("gelten je user_id und überstehen einen Neustart des Servers", async () => {
    const dataRoot = newDataRoot();
    await send(app(dataRoot), "PUT", A, { name: "Senat", filter: { kammer: ["senate"] } });

    expect(await list(app(dataRoot))).toEqual([{ id: A, name: "Senat", filter: { kammer: ["senate"] } }]);
    expect(await list(app(dataRoot, { userId: "jemand-anderes" }))).toEqual([]);
  });

  test("weist ungültige IDs, leere Namen, unbekannte Filter und Text statt JSON ab, ohne etwas zu schreiben", async () => {
    const server = app();
    const valid = { name: "Senat", filter: { kammer: ["senate"] } };
    expect((await send(server, "PUT", "keine-hex-id", valid)).status).toBe(400);
    expect((await send(server, "PUT", A, { ...valid, name: "   " })).status).toBe(400);
    const unknown = await send(server, "PUT", A, { ...valid, filter: { kammer: ["mond"] } });
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toHaveProperty("fehler");
    expect((await send(server, "PUT", A, { ...valid, filter: { sonstwas: 1 } })).status).toBe(400);
    const asText = await server.request(`/api/filter/${A}`, {
      method: "PUT",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify(valid),
    });
    expect(asText.status).toBe(415);
    expect(await list(server)).toEqual([]);
  });
});

describe("Trade- und Wertpapier-Seite", () => {
  const base = { ptrId: "p1", link: "https://example.org/ptr/p1.pdf" };
  const stock = fakeNeutralTrade("a".repeat(16), { ...base, symbol: "OLDCO", transactionDate: "2026-01-02" });
  const bond = fakeNeutralTrade("b".repeat(16), {
    ...base,
    symbol: null,
    assetType: "anleihe",
    bioguide: null,
  });
  const other = fakeNeutralTrade("c".repeat(16), { ...base, ptrId: "p2", symbol: "ACME" });
  /** Government Securities mit Symbol: Anleihe, also keine Rendite (Spec #49). */
  const treasury = fakeNeutralTrade("9".repeat(16), {
    ptrId: "p5",
    bioguide: null,
    symbol: "TBILL",
    assetType: "anleihe",
    original: {
      type: "Purchase",
      amount: "$1,001 - $15,000",
      assetType: "Government Securities",
      owner: null,
    },
  });
  const renamed = {
    ...stock,
    ptrId: "p3",
    tradeId: "d".repeat(16),
    symbol: "NEWCO",
    transactionDate: "2026-07-01",
  };
  /** OLDCO nach dem Tickerwechsel neu vergeben: ein anderes Wertpapier, ohne Profil. */
  const reused = {
    ...stock,
    ptrId: "p4",
    tradeId: "e".repeat(16),
    bioguide: null,
    transactionDate: "2026-08-03",
  };
  const classification = (sector: string) => ({
    sector,
    industry: "Erfundene Industrie",
    sicCode: "1234",
    sicDescription: "Erfundene SIC-Beschreibung",
    isEtf: false,
    isFund: false,
    isAdr: false,
    isActivelyTrading: true,
    cik: "0000000001",
    cusip: "000000001",
    isin: "US0000000001",
  });
  const history = [
    { seit: "2026-03-01T06:10:00.000Z", wert: classification("Technology") },
    { seit: "2026-06-07T06:10:00.000Z", wert: classification("Industrials") },
  ];
  /** Verlauf unter dem alten Symbol, abgerufen vor dem Tickerwechsel OLDCO → NEWCO. */
  const oldHistory = [{ seit: "2025-06-01T06:10:00.000Z", wert: classification("Energy") }];
  /** Verlauf des neuen Inhabers von OLDCO, abgerufen nach dem Tickerwechsel am 2026-06-01. */
  const reusedHistory = [{ seit: "2026-07-06T06:10:00.000Z", wert: classification("Health Care") }];
  const points = (closes: number[]) => closes.map((close, i) => ({ date: `2026-0${i + 1}-02`, close }));
  let dataRoot: string;
  beforeAll(() => {
    dataRoot = newDataRoot();
    publishReadCopy(
      dataLayout(dataRoot).readCopy,
      "lauf",
      readCopyContent({
        members: [
          {
            bioguide: "X000001",
            profile: {
              name: { first: "Erika", last: "Muster" },
              terms: [{ type: "rep", start: "2025-01-03", end: "2027-01-03", state: "CA", district: 1 }],
            },
          },
        ],
        trades: [stock, bond, other, renamed, reused, treasury],
        prices: {
          series: new Map([
            ["NEWCO", points([100, 110, 120, 150])],
            // Kurse des neuen Inhabers von OLDCO.
            [
              "OLDCO",
              [
                { date: "2026-08-03", close: 20 },
                { date: "2026-08-04", close: 30 },
              ],
            ],
            ["^GSPC", points([50, 50, 55, 60])],
          ]),
          changes: [{ alt: "OLDCO", neu: "NEWCO", datum: "2026-06-01" }],
        },
        classifications: new Map([
          ["OLDCO", [...oldHistory, ...reusedHistory]],
          ["NEWCO", history],
        ]),
      }),
    );
  });
  const detail = async (id: string) =>
    (await (await app(dataRoot).request(`/api/trades/${id}`)).json()) as TradeDetail;

  test("liefert den Trade, die übrigen Trades seiner PTR-Meldung und die Rendite gegen ^GSPC", async () => {
    const { trade, otherTrades, noPriceReason, prices } = await detail(stock.tradeId);
    expect(trade.symbol).toBe("OLDCO");
    expect(otherTrades.map((t) => t.tradeId)).toEqual([bond.tradeId]);
    // Handel am 2026-01-02 vor dem Tickerwechsel: Es gilt der Stand des alten Symbols.
    expect((await detail(stock.tradeId)).classification?.sector).toBe("Energy");
    expect((await detail(renamed.tradeId)).classification?.sector).toBe("Industrials");
    expect(noPriceReason).toBeNull();
    expect(prices?.symbol).toBe("NEWCO"); // Tickerwechsel nach dem Handelsdatum
    expect(prices?.stock).toHaveLength(4);
    // Start 2026-01-02; 30 Tage → 2026-02-01, letzter Kurs davor 2026-01-02; 90 Tage → 2026-04-02.
    expect(prices?.returns?.horizons.map((h) => h.span && [h.span.endDate, h.span.stock])).toEqual([
      ["2026-01-02", 0],
      ["2026-04-02", 0.5],
      null,
    ]);
    expect(prices?.returns?.untilLatest).toEqual({
      endDate: "2026-04-02",
      stock: 0.5,
      index: expect.closeTo(0.2),
      difference: expect.closeTo(0.3),
    });
  });

  test("ein Trade am oder nach dem Tickerwechsel behält sein Symbol", async () => {
    const { prices, classification } = await detail(reused.tradeId);
    expect(prices?.symbol).toBe("OLDCO");
    expect(prices?.stock.map((p) => p.date)).toEqual(["2026-08-03", "2026-08-04"]);
    expect(prices?.returns?.untilLatest).toMatchObject({ endDate: "2026-08-04", stock: 0.5 });
    expect(classification?.sector).toBe("Health Care");
  });

  test("ohne Symbol oder bei Anleihen gibt es einen Hinweis statt Kursen, unbekannte Trades sind 404", async () => {
    const { noPriceReason, prices } = await detail(bond.tradeId);
    expect(noPriceReason).toMatch(/ohne Symbol/);
    expect(prices).toBeNull();
    // Ohne Kurse (FMP liefert nichts) bleibt die Reihe leer, ohne Fehler.
    expect((await detail(other.tradeId)).prices).toMatchObject({ symbol: "ACME", stock: [], returns: null });
    expect((await app(dataRoot).request("/api/trades/ffffffffffffffff")).status).toBe(404);
    expect((await detail(bond.tradeId)).classification).toBeNull();
    // Government Securities sind eine Anleihe: kein Kurs, auch mit Symbol.
    expect(await detail(treasury.tradeId)).toMatchObject({
      noPriceReason: expect.stringMatching(/Anleihe/),
      prices: null,
    });
  });

  test("Kontext der Trade-Tabelle: Sektor am Handelsdatum und Rendite bis zum letzten Kurs wie auf der Trade-Seite", async () => {
    const rows = new Map((await allTradeRows(app(dataRoot))).map((r) => [r.trade.tradeId, r]));
    expect(rows.get(stock.tradeId)).toMatchObject({
      committees: [],
      sector: "Energy",
      returns: (await detail(stock.tradeId)).prices?.returns?.untilLatest,
    });
    expect(rows.get(stock.tradeId)?.returns).toMatchObject({ endDate: "2026-04-02", stock: 0.5 });
    // Handel 2026-07-01 nach dem letzten Kurs: Start und Ende am 2026-04-02, für Aktie und ^GSPC.
    expect(rows.get(renamed.tradeId)).toMatchObject({
      sector: "Industrials",
      returns: { endDate: "2026-04-02", stock: 0, index: 0, difference: 0 },
    });
    // Ohne Kurse oder bei Anleihen ist keine Rendite berechenbar, ohne Klassifikation kein Sektor.
    expect(rows.get(other.tradeId)).toMatchObject({ sector: null, returns: null });
    expect(rows.get(bond.tradeId)).toMatchObject({ sector: null, returns: null });
  });

  test("das Profil zeigt die Sektor-Aufteilung seiner Trades, ohne Angabe zuletzt", async () => {
    const member = (await (await app(dataRoot).request("/api/abgeordnete/X000001")).json()) as MemberDetail;
    expect(member.sektoren).toEqual([
      { sektor: "Energy", trades: 1 },
      { sektor: "Industrials", trades: 1 },
      { sektor: null, trades: 1 },
    ]);
  });

  test("Wertpapier-Seite: Klassifikationsverlauf, Kurse und alle Trades, auch unter dem alten Symbol", async () => {
    const security = async (symbol: string) =>
      (await (await app(dataRoot).request(`/api/wertpapiere/${symbol}`)).json()) as SecurityDetail;
    const renamedSecurity = await security("NEWCO");
    expect(renamedSecurity.fetchedSymbol).toBe("NEWCO");
    // Verlauf vor und nach dem Tickerwechsel, vom alten Symbol nur die Stände davor.
    expect(renamedSecurity.classification).toEqual([...oldHistory, ...history]);
    expect(renamedSecurity.trades.map((t) => t.tradeId).sort()).toEqual([stock.tradeId, renamed.tradeId]);
    expect(renamedSecurity.stock).toHaveLength(4);
    expect(renamedSecurity.index).toHaveLength(4);
    // Ein Link mit dem alten Symbol führt zum Wertpapier seines jüngsten Trades, hier zum neuen Inhaber.
    expect(await security("OLDCO")).toMatchObject({
      symbol: "OLDCO",
      fetchedSymbol: "OLDCO",
      classification: reusedHistory,
      trades: [reused],
    });
    expect(await security("ACME")).toMatchObject({ classification: [], stock: [], trades: [other] });
    expect((await app(dataRoot).request("/api/wertpapiere/GIBTSNICHT")).status).toBe(404);
  });
});
