import { describe, expect, test } from "vitest";
import { readConfig } from "./config.ts";

describe("Konfiguration", () => {
  test("liest Datenwurzel und feste user_id aus der Umgebung", () => {
    const config = readConfig({ CT_DATA_ROOT: "/daten", CT_USER_ID: "nutzer" });
    expect(config).toEqual({
      dataRoot: "/daten",
      userId: "nutzer",
      port: 8080,
      webRoot: "dist/web",
      image: { tag: "lokal", sha: "unbekannt" },
      legislators: "https://github.com/unitedstates/congress-legislators.git",
    });
  });

  test("übernimmt Port und SPA-Verzeichnis, wenn gesetzt", () => {
    const config = readConfig({
      CT_DATA_ROOT: "/daten",
      CT_USER_ID: "nutzer",
      CT_PORT: "9000",
      CT_WEB_ROOT: "/app/web",
    });
    expect(config.port).toBe(9000);
    expect(config.webRoot).toBe("/app/web");
  });

  test("nennt alle fehlenden Einstellungen in einem Fehler", () => {
    expect(() => readConfig({})).toThrow(/CT_DATA_ROOT.*CT_USER_ID/s);
  });

  test("weist einen ungültigen Port ab", () => {
    expect(() => readConfig({ CT_DATA_ROOT: "/d", CT_USER_ID: "u", CT_PORT: "abc" })).toThrow(/CT_PORT/);
  });
});
