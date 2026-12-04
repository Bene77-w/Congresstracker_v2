import { readFileSync } from "node:fs";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";

export interface AppOptions {
  /** Verzeichnis mit der gebauten SPA (`index.html` und `assets/`). */
  webRoot: string;
}

/**
 * Der Dashboard-Server: JSON-API unter `/api`, statische Dateien der SPA unter `/assets`,
 * jeder andere Pfad liefert `index.html`, damit Direktlinks auf Seiten der SPA funktionieren.
 */
export function createApp({ webRoot }: AppOptions): Hono {
  const app = new Hono();
  let indexHtml: string | undefined;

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
