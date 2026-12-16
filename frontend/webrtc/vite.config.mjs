import { publicEntryLink } from "./src/portfolio.js";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react(), {
    name: "videomeet-portfolio-config",
    transformIndexHtml() {
      if (process.env.VITE_PUBLIC_PORTFOLIO !== "true") return [];
      const tags = [{tag:"meta",attrs:{name:"videomeet-portfolio",content:"true"}}];
      if (process.env.VITE_PORTFOLIO_BROWSER_ROUTING === "true") {
        tags.push({tag:"meta",attrs:{name:"videomeet-portfolio-browser-router",content:"true"}});
        if (process.env.NETLIFY === "true" && process.env.CONTEXT === "production" &&
            process.env.VITE_VIDEOMEET_NETLIFY_AUTH === "true") {
          tags.push({tag:"meta",attrs:{name:"videomeet-netlify-auth",content:"true"}});
          if (process.env.VITE_VIDEOMEET_NETLIFY_CALLING === "true") {
            tags.push({tag:"meta",attrs:{name:"videomeet-netlify-calling",content:"true"}});
          }
        }
      }
      for (const [name, value] of [
        ["videomeet-public-live",process.env.VITE_PORTFOLIO_LIVE_URL],
        ["videomeet-public-signin",process.env.VITE_PORTFOLIO_SIGNIN_URL],
      ]) {
        const href=publicEntryLink(value);
        if(href) tags.push({tag:"meta",attrs:{name,content:href}});
      }
      return tags;
    },
  }],
  build: {
    // Keep the CRA build and offline-export input unchanged during validation.
    outDir: "vite-build",
  },
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
});
