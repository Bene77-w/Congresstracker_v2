import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { OperationsStatus } from "../shared/api.ts";
import { dataLayout } from "../shared/paths.ts";
import { lastCompleteFetch, readJobStatus } from "../storage/job-status.ts";
import { createReadCopySource, type ReadCopyLookup } from "../storage/read-copy.ts";

export interface AppOptions {
  /** Verzeichnis mit der gebauten SPA (`index.html` und `assets/`). */
  webRoot: string;
  dataRoot: string;
  /** Laufendes Image, für den Betriebsstatus. */
  image: { tag: string; sha: string };
}

const readCopyProblem = (lookup: Exclude<ReadCopyLookup, { state: "ok" }>) =>
  lookup.state === "missing"
    ? "Noch keine Lesekopie vorhanden. Sie entsteht beim ersten Joblauf."
    : `Die Lesekopie hat Schemaversion ${lookup.found ?? "unbekannt"}, das Dashboard erwartet ${lookup.expected}. Der nächste Joblauf baut sie im passenden Schema.`;

/**
 * Der Dashboard-Server: JSON-API unter `/api` (lesend auf der Lesekopie und dem Job-Status),
 * statische Dateien der SPA unter `/assets`, jeder andere Pfad liefert `index.html`, damit
 * Direktlinks auf Seiten der SPA funktionieren.
 */
export function createApp({ webRoot, dataRoot, image }: AppOptions): Hono {
  const app = new Hono();
  const layout = dataLayout(dataRoot);
  const readCopies = createReadCopySource(layout.readCopy);
  let indexHtml: string | undefined;

  app.get("/api/status", (c) => {
    const lookup = readCopies.current();
    const status: OperationsStatus = {
      lastCompleteFetch: lastCompleteFetch(readJobStatus(layout.jobStatus)),
      readCopy: lookup.state === "ok" ? { state: "ok", builtAt: lookup.readCopy.builtAt } : lookup,
      image,
    };
    return c.json(status);
  });

  app.get("/api/ptr-meldungen", (c) => {
    const lookup = readCopies.current();
    if (lookup.state !== "ok") return c.json({ fehler: readCopyProblem(lookup) }, 503);
    return c.json(lookup.readCopy.listPtrFilings());
  });

  app.all("/api/*", (c) => c.json({ fehler: `Unbekannter API-Pfad: ${c.req.path}` }, 404));

  app.use("/assets/*", serveStatic({ root: webRoot }));
  app.get("/assets/*", (c) => c.notFound());

  app.get("*", serveStatic({ root: webRoot }));
  app.get("*", (c) => {
    indexHtml ??= readFileSync(join(webRoot, "index.html"), "utf8");
    return c.html(indexHtml);
  });

  return app;
}
