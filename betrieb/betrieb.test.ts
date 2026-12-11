// Installationsskript und Joblauf-Wrapper mit temporärer Wurzel und gestubbten Host-Befehlen (docker,
// systemctl, loginctl, tailscale, git, ssh). Die Stubs protokollieren ihre Aufrufe und halten den
// Zustand des „Hosts“ in Dateien. Ob die Units, Compose und Tailscale auf einem echten Host so laufen,
// prüft die Inbetriebnahme (#37).
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import { createApp } from "../src/server/app.ts";
import type { Problem } from "../src/shared/api.ts";
import { readJobStatus } from "../src/storage/job-status.ts";

const here = import.meta.dirname;
const GITHUB_FINGERPRINT = "SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU";

const STUBS: Record<string, string> = {
  docker: `case "$1 $2" in
  "compose version") exit 0 ;;
  "pull "*) exit "\${STUB_PULL_EXIT:-0}" ;;
  "image inspect") [ -n "\${STUB_LABELS:-}" ] || exit 1; echo "$STUB_LABELS" ;;
  "run "*) [ -n "\${STUB_APP_ENTRY:-}" ] && echo "\${STUB_APP_ENTRY//@JETZT@/$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)}" >>"$STUB_ROOT/job-status/laeufe.jsonl"; exit "\${STUB_RUN_EXIT:-0}" ;;
esac
case " $* " in
  *" ps "*) cat "$STUB_STATE/dashboard" 2>/dev/null ;;
  *" up "*) echo dashboard-id >"$STUB_STATE/dashboard" ;;
esac`,
  systemctl: `case "$*" in
  *is-enabled*) [ -f "$STUB_STATE/timer" ] ;;
  *"enable --now"*) touch "$STUB_STATE/timer" ;;
esac`,
  loginctl: `case "$1" in
  show-user) cat "$STUB_STATE/linger" 2>/dev/null || echo no ;;
  enable-linger) echo yes >"$STUB_STATE/linger" ;;
esac`,
  tailscale: `case "$*" in
  "serve status --json") cat "$STUB_STATE/serve" 2>/dev/null || echo '{}' ;;
  "serve --bg "*) echo "{\\"Web\\":{\\"host:443\\":{\\"Handlers\\":{\\"/\\":{\\"Proxy\\":\\"$3\\"}}}}}" >"$STUB_STATE/serve" ;;
  "status --json") if [ -n "\${STUB_TAILNET:-}" ]; then echo "$STUB_TAILNET"; else echo '{"Self":{"UserID":1},"Peer":{}}'; fi ;;
esac`,
  git: "exit 0",
  "ssh-keyscan": 'echo "github.com ssh-ed25519 AAAAerfunden"',
  "ssh-keygen": `echo "256 \${STUB_FINGERPRINT:-${GITHUB_FINGERPRINT}} github.com (ED25519)"`,
  id: "echo 1000",
};

let home: string;
let root: string;
let config: string;
let units: string;
let state: string;
let log: string;
let bin: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "ct-host-"));
  root = join(home, "congresstracker_v2");
  config = join(home, "config");
  units = join(home, "units");
  state = join(home, "state");
  log = join(home, "aufrufe.log");
  bin = join(home, "bin");
  mkdirSync(state);
  mkdirSync(bin);
  for (const [name, body] of Object.entries(STUBS)) {
    const file = join(bin, name);
    writeFileSync(file, `#!/usr/bin/env bash\necho "${name} $*" >>"$STUB_LOG"\n${body}\n`);
    chmodSync(file, 0o755);
  }
});

function run(script: string, args: string[] = [], env: Record<string, string> = {}) {
  const result = spawnSync("bash", [join(here, script), ...args], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: home,
      USER: "test",
      CT_CONFIG: config,
      CT_SYSTEMD_DIR: units,
      STUB_LOG: log,
      STUB_STATE: state,
      STUB_ROOT: root,
      ...env,
    },
  });
  return { code: result.status, out: result.stdout, err: result.stderr };
}

const calls = () => readFileSync(log, "utf8").trim().split("\n");

function writeSecrets(mode = 0o600) {
  mkdirSync(config, { recursive: true, mode: 0o700 });
  for (const name of ["fmp-key", "deploy-key"]) {
    writeFileSync(join(config, name), "erfunden\n", { mode });
  }
}

