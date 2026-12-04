// Klon des privaten Daten-Repos: vor dem Lauf holen, danach committen und pushen.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const BRANCH = "main";

export interface DataRepoRemote {
  /** Git-Remote des Daten-Repos; Tests geben ein lokales Bare-Repo vor. */
  remote: string;
  /** Pfad zum Deploy-Key (SSH). Der Schlüssel selbst erscheint nie in Argumenten oder Meldungen. */
  deployKey?: string;
}

/** Fehlertext von Git ohne Befehlszeile, für die Meldung. */
const gitError = (error: unknown) =>
  String((error as { stderr?: unknown }).stderr ?? "").trim() ||
  (error instanceof Error ? error.message : String(error));

export function createDataRepo(dir: string, { remote, deployKey }: DataRepoRemote) {
  const env = deployKey
    ? {
        ...process.env,
        GIT_SSH_COMMAND: `ssh -i '${deployKey.replaceAll("'", "'\\''")}' -o IdentitiesOnly=yes`,
      }
    : process.env;
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        dir,
        "-c",
        "user.name=Congresstracker",
        "-c",
        "user.email=jobs@congresstracker.invalid",
        ...args,
      ],
      { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );

  return {
    /**
     * Klont beim ersten Mal (ein Fehler bricht den Lauf ab, bevor etwas geschrieben ist). Holt sonst
     * `main` und setzt lokale, noch nicht gepushte Commits samt offenen Änderungen darauf. Scheitert
     * das, bleibt der lokale Stand unverändert und der Fehler kommt zurück.
     */
    pull(): string | undefined {
      if (!existsSync(join(dir, ".git"))) {
        execFileSync("git", ["clone", "--quiet", remote, dir], { env, stdio: ["ignore", "ignore", "pipe"] });
        return undefined;
      }
      try {
        git("fetch", "--quiet", "origin", `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`);
        if (git("branch", "--remotes", "--list", `origin/${BRANCH}`).trim()) {
          git("rebase", "--quiet", "--autostash", `origin/${BRANCH}`);
        }
        return undefined;
      } catch (error) {
        try {
          git("rebase", "--abort");
        } catch {
          // kein Rebase begonnen
        }
        return gitError(error);
      }
    },

    /** Committet alle Änderungen, falls es welche gibt, und pusht; gibt den Fehler zurück, wenn das scheitert. */
    commitAndPush(message: string): string | undefined {
      try {
        git("add", "--all");
        if (git("status", "--porcelain").trim()) git("commit", "--quiet", "-m", message);
        git("push", "--quiet", "origin", `HEAD:${BRANCH}`);
        return undefined;
      } catch (error) {
        return gitError(error);
      }
    },
  };
}
