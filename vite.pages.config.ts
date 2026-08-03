import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: "github-pages",
  base: "/miju-mystery-game/",
  plugins: [react()],
  publicDir: "../public",
  build: {
    outDir: "../github-pages-dist",
    emptyOutDir: true,
  },
});
