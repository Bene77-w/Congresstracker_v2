import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import type { OperationsStatus, PtrFiling, Trade } from "../shared/api.ts";
import { dataLayout } from "../shared/paths.ts";
import { appendJobStatus } from "../storage/job-status.ts";
import { publishReadCopy } from "../storage/read-copy.ts";
import { createApp } from "./app.ts";

let webRoot: string;
const image = { tag: "main", sha: "abc123" };
const newDataRoot = () => mkdtempSync(join(tmpdir(), "ct-data-"));
const app = (dataRoot = newDataRoot(), userId = "ich") => createApp({ webRoot, dataRoot, userId, image });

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
  });
});

describe("Betriebsstatus", () => {
  test("ohne Joblauf gibt es keinen vollständigen Abruf und keine Lesekopie", async () => {
    const res = await app().request("/api/status");
    expect(await res.json()).toEqual({
      lastCompleteFetch: null,
      readCopy: { state: "missing" },
      image,
    } satisfies OperationsStatus);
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
    });
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2026-12-02T06:10:00.000Z", true));
    appendJobStatus(dataLayout(dataRoot).jobStatus, run("2026-12-03T06:10:00.000Z", false));

    const status = (await (await app(dataRoot).request("/api/status")).json()) as OperationsStatus;
    expect(status.lastCompleteFetch).toBe("2026-12-02T06:10:00.000Z");
  });
});

describe("PTR-Meldungen", () => {
  test("ohne Lesekopie antwortet die API mit 503 und einem klaren Hinweis", async () => {
    const res = await app().request("/api/ptr-meldungen");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      fehler: "Noch keine Lesekopie vorhanden. Sie entsteht beim ersten Joblauf.",
    });
  });

  test("liefert die PTR-Meldungen der Lesekopie samt Trades", async () => {
    const dataRoot = mkdtempSync(join(tmpdir(), "ct-data-"));
    const trade = {
      tradeId: "t1",
      ptrId: "p1",
      chamber: "senate",
      link: "https://example.org/ptr/p1/",
      symbol: "ACME",
      senateID: "X000001",
      disclosureDate: "2026-11-20",
      lastName: "Muster",
    } as Trade;
    publishReadCopy(dataLayout(dataRoot).readCopy, "lauf", {
      builtAt: "2026-12-04T06:05:00Z",
      trades: [trade],
    });

    const filings = (await (await app(dataRoot).request("/api/ptr-meldungen")).json()) as PtrFiling[];
    expect(filings).toHaveLength(1);
    expect(filings[0]).toMatchObject({
      ptrId: "p1",
      chamber: "senate",
      disclosureDate: "2026-11-20",
      lastName: "Muster",
    });
    expect(filings[0]?.trades.map((t) => t.symbol)).toEqual(["ACME"]);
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
      await setRead(app(dataRoot, "ich"), { ids: [A], gelesen: true });

      expect(await readIds(app(dataRoot, "ich"))).toEqual([A]);
      expect(await readIds(app(dataRoot, "jemand-anderes"))).toEqual([]);
    });

    test("weist ungültige IDs und unbekannte Bereiche ab, ohne etwas zu schreiben", async () => {
      const server = app();
      const invalid = await setRead(server, { ids: [A, "../x"], gelesen: true });
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toHaveProperty("fehler");
      expect((await setRead(server, { ids: [A] })).status).toBe(400);
      expect((await server.request("/api/gelesen/sonstwas")).status).toBe(404);
      expect(await readIds(server)).toEqual([]);
    });
  });
});
