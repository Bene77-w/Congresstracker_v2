import { serve } from "@hono/node-server";
import { readConfig } from "../shared/config.ts";
import { createApp } from "./app.ts";

const config = readConfig(process.env);
const app = createApp({ webRoot: config.webRoot });

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`Dashboard läuft auf Port ${info.port}`);
});
