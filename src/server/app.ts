import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { z } from "zod";
import { type OperationsStatus, READ_SCOPES, type ReadScope } from "../shared/api.ts";
import { dataLayout } from "../shared/paths.ts";
import { lastCompleteFetch, readJobStatus } from "../storage/job-status.ts";
import { createReadCopySource, type ReadCopyLookup } from "../storage/read-copy.ts";
import { openUserData } from "../storage/user-data.ts";

export interface AppOptions {
  /** Verzeichnis mit der gebauten SPA (`index.html` und `assets/`). */
  webRoot: string;
  dataRoot: string;
  /** Nutzer, dem alle Nutzerdaten gelten (Release 1: fest aus der Konfiguration). */
  userId: string;
  /** Laufendes Image, für den Betriebsstatus. */
  image: { tag: string; sha: string };
}

const readCopyProblem = (lookup: Exclude<ReadCopyLookup, { state: "ok" }>) =>
  lookup.state === "missing"
    ? "Noch keine Lesekopie vorhanden. Sie entsteht beim ersten Joblauf."
    : `Die Lesekopie hat Schemaversion ${lookup.found ?? "unbekannt"}, das Dashboard erwartet ${lookup.expected}. Der nächste Joblauf baut sie im passenden Schema.`;

/** Gültige IDs je Bereich mit Gelesen-Status. */
const readIdSchema: Record<ReadScope, z.ZodType<string>> = { ptr: z.string().regex(/^[0-9a-f]{16}$/) };
const isReadScope = (value: string): value is ReadScope => (READ_SCOPES as readonly string[]).includes(value);

/**
 * Der Dashboard-Server: JSON-API unter `/api` (lesend auf der Lesekopie und dem Job-Status,
 * schreibend nur auf den Nutzerdaten), statische Dateien der SPA unter `/assets`, jeder andere Pfad liefert `index.html`, damit
 * Direktlinks auf Seiten der SPA funktionieren.
 */
export function createApp({ webRoot, dataRoot, userId, image }: AppOptions): Hono {
  const app = new Hono();
  const layout = dataLayout(dataRoot);
  const readCopies = createReadCopySource(layout.readCopy);
  const userData = openUserData(layout.userData);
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

  // Gelesen-Status: Schlüssel `<bereich>:<id>` der Art „gelesen“, Wert ist der Zeitpunkt.
  app.get("/api/gelesen/:bereich", (c) => {
    const scope = c.req.param("bereich");
    if (!isReadScope(scope)) return c.json({ fehler: `Unbekannter Bereich: ${scope}` }, 404);
    const prefix = `${scope}:`;
    return c.json(userData.keys(userId, "gelesen", prefix).map((key) => key.slice(prefix.length)));
  });

  app.post("/api/gelesen/:bereich", async (c) => {
    const scope = c.req.param("bereich");
    if (!isReadScope(scope)) return c.json({ fehler: `Unbekannter Bereich: ${scope}` }, 404);
    const body = z
      .object({ ids: z.array(readIdSchema[scope]), gelesen: z.boolean() })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ fehler: "Erwartet: { ids: [gültige IDs], gelesen: true|false }" }, 400);
    const { ids, gelesen } = body.data;
    userData.write(
      userId,
      "gelesen",
      ids.map((id) => `${scope}:${id}`),
      gelesen ? new Date().toISOString() : null,
    );
    return c.body(null, 204);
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
