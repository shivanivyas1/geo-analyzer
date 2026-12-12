import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // GitHub Pages serves the site under /<repo>/; the build sets BASE_PATH to match.
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  // The Python worker imports Pyodide as an ES module.
  worker: { format: "es" },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
