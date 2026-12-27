// Aufruf der Modelle. Jedes Programm ist ein Adapter: Paket hinein, geprüftes Ergebnis heraus.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ANTWORT_SCHEMA, type Ergebnis, MAX_INDUSTRIES, pruefe } from "./antwort.ts";
import type { Modell, Programm } from "./api.ts";
import { AUSGABE, type Paket, REGEL } from "./auftrag.ts";

const TIMEOUT_MS = 30 * 60_000;
/** Ab dieser Wahrscheinlichkeit gilt eine Industry bei Jev als zugeordnet. */
export const JEV_SCHWELLE = 0.5;

/** Jeder weitere Aufruf dieses Modells scheitert ebenso, etwa am Abo-Limit oder ohne Anmeldung. */
export class Laufstopp extends Error {}

/** Wirft {@link Laufstopp} oder einen Fehler, der nur dieses Paket betrifft. */
export type Adapter = (paket: Paket, modell: Modell, signal: AbortSignal) => Promise<Ergebnis[]>;
export type AdapterVerzeichnis = Record<Programm, Adapter>;

interface Frage {
  system: string;
  text: string;
  modell: Modell;
  signal: AbortSignal;
}

/** Baut aus einem Aufruf, der JSON liefert, einen Adapter mit Prüfung und einem zweiten Versuch. */
export function sprachmodell(frage: (f: Frage) => Promise<unknown>): Adapter {
  const system = `${REGEL}\n\n${AUSGABE}`;
  return async (paket, modell, signal) => {
    const erste = await frage({ system, text: paket.auftrag, modell, signal });
    const geprueft = pruefe(erste, paket);
    if ("ergebnis" in geprueft) return geprueft.ergebnis;
    const text = [
      paket.auftrag,
      `<vorige_antwort>\n${JSON.stringify(erste)}\n</vorige_antwort>`,
      `Die vorige Antwort hat diese Fehler. Gib die vollständige, berichtigte Antwort zurück:\n${geprueft.fehler.map((f) => `- ${f}`).join("\n")}`,
    ].join("\n\n");
    const zweite = pruefe(await frage({ system, text, modell, signal }), paket);
    if ("ergebnis" in zweite) return zweite.ergebnis;
    throw new Error(zweite.fehler.join("\n"));
  };
}

const istLaufstopp = (text: string) =>
  /limit|quota|credit|log ?in|unauthori[sz]ed|authenticat|api key|\b40[123]\b|\b429\b/i.test(text);

const gescheitert = (programm: string, text: string) => {
  const meldung = `${programm}: ${text.trim().slice(-400) || "ohne Meldung beendet"}`;
  return istLaufstopp(meldung) ? new Laufstopp(meldung) : new Error(meldung);
};

/** Ohne API-Schlüssel von Anthropic und OpenAI, damit Claude Code und Codex immer das Abo nutzen. */
function aboUmgebung(): NodeJS.ProcessEnv {
  const {
    ANTHROPIC_API_KEY: _a,
    ANTHROPIC_AUTH_TOKEN: _b,
    OPENAI_API_KEY: _c,
    CODEX_API_KEY: _d,
    ...rest
  } = process.env;
  return rest;
}

/** Startet ein Programm in einem leeren Ordner, damit es keine Dateien und Projektregeln vorfindet. */
async function starte(
  befehl: string,
  argumente: (ordner: string) => string[],
  eingabe: string,
  signal: AbortSignal,
  umgebung: NodeJS.ProcessEnv,
) {
  const ordner = mkdtempSync(join(tmpdir(), "zuordnung-"));
  try {
    const kind = spawn(befehl, argumente(ordner), {
      cwd: ordner,
      env: umgebung,
      signal,
      timeout: TIMEOUT_MS,
    });
    let out = "";
    let err = "";
    kind.stdout.on("data", (d) => {
      out += d;
    });
    kind.stderr.on("data", (d) => {
      err += d;
    });
    // Beendet sich das Programm vor dem Lesen, meldet das der Exit-Code.
    kind.stdin.on("error", () => {});
    kind.stdin.end(eingabe);
    const exit = await new Promise<number | null>((fertig, fehler) => {
      kind.on("close", fertig);
      kind.on("error", (e: NodeJS.ErrnoException) =>
        fehler(e.code === "ENOENT" ? new Laufstopp(`${befehl} ist auf diesem Rechner nicht installiert`) : e),
      );
    });
    const datei = (name: string) => readFileSync(join(ordner, name), "utf8");
    return { exit, out, err, letzte: befehl === "codex" && exit === 0 ? datei("antwort.json") : "" };
  } finally {
    rmSync(ordner, { recursive: true, force: true });
  }
}

