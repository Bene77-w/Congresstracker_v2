import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { ablage } from "./ablage.ts";
import type { Endergebnis, Musterfall, Stand, Vergleich } from "./api.ts";
import { createApp } from "./app.ts";
import { type AdapterVerzeichnis, Laufstopp } from "./modelle.ts";
import { erfundeneAdapter, erfundenerAdapter, vorlage } from "./testing.ts";

const OPUS = "claude_claude-opus-5-6_high";
const SONNET = "claude_claude-sonnet-5-6_high";
const JEV = "jev_typesafe-jev-1.14";

function starte(
  adapter: Partial<AdapterVerzeichnis> = {},
  ordner = mkdtempSync(join(tmpdir(), "zuordnung-test-")),
) {
  const { app } = createApp({
    ablage: ablage(ordner),
    adapter: erfundeneAdapter(adapter),
    openrouter: { schluessel: null },
    seite: "gibt-es-nicht",
  });
  const sende = (method: string, pfad: string, body?: unknown) =>
    app.request(`http://localhost${pfad}`, {
      method,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const hole = async <T>(pfad: string) => (await (await sende("GET", pfad)).json()) as T;
  const kongress = "/api/kongresse/120";
  const stand = () => hole<Stand>(kongress);
  return {
    ...{ ordner, app, sende, hole, kongress, stand },
    ruhe: () => vi.waitFor(async () => expect((await stand()).modelle.every((m) => !m.laeuft)).toBe(true)),
    async mitEingabe() {
      for (const art of ["jurisdiction", "recherche", "industries"] as const)
        expect((await sende("POST", "/api/eingabe", vorlage(art))).status).toBe(200);
    },
    async mitMuster(faelle: Musterfall[] = [fall({ muss: ["Marine Shipping"] })]) {
      for (const { code, ...loesung } of faelle)
        expect((await sende("PUT", `${kongress}/muster/${code}`, loesung)).status).toBe(204);
    },
  };
}
const fall = (teil: Partial<Musterfall> = {}): Musterfall => ({
  ...{ code: "HSXX01", muss: [], darf: [], fertig: true },
  ...teil,
});

test("Vom Ablegen der Dateien bis zur Freigabe entsteht ein Mapping", async () => {
  const t = starte();
  await t.mitEingabe();
  expect(await t.stand()).toMatchObject({
    jurisdiction: { hauptausschuesse: 2, zuzuordnen: 3 },
    recherche: { vorgaenge: 1, ohneRecherche: ["SSXX"], unbekannt: [] },
    industries: { quelle: "FMP" },
  });
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: OPUS });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await t.ruhe();
  expect((await t.stand()).pakete.map((p) => p.stand)).toEqual(["fertig", "fertig"]);

  expect((await t.sende("POST", `${t.kongress}/freigabe`)).status).toBe(204);
  const mapping = JSON.parse(readFileSync(join(t.ordner, "120/mapping.json"), "utf8"));
  expect(mapping.ausschuesse).toMatchObject([
    {
      code: "120:HSXX01",
      zuordnungen: [{ industry: "Marine Shipping", url: "https://example.gov/ferries/jurisdiction" }],
    },
    { code: "120:HSXX02", zuordnungen: [], grund: expect.any(String) },
    { code: "120:SSXX", zuordnungen: [] },
  ]);
  expect((await t.stand()).freigabe).toMatchObject({ geaendert: false });
});

test("Eine ungültige Datei nennt die Stelle und ändert nichts", async () => {
  const t = starte();
  const datei = vorlage("recherche");
  datei.ausschuesse[0].vorgaenge[0].belege[1].url = "keine Adresse";
  const antwort = await t.sende("POST", "/api/eingabe", datei);
  expect(antwort.status).toBe(422);
  const { stellen } = (await antwort.json()) as { stellen: string[] };
  expect(stellen).toHaveLength(1);
  expect(stellen[0]).toContain("ausschuesse › 0 › vorgaenge › 0 › belege › 1 › url");
  expect(await t.hole("/api/kongresse")).toEqual([]);
});

