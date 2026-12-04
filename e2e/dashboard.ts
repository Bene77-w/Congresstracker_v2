import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";

/** Ein eigener Dashboard-Prozess auf einer Datenwurzel, für Tests mit Neustart. */
export type Dashboard = Awaited<ReturnType<typeof startDashboard>>;

export async function startDashboard(dataRoot: string, port: number, env: Record<string, string> = {}) {
  const url = `http://127.0.0.1:${port}`;
  const child: ChildProcess = spawn(process.execPath, ["e2e/serve.ts"], {
    env: { ...process.env, CT_DATA_ROOT: dataRoot, CT_PORT: String(port), ...env },
    stdio: "inherit",
  });
  const up = () =>
    fetch(`${url}/api/status`).then(
      (r) => r.ok,
      () => false,
    );
  const deadline = Date.now() + 30_000;
  while (!(await up())) {
    if (Date.now() > deadline || child.exitCode !== null) throw new Error("Dashboard startet nicht");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return {
    url,
    async stop() {
      child.kill();
      if (child.exitCode === null) await once(child, "exit");
    },
  };
}
