import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

const backendTarget = process.env.PUBLIC_SUPPBOT_API_URL || "http://127.0.0.1:3001";

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || "https://suppbot.example.com",
  integrations: [
    react(),
    sitemap({
      filter: (page) => !/\/(dashboard|login|thanks|404)\/?$/.test(page),
    }),
  ],
  vite: {
    envDir: "..",
    plugins: [tailwindcss()],
    server: {
      proxy: {
        "/api": backendTarget,
        "/chat": backendTarget,
        "/feedback": backendTarget,
        "/handoff": backendTarget,
        "/conversation": backendTarget,
        "/health": backendTarget,
        "/metrics": backendTarget,
        "/widget.js": backendTarget,
        "/widget.css": backendTarget,
      },
    },
  },
  build: {
    inlineStylesheets: "auto",
  },
});
