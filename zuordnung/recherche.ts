// Recherche für die Zuordnung (Spec #87): je Hauptausschuss eine frische Headless-Session von Claude
// Code ohne Dateizugriff, nur mit Websuche. Fertige Ergebnisse bleiben, ein neuer Start holt Fehlendes.
//
//   node zuordnung/recherche.ts <ausschuesse.json> <texte> <ziel> [--modell m] [--effort e] [--parallel n] [--liste] [CODE ...]
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type CommitteeDirectory, latestCommittee } from "../src/shared/committees.ts";

const KONGRESS = 119;
const TIMEOUT_MS = 30 * 60_000;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    modell: { type: "string", default: "claude-sonnet-5-6" },
    effort: { type: "string", default: "medium" },
    parallel: { type: "string", default: "1" },
    /** Zeigt nur die Pakete und ob ein Zuständigkeitstext vorliegt. */
    liste: { type: "boolean", default: false },
  },
});
const [verzeichnis, texte, ziel, ...codes] = positionals;
if (!verzeichnis || !texte || !ziel) throw new Error("Aufruf: <ausschuesse.json> <texte> <ziel> [CODE ...]");

interface Einheit {
  code: string;
  name: string;
}

const directory = JSON.parse(readFileSync(verzeichnis, "utf8")) as CommitteeDirectory;
const aktive = Object.entries(directory).flatMap(([code, changes]) => {
  const c = latestCommittee(changes);
  return code.startsWith(`${KONGRESS}:`) && c?.aktiv ? [{ ...c, code }] : [];
});
const pakete = aktive
  .filter((c) => !c.oberausschuss)
  .map((haupt) => ({
    code: haupt.code,
    kammer: haupt.kammer,
    einheiten: [haupt, ...aktive.filter((c) => c.oberausschuss === haupt.code)].map(
      ({ code, name }): Einheit => ({ code, name }),
    ),
  }))
  .filter((p) => codes.length === 0 || codes.includes(p.code.slice(4)));

const wort = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[’']/g, "")
    .split(/[^a-z]+/)
    .filter(
      (w) =>
        w &&
        !/^(house|senate|joint|committee|on|the|of|and|select|permanent|special|united|states|us|congress|between|competition|strategic)$/.test(
          w,
        ),
    )
    .sort()
    .join(" ");
const dateien = readdirSync(texte)
  .filter((f) => /^(house|senate|joint)_.*\.md$/.test(f))
  .map((f) => {
    const text = readFileSync(join(texte, f), "utf8");
    return {
      kammer: f.slice(0, f.indexOf("_")),
      name: wort(/^committee: (.*)$/m.exec(text)?.[1] ?? ""),
      text,
    };
  });

/** Zuständigkeitstexte des Ausschusses ohne Kopfdaten; `null`, wenn keiner vorliegt. */
const zustaendigkeitstext = (kammer: string, name: string) =>
  dateien
    .find((d) => d.kammer === kammer && d.name === wort(name))
    ?.text.replace(/^---[\s\S]*?\n---\n/, "") ?? null;

const auftrag = readFileSync(new URL("recherche.md", import.meta.url), "utf8");
const schema = JSON.stringify(
  JSON.parse(readFileSync(new URL("recherche.schema.json", import.meta.url), "utf8")),
);

/** Ohne API-Schlüssel, damit der Lauf immer das Abo nutzt. */
const { ANTHROPIC_API_KEY: _key, ANTHROPIC_AUTH_TOKEN: _token, ...umgebung } = process.env;

const offen = [...pakete];

async function recherchiere({ code, kammer, einheiten }: (typeof pakete)[number]): Promise<void> {
  const kurz = code.slice(4);
  const datei = join(ziel as string, `${kurz}.json`);
  if (existsSync(datei)) return console.log(`${kurz}: liegt vor`);
  const text = zustaendigkeitstext(kammer, einheiten[0]?.name ?? "");
  const prompt = [
    `Kammer: ${kammer}. Gib genau diese ${einheiten.length} Einheiten zurück, die erste ist der Hauptausschuss:`,
    ...einheiten.map((e) => `- ${e.code}: ${e.name}`),
    "",
    text
      ? `<zustaendigkeit>\n${text}\n</zustaendigkeit>`
      : "Ein Zuständigkeitstext liegt nicht vor. Ermittle ihn.",
  ].join("\n");
  const child = spawn(
    "claude",
    [
      ...[
        "-p",
        "--safe-mode",
        "--strict-mcp-config",
        "--no-chrome",
        "--no-session-persistence",
        "--output-format",
        "json",
      ],
      ...["--model", values.modell, "--effort", values.effort],
      ...["--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch"],
      ...["--system-prompt", auftrag, "--json-schema", schema],
    ],
    {
      cwd: mkdtempSync(join(tmpdir(), "recherche-")),
      env: umgebung,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: TIMEOUT_MS,
    },
  );
  child.stdin.end(prompt);
  let out = "";
  let err = "";
  child.stdout.on("data", (d) => (out += d));
  child.stderr.on("data", (d) => (err += d));
  const exit = await new Promise((resolve) => child.on("close", resolve));
  try {
    // Mit `verbose` in den Einstellungen kommt der ganze Verlauf, das Ergebnis steht zuletzt.
    const antwort = [JSON.parse(out)].flat().at(-1);
    const ergebnis = antwort.structured_output;
    if (exit !== 0 || antwort.is_error || !ergebnis) throw new Error(antwort.result || `Exit ${exit}`);
    const geliefert = ergebnis.einheiten.map((e: Einheit) => e.code).sort();
    const erwartet = einheiten.map((e) => e.code).sort();
    if (JSON.stringify(geliefert) !== JSON.stringify(erwartet)) throw new Error(`Einheiten: ${geliefert}`);
    const lauf = {
      modell: values.modell,
      effort: values.effort,
      ende: new Date().toISOString(),
      dauerS: Math.round(antwort.duration_ms / 1000),
      schritte: antwort.num_turns,
      kostenUsd: antwort.total_cost_usd,
      verbrauch: antwort.modelUsage,
    };
    writeFileSync(`${datei}.neu`, `${JSON.stringify({ lauf, ...ergebnis }, null, 2)}\n`);
    renameSync(`${datei}.neu`, datei);
    console.log(
      `${kurz}: fertig, ${lauf.dauerS} s, ${lauf.schritte} Schritte, Gegenwert ${lauf.kostenUsd?.toFixed(2)} $`,
    );
  } catch (error) {
    process.exitCode = 1;
    // Am Abo-Limit oder ohne Anmeldung scheitert auch jedes weitere Paket.
    if (/limit|login|auth/i.test(String(error))) offen.length = 0;
    writeFileSync(`${datei}.fehler.txt`, `${error}\n\n${err}\n\n${out}`);
    console.log(`${kurz}: gescheitert: ${String(error).slice(0, 200)}`);
  }
}

if (values.liste) {
  for (const { code, kammer, einheiten } of pakete) {
    const text = zustaendigkeitstext(kammer, einheiten[0]?.name ?? "");
    console.log(
      `${code} ${einheiten.length} Einheiten, Text ${text?.length ?? "fehlt"}: ${einheiten[0]?.name}`,
    );
  }
  process.exit();
}
mkdirSync(ziel, { recursive: true });
await Promise.all(
  Array.from({ length: Number(values.parallel) }, async () => {
    for (let p = offen.shift(); p; p = offen.shift()) await recherchiere(p);
  }),
);
