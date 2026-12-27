// Startet die lokale Seite der Zuordnung.
//
//   pnpm zuordnung <ordner>    Ordner im privaten Daten-Repo, je Kongress ein Unterordner
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { ablage } from "./ablage.ts";
import { createApp } from "./app.ts";
import { echteAdapter } from "./modelle.ts";

const [ordner] = process.argv.slice(2);
if (!ordner) {
  console.error("Aufruf: pnpm zuordnung <ordner>");
  process.exit(1);
}
mkdirSync(ordner, { recursive: true });
const openrouter = { schluessel: process.env.OPENROUTER_API_KEY || null };
const { app, halteAlleAn } = createApp({
  ablage: ablage(resolve(ordner)),
  adapter: echteAdapter(() => openrouter.schluessel),
  openrouter,
  seite: "dist/zuordnung",
});
serve({ fetch: app.fetch, hostname: "127.0.0.1", port: Number(process.env.PORT ?? 8090) }, ({ port }) => {
  console.log(`Zuordnung: http://localhost:${port} (Daten in ${resolve(ordner)}, beenden mit Strg+C)`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    halteAlleAn();
    process.exit();
  });
