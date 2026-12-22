import { serve } from "@hono/node-server";
import { readConfig } from "../shared/config.ts";
import { createApp } from "./app.ts";

const config = readConfig(process.env);
const app = createApp(config);

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Dashboard läuft auf Port ${info.port}`);
});

// Rechnet die Trade-Tabelle nach dem Start und nach jedem Joblauf vorab, statt den ersten Aufruf
// warten zu lassen. Ist die Lesekopie unverändert, kostet die Anfrage nur wenige Millisekunden.
const warmUp = () => void app.request("/api/trades");
warmUp();
setInterval(warmUp, 60_000);