test("Modelle starten erst, wenn alle Musterfälle fertig sind, und Antworten bleiben bis dahin verborgen", async () => {
  const t = starte();
  await t.mitEingabe();
  await t.mitMuster([fall(), fall({ code: "HSXX02", fertig: false })]);
  expect((await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "muster" })).status).toBe(
    409,
  );
  expect((await t.sende("GET", `${t.kongress}/vergleich`)).status).toBe(409);
});

test("Der Vergleich zählt richtige, fehlende, falsche und erlaubte Industries", async () => {
  const mit = (...namen: string[]) =>
    (async (paket) =>
      (
        await erfundenerAdapter(
          paket,
          { programm: "jev", modell: "", effort: null },
          new AbortController().signal,
        )
      ).map((e) => ({
        ...e,
        zuordnungen: namen.map((industry) => ({ industry, begruendung: null, zitat: null, url: null })),
      }))) satisfies AdapterVerzeichnis["jev"];
  const t = starte({ jev: mit("Railroads", "Banks - Regional") });
  await t.mitEingabe();
  await t.mitMuster([
    fall({ muss: ["Marine Shipping"], darf: ["Railroads"] }),
    fall({ code: "HSXX02" }), // richtig ist: keine Industry
  ]);
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS, JEV], umfang: "muster" });
  await t.ruhe();
  const { modelle, faelle } = await t.hole<Vergleich>(`${t.kongress}/vergleich`);
  expect(modelle).toEqual([
    { id: OPUS, richtig: 1, fehlend: 0, falsch: 0, komplett: 2, faelle: 2 },
    { id: JEV, richtig: 0, fehlend: 1, falsch: 3, komplett: 0, faelle: 2 },
  ]);
  expect(faelle[0]?.antworten[JEV]).toEqual({
    richtig: [],
    erlaubt: ["Railroads"],
    falsch: ["Banks - Regional"],
    fehlend: ["Marine Shipping"],
  });
  // Der Vergleich bearbeitet nur Hauptausschüsse mit Musterfällen.
  expect((await t.stand()).modelle[0]).toMatchObject({
    muster: { fertig: 1, gesamt: 1 },
    alle: { fertig: 1, gesamt: 2 },
  });
});

test("Am Abo-Limit hält der Lauf an, Fertiges bleibt und ein neuer Start holt nur den Rest", async () => {
  let limit = true;
  const bearbeitet: string[] = [];
  const t = starte({
    claude: async (...frage) => {
      const [paket] = frage;
      if (limit && paket.code === "SSXX") throw new Laufstopp("Abo-Limit bis 18:30 Uhr");
      bearbeitet.push(paket.code);
      return erfundenerAdapter(...frage);
    },
  });
  await t.mitEingabe();
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: OPUS });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await t.ruhe();
  const { modelle, pakete } = await t.stand();
  expect(modelle[0]?.meldung).toBe("Abo-Limit bis 18:30 Uhr");
  expect(pakete.map((p) => p.stand)).toEqual(["fertig", "offen"]);
  expect((await t.sende("POST", `${t.kongress}/freigabe`)).status).toBe(409);

  limit = false;
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await t.ruhe();
  expect(bearbeitet).toEqual(["HSXX", "SSXX"]);
});

test("Ein gescheiterter Hauptausschuss hält die anderen nicht auf und zeigt seinen Fehler", async () => {
  const t = starte({
    claude: async (...frage) => {
      if (frage[0].code === "HSXX") throw new Error("HSXX02 fehlt");
      return erfundenerAdapter(...frage);
    },
  });
  await t.mitEingabe();
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: SONNET });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [SONNET], umfang: "alle" });
  await t.ruhe();
  expect((await t.stand()).pakete).toMatchObject([
    { code: "HSXX", stand: "fehler", fehler: "HSXX02 fehlt" },
    { code: "SSXX", stand: "fertig" },
  ]);
});

