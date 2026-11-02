import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    // The FR→IT catalog lives in apps/web/src/lib/i18n (single source).
    fs: { allow: [repoRoot] },
  },
  build: {
    outDir: "dist",
  },
});
