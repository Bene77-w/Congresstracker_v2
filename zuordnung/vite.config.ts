import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "zuordnung/seite",
  plugins: [react(), tailwindcss()],
  build: { outDir: "../../dist/zuordnung", emptyOutDir: true },
  server: { proxy: { "/api": "http://127.0.0.1:8090" } },
});