test("Nach neuer Recherche gelten nur die Ergebnisse der geänderten Ausschüsse als offen", async () => {
  const t = starte();
  await t.mitEingabe();
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: OPUS });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await t.ruhe();
  const neu = vorlage("recherche");
  neu.ausschuesse[1].kurzfassung = "Neue Erkenntnis zu Leuchttürmen.";
  await t.sende("POST", "/api/eingabe", neu);
  expect((await t.stand()).pakete.map((p) => p.stand)).toEqual(["offen", "fertig"]);
});

test("Der Nutzer ändert Zuordnungen, die Freigabe übernimmt sie und merkt spätere Änderungen", async () => {
  const t = starte();
  await t.mitEingabe();
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: OPUS });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await t.ruhe();
  const aendere = (aenderung: unknown) => t.sende("PUT", `${t.kongress}/zuordnungen/HSXX01`, aenderung);
  const ergaenzt = [{ industry: "Railroads", begruendung: "Eisenbahnfähren" }];
  expect((await aendere({ entfernt: ["Marine Shipping"], ergaenzt })).status).toBe(204);
  await t.sende("POST", `${t.kongress}/freigabe`);
  const [erster] = await t.hole<Endergebnis[]>(`${t.kongress}/zuordnungen`);
  expect(erster?.zuordnungen.map((z) => z.industry)).toEqual(["Railroads"]);
  expect((await t.stand()).freigabe?.geaendert).toBe(false);

  expect((await aendere({ entfernt: [], ergaenzt: [] })).status).toBe(204);
  expect((await t.stand()).freigabe?.geaendert).toBe(true);
  expect((await aendere({ entfernt: [], ergaenzt: [{ industry: "Fähren", begruendung: "x" }] })).status).toBe(
    400,
  );
});

test("Nach einem Modellwechsel gilt eine ergänzte Industry nicht doppelt, und der Grund passt zum Ergebnis", async () => {
  // Sonnet ordnet selbst zu, was der Nutzer bei Opus ergänzt hat.
  const t = starte({
    claude: async (...frage) => {
      const ergebnis = await erfundenerAdapter(...frage);
      if (!frage[1].modell.includes("sonnet")) return ergebnis;
      return ergebnis.map((e) => ({
        ...e,
        zuordnungen: [{ industry: "Railroads", begruendung: "Sonnet", zitat: null, url: null }],
      }));
    },
  });
  await t.mitEingabe();
  await t.mitMuster();
  const ordneZu = async (modell: string) => {
    await t.sende("PUT", `${t.kongress}/auswahl`, { modell });
    await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [modell], umfang: "alle" });
    await t.ruhe();
  };
  const leuchttuerme = async () =>
    (await t.hole<Endergebnis[]>(`${t.kongress}/zuordnungen`)).find((e) => e.code === "HSXX02");
  await ordneZu(OPUS);
  const ergaenzt = [{ industry: "Railroads", begruendung: "Nutzer" }];
  await t.sende("PUT", `${t.kongress}/zuordnungen/HSXX02`, { entfernt: [], ergaenzt });
  expect(await leuchttuerme()).toMatchObject({ zuordnungen: [{ begruendung: "Nutzer" }], grund: null });
  await ordneZu(SONNET);
  expect((await leuchttuerme())?.zuordnungen.map((z) => z.begruendung)).toEqual(["Sonnet"]);
});

