import { defineConfig } from "vitest/config";

// Eigene Konfiguration, weil vite.config.ts die Wurzel auf src/web legt.
export default defineConfig({
  test: { include: ["src/**/*.test.{ts,tsx}", "betrieb/*.test.ts", "zuordnung/*.test.ts"] },
});
