import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { Modell } from "./api.ts";
import { pakete } from "./auftrag.ts";
import { industries, jurisdiction, recherche } from "./eingabe.ts";
import { echteAdapter, Laufstopp, sprachmodell } from "./modelle.ts";
import { vorlage } from "./testing.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const [paket] = pakete(
  jurisdiction.parse(vorlage("jurisdiction")),
  recherche.parse(vorlage("recherche")),
  industries.parse(vorlage("industries")),
);
if (!paket) throw new Error("Vorlage ohne Ausschuss");
const { signal } = new AbortController();
const modell: Modell = { programm: "claude", modell: "m", effort: "high" };

const antwort = (zuordnung: object = {}) => ({
  ausschuesse: [
    {
      code: "HSXX01",
      zuordnungen: [
        {
          industry: "Marine Shipping",
          begruendung: "Lizenzen entscheiden über den Betrieb.",
          zitat: "No person may operate an inland ferry without a license.",
          ...zuordnung,
        },
      ],
      grund: null,
      unsicher: null,
    },
    { code: "HSXX02", zuordnungen: [], grund: "Keine Firmen betroffen.", unsicher: null },
  ],
});

/** Ein Modell, das der Reihe nach diese Antworten gibt, und die Aufträge, die es bekam. */
function modellMit(...antworten: unknown[]) {
  const auftraege: string[] = [];
  const adapter = sprachmodell(async ({ text }) => {
    auftraege.push(text);
    return antworten[auftraege.length - 1];
  });
  return { auftraege, frage: () => adapter(paket as NonNullable<typeof paket>, modell, signal) };
}

test("Die Quelle kommt aus der Fundstelle des Zitats, auch bei anderen Leer- und Anführungszeichen", async () => {
  const { frage } = modellMit(
    antwort({ zitat: "„No person may operate an\n inland ferry without a license.“" }),
  );
  expect((await frage())[0]?.zuordnungen[0]?.url).toBe("https://example.gov/ferries/markup");
});

test("Nach Fehlern bekommt das Modell sie genannt und darf es einmal berichtigen", async () => {
  const { auftraege, frage } = modellMit(antwort({ zitat: "Ferries are important." }), antwort());
  expect(await frage()).toHaveLength(2);
  expect(auftraege[1]).toContain("steht nicht wörtlich in den Texten");
});

test.each([
  ["eine erfundene Industry", antwort({ industry: "Fähren" }), "steht nicht in der Liste"],
  ["ein erfundenes Zitat", antwort({ zitat: "Ferries are important." }), "nicht wörtlich"],
  ["ein fehlender Ausschuss", { ausschuesse: antwort().ausschuesse.slice(0, 1) }, "HSXX02 fehlt"],
  [
    "ein leerer Ausschuss ohne Grund",
    { ausschuesse: antwort().ausschuesse.map((a) => ({ ...a, grund: null })) },
    "grund fehlt",
  ],
  [
    "mehr als fünf Industries",
    {
      ausschuesse: antwort().ausschuesse.map((a) => ({
        ...a,
        zuordnungen: Array(6).fill(antwort().ausschuesse[0]?.zuordnungen[0]),
      })),
    },
    "erlaubt sind 5",
  ],
  ["Text statt JSON", "Gerne! Hier ist die Zuordnung.", "Falsches Format"],
])("Zweimal %s lässt den Ausschuss scheitern", async (_, falsch, meldung) => {
  await expect(modellMit(falsch, falsch).frage()).rejects.toThrow(meldung);
});

/** Legt ein Ersatzprogramm in den Suchpfad, das Argumente und Eingabe festhält und `skript` ausführt. */
function programm(name: string, skript: string) {
  const ordner = mkdtempSync(join(tmpdir(), "programm-"));
  writeFileSync(
    join(ordner, name),
    `#!${process.execPath}\nconst fs = require("node:fs"); const args = process.argv.slice(2); const eingabe = fs.readFileSync(0, "utf8");\nfs.writeFileSync(${JSON.stringify(join(ordner, "aufruf.json"))}, JSON.stringify({ args, eingabe, key: process.env.ANTHROPIC_API_KEY ?? null }));\n${skript}`,
  );
  chmodSync(join(ordner, name), 0o755);
  vi.stubEnv("PATH", ordner);
  vi.stubEnv("ANTHROPIC_API_KEY", "geheim");
  return () => JSON.parse(readFileSync(join(ordner, "aufruf.json"), "utf8"));
}
const adapter = echteAdapter(() => "schluessel");
const json = JSON.stringify(antwort());

test("Claude Code läuft über das Abo, ohne Werkzeuge, und liefert die strukturierte Antwort", async () => {
  const aufruf = programm("claude", `console.log(JSON.stringify([{}, { structured_output: ${json} }]))`);
  expect(await adapter.claude(paket, modell, signal)).toHaveLength(2);
  const { args, eingabe, key } = aufruf();
  expect(args.join(" ")).toContain("--tools  --model m --effort high");
  expect(eingabe).toBe(paket.auftrag);
  expect(key).toBeNull();
});

test("Codex schreibt seine Antwort in eine Datei", async () => {
  programm("codex", `fs.writeFileSync(args[args.indexOf("-o") + 1], ${JSON.stringify(json)})`);
  expect(await adapter.codex(paket, modell, signal)).toHaveLength(2);
});

test("OpenCode liefert Ereignisse, die Antwort darf in einem Codeblock stehen", async () => {
  const text = `\`\`\`json\n${json}\n\`\`\``;
  programm(
    "opencode",
    `console.log(JSON.stringify({ type: "step_start" })); console.log(JSON.stringify({ type: "text", part: { text: ${JSON.stringify(text)} } }))`,
  );
  expect(await adapter.opencode(paket, modell, signal)).toHaveLength(2);
});

test("Abo-Limit und fehlende Programme stoppen den ganzen Lauf, andere Fehler nicht", async () => {
  programm("claude", `console.log(JSON.stringify({ is_error: true, result: "You've hit your limit" }))`);
  await expect(adapter.claude(paket, modell, signal)).rejects.toThrow(Laufstopp);
  await expect(adapter.codex(paket, modell, signal)).rejects.toThrow(Laufstopp);
  programm("claude", `console.error("Netz weg"); process.exit(1)`);
  await expect(adapter.claude(paket, modell, signal)).rejects.not.toThrow(Laufstopp);
});

test("Jev: Industries ab der Schwelle zählen, die wahrscheinlichste zuerst", async () => {
  const anfragen: { questions: object }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    anfragen.push(JSON.parse(String(init.body)));
    return Response.json({ answers: { i0: { noul: 0.6 }, i1: { noul: 0.49 }, i2: { noul: 0.93 } } });
  });
  const ergebnis = await adapter.jev(paket, { programm: "jev", modell: "jev", effort: null }, signal);
  expect(ergebnis.map((e) => e.code)).toEqual(["HSXX01", "HSXX02"]);
  expect(ergebnis[0]?.zuordnungen).toMatchObject([
    { industry: "Banks - Regional", wahrscheinlichkeit: 0.93 },
    { industry: "Marine Shipping", wahrscheinlichkeit: 0.6 },
  ]);
  expect(Object.keys(anfragen[0]?.questions ?? {})).toHaveLength(3);
});