test("Mehr als fünf Industries nach einem Modellwechsel verhindern die Freigabe", async () => {
  const viele = ["Banks - Regional", "Railroads"];
  const t = starte({
    claude: async (...frage) =>
      (await erfundenerAdapter(...frage)).map((e) => ({
        ...e,
        zuordnungen: (frage[1].modell.includes("sonnet") ? Array(5).fill("Marine Shipping") : []).map(
          (industry) => ({ industry, begruendung: "x", zitat: null, url: null }),
        ),
      })),
  });
  await t.mitEingabe();
  await t.mitMuster();
  for (const modell of [OPUS, SONNET]) {
    await t.sende("PUT", `${t.kongress}/auswahl`, { modell });
    await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [modell], umfang: "alle" });
    await t.ruhe();
    const ergaenzt = viele.map((industry) => ({ industry, begruendung: "x" }));
    if (modell === OPUS) await t.sende("PUT", `${t.kongress}/zuordnungen/HSXX01`, { entfernt: [], ergaenzt });
  }
  const antwort = await t.sende("POST", `${t.kongress}/freigabe`);
  expect(antwort.status).toBe(409);
  expect(await antwort.text()).toContain("höchstens 5 Industries");
});

test("Der Nutzer hält einen Lauf an, und nach einem Neustart geht es mit dem Rest weiter", async () => {
  const t = starte({
    claude: async (...frage) => {
      const [paket, , signal] = frage;
      if (paket.code === "HSXX") return erfundenerAdapter(...frage);
      return new Promise((_, fehler) => signal.addEventListener("abort", () => fehler(signal.reason)));
    },
  });
  await t.mitEingabe();
  await t.mitMuster();
  await t.sende("PUT", `${t.kongress}/auswahl`, { modell: OPUS });
  await t.sende("POST", `${t.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await vi.waitFor(async () =>
    expect((await t.stand()).pakete.map((p) => p.stand)).toEqual(["fertig", "laeuft"]),
  );
  expect((await t.stand()).modelle[0]?.laeuft).toBe("alle");
  await t.sende("POST", `${t.kongress}/laeufe/anhalten`, { modelle: [OPUS] });
  await t.ruhe();
  expect((await t.stand()).modelle[0]?.meldung).toBeNull();

  const neu = starte({}, t.ordner);
  expect((await neu.stand()).pakete.map((p) => p.stand)).toEqual(["fertig", "offen"]);
  await neu.sende("POST", `${neu.kongress}/laeufe`, { modelle: [OPUS], umfang: "alle" });
  await neu.ruhe();
  expect((await neu.stand()).pakete.map((p) => p.stand)).toEqual(["fertig", "fertig"]);
});

test("Nach neuen Eingabedateien lassen sich veraltete Musterfälle berichtigen oder entfernen", async () => {
  const t = starte();
  await t.mitEingabe();
  await t.mitMuster([
    fall({ code: "SSXX", fertig: false }),
    fall({ muss: ["Marine Shipping"], fertig: false }),
  ]);
  const ohneSenat = vorlage("jurisdiction");
  ohneSenat.ausschuesse = ohneSenat.ausschuesse.filter((a: { code: string }) => a.code !== "SSXX");
  await t.sende("POST", "/api/eingabe", ohneSenat);
  expect((await t.sende("DELETE", `${t.kongress}/muster/SSXX`)).status).toBe(204);
  const umbenannt = vorlage("industries");
  umbenannt.industries = umbenannt.industries.map((i: string) => (i === "Marine Shipping" ? "Shipping" : i));
  await t.sende("POST", "/api/eingabe", umbenannt);
  const setze = async (muss: string[], fertig: boolean) =>
    (await t.sende("PUT", `${t.kongress}/muster/HSXX01`, { muss, darf: [], fertig })).status;
  expect(await setze(["Marine Shipping", "Shipping"], false)).toBe(204);
  expect(await setze(["Marine Shipping"], true)).toBe(400);
  expect(await setze(["Shipping"], true)).toBe(204);
});

test("Andere Websites und fremde Hostnamen erreichen die Steuerung nicht", async () => {
  const { app } = starte();
  const status = async (url: string, headers = {}) => (await app.request(url, { headers })).status;
  expect(await status("http://localhost:8090/api/kongresse")).toBe(200);
  expect(await status("http://localhost:8090/api/kongresse", { origin: "https://example.org" })).toBe(403);
  expect(await status("http://boese.example:8090/api/kongresse")).toBe(403);
});
