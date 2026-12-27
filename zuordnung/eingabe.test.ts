import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { eingabe } from "./eingabe.ts";

const muster = () => JSON.parse(readFileSync(new URL("eingabe.beispiel.json", import.meta.url), "utf8"));

test("Das Muster erfüllt das Format", () => {
  expect(eingabe.safeParse(muster()).error).toBeUndefined();
});

test("Ein Unterausschuss eines anderen Hauptausschusses und ein doppelter Code fallen auf", () => {
  const datei = muster();
  datei.zuzuordnen[0].code = "120:HSYY01";
  datei.ausgelassen[0].code = "120:HSXX02";
  expect(eingabe.safeParse(datei).error?.issues.map((i) => i.message)).toEqual([
    "120:HSYY01 gehört nicht zu 120:HSXX",
    "120:HSXX02 kommt doppelt vor",
  ]);
});

test("Felder außerhalb des Formats gelangen nicht zum Modell", () => {
  const datei = muster();
  datei.zuzuordnen[0].industries = ["Marine Shipping"];
  expect(eingabe.parse(datei).zuzuordnen[0]).not.toHaveProperty("industries");
});
