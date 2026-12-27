import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { eingabe } from "./eingabe.ts";

const vorlage = (art: string) =>
  JSON.parse(readFileSync(new URL(`vorlagen/${art}.json`, import.meta.url), "utf8"));

test.each(["jurisdiction", "recherche", "industries"])("Die Vorlage %s erfüllt das Format", (art) => {
  expect(eingabe.safeParse(vorlage(art)).error).toBeUndefined();
});

test("Ein fremder Unterausschuss und ein doppelter Code fallen auf", () => {
  const datei = vorlage("jurisdiction");
  datei.ausschuesse[0].unterausschuesse[0].code = "HSYY01";
  datei.ausschuesse[1].code = "HSXX";
  expect(eingabe.safeParse(datei).error?.issues.map((i) => i.message)).toEqual([
    "HSXX kommt doppelt vor",
    "HSYY01 gehört nicht zu HSXX",
  ]);
});

test("Felder außerhalb des Formats gelangen nicht zum Modell", () => {
  const datei = vorlage("recherche");
  datei.ausschuesse[0].industries = ["Marine Shipping"];
  const gelesen = eingabe.parse(datei);
  expect(gelesen.art === "recherche" && gelesen.ausschuesse[0]).not.toHaveProperty("industries");
});
