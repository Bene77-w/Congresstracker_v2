// Lokale Git-Kopie von congress-legislators: Holen, Quellstände auflisten, Dateien lesen.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CORE_SCHEMA, load } from "js-yaml";
import { LEGISLATOR_FILES } from "./legislators.ts";

/** Gelesene Dateien in congress-legislators `main` neben den Personen. */
export const COMMITTEES_FILE = "committees-current.yaml";
export const MEMBERSHIP_FILE = "committee-membership-current.yaml";

/** Alle gelesenen Dateien; ein Commit, der eine davon ändert, ist ein Quellstand. */
export const SOURCE_FILES = [...LEGISLATOR_FILES, COMMITTEES_FILE, MEMBERSHIP_FILE] as const;

/** Ein Commit auf `main`, der eine gelesene Datei ändert (Glossar). */
export interface SourceState {
  commit: string;
  /** Commit-Zeitpunkt mit Zeitzone der Quelle (ISO). */
  zeitpunkt: string;
  /** Commit-Datum in der Zeitzone des Commits, JJJJ-MM-TT. */
  datum: string;
  /** Git-Blob je gelesener Datei, `null` wenn sie fehlt. */
  dateien: Record<string, string | null>;
}

const BRANCH = "main";

/** Ab hier werden Quellstände gelesen (Beginn des Bestands). */
const SOURCE_SINCE = "2025-01-01";

export function createSourceRepo(dir: string, remote: string) {
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", dir, ...args], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
      stdio: ["ignore", "pipe", "pipe"],
    });

  /** Git-Blob je gelesener Datei in einem Commit, `null` wenn sie fehlt. */
  const blobsAt = (commit: string): Record<string, string | null> => {
    const blobs = new Map(
      git("ls-tree", commit, "--", ...SOURCE_FILES)
        .split("\n")
        .filter(Boolean)
        .map((entry) => {
          const [meta, path] = entry.split("\t") as [string, string];
          return [path, meta.split(" ")[2] ?? null] as const;
        }),
    );
    return Object.fromEntries(SOURCE_FILES.map((f) => [f, blobs.get(f) ?? null]));
  };

  return {
    /** Klont beim ersten Mal (ohne Blobs, sie kommen bei Bedarf), holt sonst `main`. */
    fetch() {
      if (!existsSync(join(dir, ".git"))) {
        execFileSync(
          "git",
          ["clone", "--quiet", "--filter=blob:none", "--no-checkout", "--branch", BRANCH, remote, dir],
          { stdio: ["ignore", "ignore", "pipe"] },
        );
      } else {
        git("fetch", "--quiet", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`);
      }
    },

    /**
     * Quellstände nach `after` (sonst seit 2025) in Reihenfolge von `main`. Zusammengeführte Branches
     * zählen als ein Quellstand am Tag ihrer Übernahme.
     */
    statesAfter(after: string | null): SourceState[] {
      const range = after
        ? [`${after}..origin/${BRANCH}`]
        : [`--since-as-filter=${SOURCE_SINCE}`, `origin/${BRANCH}`];
      const log = git(
        "log",
        "--first-parent",
        "--reverse",
        "--format=%H %cI %cs",
        ...range,
        "--",
        ...SOURCE_FILES,
      );
      return log
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [commit, zeitpunkt, datum] = line.split(" ") as [string, string, string];
          return { commit, zeitpunkt, datum, dateien: blobsAt(commit) };
        });
    },

    /** Der jüngste Quellstand auf `main`; `null`, wenn es keinen gibt. */
    latestState(): SourceState | null {
      const [commit, zeitpunkt, datum] = git(
        "log",
        "-1",
        "--first-parent",
        "--format=%H %cI %cs",
        `origin/${BRANCH}`,
        "--",
        ...SOURCE_FILES,
      )
        .trim()
        .split(" ");
      return commit && zeitpunkt && datum ? { commit, zeitpunkt, datum, dateien: blobsAt(commit) } : null;
    },

    /** Letzter Commit auf `main`, der `file` ändert; `null`, wenn es keinen gibt. */
    lastChange(file: string): { commit: string; zeitpunkt: string } | null {
      const [commit, zeitpunkt] = git("log", "-1", "--format=%H %cI", `origin/${BRANCH}`, "--", file)
        .trim()
        .split(" ");
      return commit && zeitpunkt ? { commit, zeitpunkt } : null;
    },

    /**
     * Blobs von `file` in den letzten Commits auf `main` vor dem Tag `day` (Commit-Datum), jüngster
     * zuerst, auch vor dem Beginn des Bestands.
     */
    blobsBefore(file: string, day: string, limit = 20): string[] {
      return git(
        "log",
        "--first-parent",
        "--format=%H %cs",
        `--until=${day}T23:59:59Z`,
        `-n${limit + 5}`,
        `origin/${BRANCH}`,
        "--",
        file,
      )
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split(" ") as [string, string])
        .filter(([, datum]) => datum < day)
        .slice(0, limit)
        .flatMap(([commit]) => blobsAt(commit)[file] ?? []);
    },

    /** Inhalt eines Blobs. */
    read: (blob: string) => git("cat-file", "blob", blob),
  };
}

export type SourceRepo = ReturnType<typeof createSourceRepo>;

/** Ein Eintrag der YAML-Liste: sein Text und, wenn lesbar, sein Wert. */
export interface SourceEntry {
  text: string;
  value?: unknown;
  error?: string;
}

/**
 * Zerlegt eine YAML-Liste auf oberster Ebene in Einträge (je ab `- ` am Zeilenanfang) und liest nur
 * die, für die `wanted(text)` gilt. So bleibt ein fehlerhafter Eintrag auf sich beschränkt, und von
 * `legislators-historical.yaml` (9 MB) werden nur die wenigen Einträge ab 2025 gelesen. `null`, wenn
 * die Datei keine solche Liste ist (Format geändert).
 */
export function splitYamlList(
  content: string,
  wanted: (text: string) => boolean,
  cache: Map<string, SourceEntry>,
): SourceEntry[] | null {
  const parts = content.split(/^(?=- )/m);
  // Vor dem ersten Eintrag stehen nur Kommentare; eine leere Liste steht als `[]` da.
  const head = (parts[0]?.startsWith("- ") ? "" : (parts.shift() ?? "")).replace(/^[ \t]*#.*$/gm, "").trim();
  if (head !== (parts.length === 0 ? "[]" : "")) return null;
  const entries: SourceEntry[] = [];
  for (const text of parts) {
    if (!wanted(text)) continue;
    let entry = cache.get(text);
    if (!entry) {
      entry = parseEntry(text);
      cache.set(text, entry);
    }
    entries.push(entry);
  }
  return entries;
}

function parseEntry(text: string): SourceEntry {
  try {
    const [value] = load(text, { schema: CORE_SCHEMA }) as unknown[];
    return { text, value };
  } catch (error) {
    return { text, error: String(error instanceof Error ? error.message.split("\n")[0] : error) };
  }
}
