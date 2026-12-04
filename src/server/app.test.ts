import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, test } from "vitest";
import { createApp } from "./app.ts";

let webRoot: string;

beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), "ct-web-"));
  writeFileSync(join(webRoot, "index.html"), "<!doctype html><title>SPA</title>");
  mkdirSync(join(webRoot, "assets"));
  writeFileSync(join(webRoot, "assets", "app.js"), "console.log('app')");
});

describe("Dashboard-Server", () => {
  test("liefert die SPA unter der Wurzel aus", async () => {
    const res = await createApp({ webRoot }).request("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<title>SPA</title>");
  });

  test("liefert unbekannte Seitenpfade als SPA aus, damit Direktlinks funktionieren", async () => {
    const res = await createApp({ webRoot }).request("/abgeordnete/X000001?tab=trades");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("<title>SPA</title>");
  });

  test("liefert statische Dateien der SPA aus", async () => {
    const res = await createApp({ webRoot }).request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log('app')");
  });

  test("antwortet auf unbekannte API-Pfade mit 404 als JSON", async () => {
    const res = await createApp({ webRoot }).request("/api/gibt-es-nicht");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ fehler: "Unbekannter API-Pfad: /api/gibt-es-nicht" });
  });

  test("liefert fehlende statische Dateien nicht als SPA aus", async () => {
    const res = await createApp({ webRoot }).request("/assets/fehlt.js");
    expect(res.status).toBe(404);
  });
});
