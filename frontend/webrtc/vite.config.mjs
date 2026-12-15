import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Keep the CRA build and offline-export input unchanged during validation.
    outDir: "vite-build",
  },
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
});