const install = (args: string[] = []) =>
  run("installieren.sh", args, { CT_ROOT: root, CT_DATA_REPO_REMOTE: "git@github.com:beispiel/daten.git" });

describe("Installationsskript", () => {
  test("legt Einstellungen an und verlangt das Daten-Repo, bevor es etwas installiert", () => {
    writeSecrets();
    const result = run("installieren.sh", [], { CT_ROOT: root });
    expect(result.code).toBe(1);
    expect(result.err).toContain("CT_DATA_REPO_REMOTE");
    expect(readFileSync(join(config, "einstellungen"), "utf8")).toContain("CT_TAG=main");
    expect(() => statSync(join(units, "congresstracker-joblauf.timer"))).toThrow();
  });

  test("prüft die Geheimnisse, ohne sie anzuzeigen", () => {
    writeSecrets(0o644);
    const result = install();
    expect(result.code).toBe(1);
    expect(result.err).toContain("fmp-key braucht Rechte 600");
    expect(result.err).toContain("deploy-key braucht Rechte 600");
    expect(result.out + result.err).not.toContain("erfunden");
  });

  test("verlangt den FMP-Key nur, wenn ein Teil FMP nutzt", () => {
    mkdirSync(config, { recursive: true, mode: 0o700 });
    writeFileSync(join(config, "deploy-key"), "erfunden\n", { mode: 0o600 });
    expect(install().err).toContain("fmp-key fehlt oder ist leer");
    const others = {
      CT_QUELLE_TRADES: "erfunden",
      CT_QUELLE_KURSE: "erfunden",
      CT_QUELLE_SEKTOR: "erfunden",
    };
    rmSync(join(config, "einstellungen"));
    const result = run("installieren.sh", [], {
      CT_ROOT: root,
      CT_DATA_REPO_REMOTE: "git@github.com:beispiel/daten.git",
      ...others,
    });
    expect(result.err).not.toContain("fmp-key");
    expect(result.code).toBe(0);
    expect(readFileSync(join(config, "einstellungen"), "utf8")).toContain("CT_QUELLE_TRADES=erfunden");
  });

  test("lehnt einen GitHub-Host-Schlüssel mit fremdem Fingerabdruck ab", () => {
    writeSecrets();
    const result = run("installieren.sh", [], {
      CT_ROOT: root,
      CT_DATA_REPO_REMOTE: "git@github.com:beispiel/daten.git",
      STUB_FINGERPRINT: "SHA256:falsch",
    });
    expect(result.code).toBe(1);
    expect(() => statSync(join(config, "known_hosts"))).toThrow();
  });

  test("macht den Host betriebsbereit, ein zweiter Lauf ändert nichts, den Timer erst auf Aufruf", () => {
    writeSecrets();
    const first = install();
    expect(first.code).toBe(0);
    for (const dir of ["daten-repo", "congress-legislators", "lesekopie", "job-status", "nutzerdaten"]) {
      expect(statSync(join(root, dir)).isDirectory()).toBe(true);
    }
    expect(readFileSync(join(units, "congresstracker-joblauf.service"), "utf8")).toContain(
      `ExecStart=/usr/bin/env bash ${root}/betrieb/joblauf.sh`,
    );
    expect(readFileSync(join(units, "congresstracker-joblauf.timer"), "utf8")).toContain("Persistent=true");
    expect(calls()).toEqual(
      expect.arrayContaining([
        "loginctl enable-linger test",
        "systemctl --user daemon-reload",
        "tailscale serve --bg http://127.0.0.1:8080",
      ]),
    );
    expect(calls().some((c) => c.startsWith("docker compose") && c.endsWith("up --detach"))).toBe(true);
    expect(calls().some((c) => c.includes("enable --now"))).toBe(false);
    expect(first.out).toContain("Timer noch nicht aktiviert");

    const snapshot = () =>
      ["einstellungen", "known_hosts"]
        .map((f) => join(config, f))
        .concat(join(units, "congresstracker-joblauf.service"), join(root, "betrieb", "joblauf.sh"))
        .map((f) => statSync(f).mtimeMs);
    const before = snapshot();
    writeFileSync(log, "");
    const second = install();
    expect(second.code).toBe(0);
    expect(second.out).toContain("Keine Änderung.");
    expect(snapshot()).toEqual(before);
    expect(
      calls().filter((c) => /enable-linger|enable --now|daemon-reload|up --detach|serve --bg/.test(c)),
    ).toEqual([]);

    const withTimer = install(["--timer"]);
    expect(withTimer.code).toBe(0);
    expect(calls()).toContain("systemctl --user enable --now congresstracker-joblauf.timer");
    expect(withTimer.out).not.toContain("Timer noch nicht aktiviert");
  });

  test("warnt, wenn Geräte anderer Nutzer den Host sehen", () => {
    writeSecrets();
    const result = run("installieren.sh", [], {
      CT_ROOT: root,
      CT_DATA_REPO_REMOTE: "git@github.com:beispiel/daten.git",
      STUB_TAILNET: '{"Self":{"UserID":1},"Peer":{"a":{"UserID":1},"b":{"UserID":2}}}',
    });
    expect(result.code).toBe(0);
    expect(result.err).toContain("Warnung: 1 Geräte anderer Nutzer");
  });
});

