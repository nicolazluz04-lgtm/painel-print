import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// O sistema é publicado em /sos/ do mesmo site (Vercel e GitHub Pages servem a raiz da branch main).
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "../sos", emptyOutDir: true, chunkSizeWarningLimit: 1200 },
  test: { include: ["src/**/*.test.ts"] },
});
