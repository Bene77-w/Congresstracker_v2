// Aufruf der Modelle. Jedes Programm ist ein Adapter: Paket hinein, geprüftes Ergebnis heraus.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as warte } from "node:timers/promises";
import { ANTWORT_SCHEMA, MAX_INDUSTRIES, pruefe } from "./antwort.ts";
import type { Ergebnis, Modell, Programm } from "./api.ts";
import { AUSGABE, type Paket, REGEL } from "./auftrag.ts";
import type { Einheit } from "./eingabe.ts";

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
  /\b(limit|quota|credits?|log ?in|unauthori[sz]ed|authenticat\w*|api key|40[123]|429)\b|execvp/i.test(text);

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

/**
 * Persönliche Regeln, die Codex und OpenCode ohne Schalter dagegen in jeden Auftrag mischen. Alle Modelle
 * sollen aber dasselbe lesen, sonst misst der Vergleich die Regeln mit.
 */
const persoenlicheRegeln = () => {
  const codex = process.env.CODEX_HOME ?? join(homedir(), ".codex");
  const opencode = join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "opencode");
  return [
    join(codex, "AGENTS.md"),
    join(codex, "AGENTS.override.md"),
    join(opencode, "AGENTS.md"),
    join(homedir(), ".claude/CLAUDE.md"),
  ].filter((datei) => existsSync(datei));
};

/** Stellt dem Befehl `bwrap` voran, das diese Dateien nur für ihn leer erscheinen lässt. */
const ausgeblendet = (dateien: string[], befehl: string[]) =>
  dateien.length
    ? [
        ...["bwrap", "--die-with-parent", "--dev-bind", "/", "/"],
        ...dateien.flatMap((datei) => ["--ro-bind", "/dev/null", datei]),
        ...befehl,
      ]
    : befehl;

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
    const [programm = befehl, ...rest] = ausgeblendet(persoenlicheRegeln(), [befehl, ...argumente(ordner)]);
    const kind = spawn(programm, rest, {
      cwd: ordner,
      env: umgebung,
      signal,
      timeout: TIMEOUT_MS,
    });
    let out = "";
    let err = "";
    kind.stdout.setEncoding("utf8").on("data", (d) => {
      out += d;
    });
    kind.stderr.setEncoding("utf8").on("data", (d) => {
      err += d;
    });
    // Beendet sich das Programm vor dem Lesen, meldet das der Exit-Code.
    kind.stdin.on("error", () => {});
    kind.stdin.end(eingabe);
    const exit = await new Promise<number | null>((fertig, fehler) => {
      kind.on("close", fertig);
      kind.on("error", (e: NodeJS.ErrnoException) =>
        fehler(
          e.code === "ENOENT" ? new Laufstopp(`${programm} ist auf diesem Rechner nicht installiert`) : e,
        ),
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
  if (exit !== 0 || !antwort || antwort.is_error) throw gescheitert("Claude Code", antwort?.result || err);
  return antwort.structured_output ?? antwort.result;
});

const codex = sprachmodell(async ({ system, text, modell, signal }) => {
  const { exit, err, letzte } = await starte(
    "codex",
    (ordner) => {
      writeFileSync(join(ordner, "schema.json"), JSON.stringify(ANTWORT_SCHEMA));
      writeFileSync(join(ordner, "system.md"), system);
      return [
        "exec",
        // Die eigenen Anweisungen ersetzen die eingebauten, wie der System-Prompt bei Claude Code.
        ...["-c", `model_instructions_file=${JSON.stringify(join(ordner, "system.md"))}`],
        ...["-c", "skills.include_instructions=false"],
        ...["shell_tool", "unified_exec", "apps", "plugins"].flatMap((f) => ["--disable", f]),
        ...["--ignore-user-config", "--ignore-rules", "--ephemeral", "--skip-git-repo-check"],
        ...["--sandbox", "read-only", "--web-search", "disabled", "--no-subagents"],
        ...["-c", 'approval_policy="never"', "-c", "project_doc_max_bytes=0", "-m", modell.modell],
        ...(modell.effort ? ["--effort", modell.effort] : []),
        ...["--output-schema", join(ordner, "schema.json"), "-o", join(ordner, "antwort.json"), "-"],
      ];
    },
    text,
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

const JEV_PAUSE_MS = 2000;

/** Jev beantwortet je Ausschuss für jede Industry eine Ja-Nein-Frage mit einer Wahrscheinlichkeit. */
const jev =
  (schluessel: () => string | null): Adapter =>
  async (paket, modell, signal) => {
    const key = schluessel();
    if (!key) throw new Laufstopp("Jev: Der OpenRouter-Schlüssel fehlt");
    /** Wahrscheinlichkeit je Industry, in der Reihenfolge der Liste. */
    async function frage(einheit: Einheit): Promise<number[]> {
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
      return paket.industries.map((industry, i) => {
        const wert = answers?.[`i${i}`]?.noul;
        if (typeof wert !== "number") throw new Error(`Jev: ${einheit.code}: keine Antwort zu ${industry}`);
        return wert;
      });
    }
    const ergebnis: Ergebnis[] = [];
    for (const einheit of paket.einheiten) {
      const werte = await frage(einheit).catch(async (error) => {
        if (error instanceof Laufstopp || signal.aborted) throw error;
        await warte(JEV_PAUSE_MS, undefined, { signal });
        return frage(einheit);
      });
      ergebnis.push({
        code: einheit.code,
        zuordnungen: paket.industries
          .map((industry, i) => ({
            ...{ industry, begruendung: null, zitat: null, url: null },
            wahrscheinlichkeit: werte[i] ?? 0,
          }))
          .filter((z) => z.wahrscheinlichkeit >= JEV_SCHWELLE)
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