describe("Joblauf auf dem Host", () => {
  beforeEach(() => {
    writeSecrets();
    expect(install().code).toBe(0);
    writeFileSync(log, "");
  });

  const joblauf = (env: Record<string, string>) => run("joblauf.sh", [], env);
  const problems = async () => {
    const app = createApp({
      webRoot: home,
      dataRoot: root,
      userId: "ich",
      image: { tag: "lokal", sha: "unbekannt" },
    });
    return (await (await app.request("/api/meldungen")).json()) as Problem[];
  };
  // Eintrag, den die Anwendung im Container schreibt; die Zeit setzt der Stub beim Lauf.
  const appEntry = (lesekopie = "neu gebaut") =>
    JSON.stringify({
      typ: "joblauf",
      lauf: "l",
      art: "taeglich",
      beginn: "@JETZT@",
      ende: "@JETZT@",
      abrufe: {},
      lesekopie,
      meldungen: [],
    });

  test("zieht das Image, führt den Job aus und bringt erst danach das Dashboard auf das Image", () => {
    const result = joblauf({ STUB_LABELS: "aaa111 aaa111" });
    expect(result.code).toBe(0);
    const order = calls().map((c) => c.split(" ").slice(0, 2).join(" "));
    expect(order.indexOf("docker pull")).toBeLessThan(order.indexOf("docker run"));
    expect(calls().findIndex((c) => c.endsWith("up --detach"))).toBeGreaterThan(order.indexOf("docker run"));
    const run = calls().find((c) => c.startsWith("docker run")) ?? "";
    expect(run).toContain("ghcr.io/bene77-w/congresstracker_v2:main node src/jobs/main.ts");
    expect(run).toContain(`${config}/fmp-key:/run/secrets/fmp-key:ro`);
    expect(readJobStatus(join(root, "job-status", "laeufe.jsonl"))).toEqual([
      expect.objectContaining({ typ: "container", image: { tag: "aaa111", sha: "aaa111" }, exitCode: 0 }),
    ]);
  });

  test("reicht die Quelle je Teil an den Container durch; ohne FMP-Key bekommt er keinen", () => {
    const settings = join(config, "einstellungen");
    writeFileSync(settings, `${readFileSync(settings, "utf8")}CT_QUELLE_KONGRESS=erfunden\n`);
    rmSync(join(config, "fmp-key"));
    expect(joblauf({ STUB_LABELS: "aaa111 aaa111" }).code).toBe(0);
    const run = calls().find((c) => c.startsWith("docker run")) ?? "";
    expect(run).toContain(
      "--env CT_QUELLE_TRADES --env CT_QUELLE_KURSE --env CT_QUELLE_SEKTOR --env CT_QUELLE_KONGRESS",
    );
    expect(run).not.toContain("fmp-key");
    expect(run).not.toContain("CT_FMP_KEY_FILE");
  });

  test("scheitert ein Job mit neuem Image, bleibt das Dashboard und eine Meldung nennt Tag und SHA", async () => {
    expect(joblauf({ STUB_LABELS: "aaa111 aaa111" }).code).toBe(0);
    writeFileSync(log, "");

    const failed = joblauf({ STUB_LABELS: "main bbb222", STUB_RUN_EXIT: "1", STUB_APP_ENTRY: appEntry() });
    expect(failed.code).toBe(1);
    expect(calls().some((c) => c.endsWith("up --detach"))).toBe(false);
    joblauf({ STUB_LABELS: "main bbb222", STUB_RUN_EXIT: "1" });

    const [problem, ...rest] = await problems();
    expect(rest).toEqual([]);
    expect(problem).toMatchObject({
      schluessel: "image-gescheitert:bbb222",
      titel: "Job mit neuem Image gescheitert",
    });
    expect(problem?.text).toContain("Image-Tag main, Commit-SHA bbb222, Exit-Code 1");
  });

  test("ein bewährtes Image meldet jeden Abbruch, den kein gescheiterter Neubau erklärt", async () => {
    expect(joblauf({ STUB_LABELS: "aaa111 aaa111" }).code).toBe(0);
    joblauf({ STUB_LABELS: "aaa111 aaa111", STUB_RUN_EXIT: "1", STUB_APP_ENTRY: appEntry("fehlgeschlagen") });
    expect(await problems()).toEqual([]); // den Neubau meldet der Eintrag des Laufs

    // Der Tagesjob trug sich ein, danach brach der Wochenjob ab.
    joblauf({ STUB_LABELS: "aaa111 aaa111", STUB_RUN_EXIT: "1", STUB_APP_ENTRY: appEntry() });
    joblauf({ STUB_LABELS: "aaa111 aaa111", STUB_RUN_EXIT: "137" });
    const found = await problems();
    expect(found.map((p) => p.schluessel)).toEqual([
      expect.stringMatching(/^joblauf-abgebrochen:/),
      expect.stringMatching(/^joblauf-abgebrochen:/),
    ]);
    expect(found.map((p) => p.text).join()).toContain("Exit-Code 137");
  });

  test("bricht der Container vor dem Start ab, steht der Lauf trotzdem im Job-Status", async () => {
    const result = joblauf({ STUB_PULL_EXIT: "1", STUB_RUN_EXIT: "125" });
    expect(result.code).toBe(125);
    expect(result.err).toContain("Ziehen von ghcr.io/bene77-w/congresstracker_v2:main gescheitert");
    expect(readJobStatus(join(root, "job-status", "laeufe.jsonl"))).toEqual([
      expect.objectContaining({ image: { tag: "unbekannt", sha: "unbekannt" }, exitCode: 125 }),
    ]);
    expect((await problems()).map((p) => p.titel)).toEqual(["Joblauf abgebrochen"]);
  });

  test("ein festgesetzter Tag zieht genau dieses Image", () => {
    const settings = join(config, "einstellungen");
    writeFileSync(settings, readFileSync(settings, "utf8").replace("CT_TAG=main", "CT_TAG=aaa111"));
    joblauf({ STUB_LABELS: "aaa111 aaa111" });
    expect(calls()).toContain("docker pull --quiet ghcr.io/bene77-w/congresstracker_v2:aaa111");
  });
});

test("Unit-Dateien sind für systemd gültig", () => {
  const dir = mkdtempSync(join(tmpdir(), "ct-units-"));
  const files = ["congresstracker-joblauf.service", "congresstracker-joblauf.timer"].map((name) => {
    writeFileSync(join(dir, name), readFileSync(join(here, name), "utf8").replace("@BETRIEB@", here));
    return join(dir, name);
  });
  const result = spawnSync("systemd-analyze", ["verify", ...files], { encoding: "utf8" });
  if ((result.error as { code?: string } | undefined)?.code === "ENOENT") return; // Host ohne systemd
  // Unbekannte Schlüssel meldet systemd nur als Warnung, deshalb zählt jede Ausgabe zu unseren Units.
  // Warnungen zu Units des Hosts (etwa auf dem CI-Runner) gehören nicht dazu.
  const ours = result.stderr.split("\n").filter((line) => line.includes("congresstracker-joblauf"));
  expect({ code: result.status, err: ours }).toEqual({ code: 0, err: [] });
});