const claude = sprachmodell(async ({ system, text, modell, signal }) => {
  const { exit, out, err } = await starte(
    "claude",
    () => [
      ...["-p", "--safe-mode", "--strict-mcp-config", "--no-chrome", "--no-session-persistence"],
      ...["--output-format", "json", "--tools", "", "--model", modell.modell],
      ...(modell.effort ? ["--effort", modell.effort] : []),
      ...["--system-prompt", system, "--json-schema", JSON.stringify(ANTWORT_SCHEMA)],
    ],
    text,
    signal,
    aboUmgebung(),
  );
  let antwort: { is_error?: boolean; result?: string; structured_output?: unknown } | undefined;
  try {
    // Mit `verbose` in den Einstellungen kommt der ganze Verlauf, das Ergebnis steht zuletzt.
    antwort = [JSON.parse(out)].flat().at(-1);
  } catch {
    throw gescheitert("Claude Code", err || out);
  }
  if (exit !== 0 || antwort?.is_error || !antwort?.structured_output)
    throw gescheitert("Claude Code", antwort?.result || err);
  return antwort.structured_output;
});

const codex = sprachmodell(async ({ system, text, modell, signal }) => {
  const { exit, err, letzte } = await starte(
    "codex",
    (ordner) => {
      writeFileSync(join(ordner, "schema.json"), JSON.stringify(ANTWORT_SCHEMA));
      return [
        ...["exec", "--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check"],
        ...["--sandbox", "read-only", "--web-search", "disabled", "--no-subagents"],
        ...["-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0", "-m", modell.modell],
        ...(modell.effort ? ["--effort", modell.effort] : []),
        ...["--output-schema", join(ordner, "schema.json"), "-o", join(ordner, "antwort.json"), "-"],
      ];
    },
    `${system}\n\n${text}`,
    signal,
    aboUmgebung(),
  );
  if (exit !== 0) throw gescheitert("Codex", err);
  return ausText(letzte);
});

/** Liest das JSON-Objekt aus einer freien Antwort, auch aus einem Codeblock. */
function ausText(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return text;
  }
}

const opencode = sprachmodell(async ({ system, text, modell, signal }) => {
  const { exit, out, err } = await starte(
    "opencode",
    () => [
      ...["run", "--standalone", "--format", "json"],
      ...["--model", modell.effort ? `${modell.modell}#${modell.effort}` : modell.modell],
    ],
    `${system}\n\n${text}\n\nAntworte nur mit einem JSON-Objekt nach diesem Schema:\n${JSON.stringify(ANTWORT_SCHEMA)}`,
    signal,
    { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { "*": "deny" } }) },
  );
  const ereignisse = out.split("\n").flatMap((zeile) => {
    try {
      return [JSON.parse(zeile)];
    } catch {
      return [];
    }
  });
  const fehler = ereignisse.find((e) => e.type === "error")?.error;
  if (fehler || exit !== 0) throw gescheitert("OpenCode", fehler?.message ?? err);
  return ausText(ereignisse.flatMap((e) => (e.type === "text" ? [e.part?.text ?? ""] : [])).join(""));
});

/** Jev beantwortet je Ausschuss für jede Industry eine Ja-Nein-Frage mit einer Wahrscheinlichkeit. */
const jev =
  (schluessel: () => string | null): Adapter =>
  async (paket, modell, signal) => {
    const key = schluessel();
    if (!key) throw new Laufstopp("Jev: Der OpenRouter-Schlüssel fehlt");
    const ergebnis: Ergebnis[] = [];
    for (const einheit of paket.einheiten) {
      const antwort = await fetch("https://openrouter.ai/api/v1/decisions", {
        method: "POST",
        signal,
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: modell.modell,
          state: [
            REGEL,
            JSON.stringify({ hauptausschuss_nur_kontext: paket.kontext, ausschuss: einheit }),
          ].join("\n\n"),
          questions: Object.fromEntries(
            paket.industries.map((industry, i) => [
              `i${i}`,
              { type: "noul", instructions: `Ist nach der Regel „${industry}“ diesem Ausschuss zuzuordnen?` },
            ]),
          ),
        }),
      });
      if (!antwort.ok) throw gescheitert("Jev", `${antwort.status} ${await antwort.text()}`);
      const { answers } = (await antwort.json()) as { answers?: Record<string, { noul?: number }> };
      const werte = paket.industries.map((industry, i) => {
        const wahrscheinlichkeit = answers?.[`i${i}`]?.noul;
        if (typeof wahrscheinlichkeit !== "number")
          throw new Error(`Jev: ${einheit.code}: keine Antwort zu ${industry}`);
        return { industry, begruendung: null, zitat: null, url: null, wahrscheinlichkeit };
      });
      ergebnis.push({
        code: einheit.code,
        zuordnungen: werte
          .filter((w) => w.wahrscheinlichkeit >= JEV_SCHWELLE)
          .sort((a, b) => b.wahrscheinlichkeit - a.wahrscheinlichkeit)
          .slice(0, MAX_INDUSTRIES),
        grund: null,
        unsicher: null,
      });
    }
    return ergebnis;
  };

export const echteAdapter = (openrouterSchluessel: () => string | null): AdapterVerzeichnis => ({
  claude,
  codex,
  opencode,
  jev: jev(openrouterSchluessel),
});
