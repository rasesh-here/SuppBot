import fs from "fs";
import express from "express";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { loadConfig, publicSiteConfig, getSite, listSites } from "./config.js";
import { getDb } from "./db.js";
import { ingestAll } from "./rag.js";
import { runStartupCheck, getStartupStatus } from "./aiClient.js";
import { siteAuth, originGuard } from "./security.js";
import * as analytics from "./analytics.js";
import { getServiceStatusText } from "./healthCheck.js";
import { registerChatRoutes } from "./routes/chatRoutes.js";
import { registerAdminRoutes } from "./routes/adminRoutes.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const FRONTEND_DIST = path.resolve(__dirname, "..", "frontend", "dist");
const VERSION = "2.0.0";
const PUBLIC_FILES = new Set([
  "widget.js",
  "widget.css",
  "suppbot-logo.webp",
  "SuppBot.webp",
]);

function asyncHandler(fn) {
  return function wrapped(req, res, next) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function createApp() {
  const app = express();
  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  // CORS headers are reflected so the browser can preflight. The real gate is
  // originGuard() on each route, after the token identifies the site.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-widget-token, Authorization");
      res.setHeader("Access-Control-Max-Age", "86400");
    }
    if (req.method === "OPTIONS") return res.status(204).end();
    next();
  });

  app.use(
    express.json({
      limit: "512kb",
      verify: (req, _res, buf) => {
        if (req.originalUrl.startsWith("/api/webhooks/git")) {
          req.rawBody = buf;
        }
      },
    })
  );

  app.get("/", (_req, res) => {
    res.json({
      name: "SuppBot",
      version: VERSION,
      status: "active",
      docs: "/test.html",
      dashboard: "/dashboard",
    });
  });

  app.get("/health", (_req, res) => {
    const db = getDb();
    let dbOk = true;
    try {
      db.prepare("SELECT 1").get();
    } catch {
      dbOk = false;
    }
    const startup = getStartupStatus();
    res.status(dbOk ? 200 : 503).json({
      status: dbOk ? "ok" : "degraded",
      version: VERSION,
      timestamp: new Date().toISOString(),
      database: dbOk ? "ok" : "error",
      modelCheck: startup
        ? {
            checkedAt: startup.checkedAt,
            ok: startup.ok,
            checks: startup.checks.map((check) => ({
              site: check.site,
              provider: check.provider,
              model: check.model,
              ok: check.ok,
              error: check.ok ? undefined : check.error,
            })),
          }
        : null,
    });
  });

  app.get("/status", async (req, res) => {
    const site = getSite(req.query.product) || listSites()[0];
    if (!site) return res.status(400).json({ error: "no_site_configured" });
    try {
      const status = await getServiceStatusText(site.id);
      res.json({ site: site.id, status });
    } catch {
      res.status(500).json({ error: "status_unavailable" });
    }
  });

  app.get("/api/config", siteAuth, (req, res, next) => originGuard(req.site)(req, res, next), (req, res) => {
    res.json(publicSiteConfig(req.site));
  });

  if (fs.existsSync(path.join(FRONTEND_DIST, "_astro"))) {
    app.use("/_astro", express.static(path.join(FRONTEND_DIST, "_astro"), { maxAge: "1y", immutable: true }));
  }

  for (const file of PUBLIC_FILES) {
    app.get(`/${file}`, (_req, res) => {
      const production = loadConfig().server.nodeEnv === "production";
      res.setHeader("Cache-Control", production ? "public, max-age=3600" : "no-store");
      if (file.endsWith(".js") || file.endsWith(".css")) {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      }
      res.sendFile(path.join(PUBLIC_DIR, file));
    });
  }

  app.get("/test.html", (_req, res) => {
    const builtIndex = path.join(FRONTEND_DIST, "index.html");
    if (!fs.existsSync(builtIndex)) {
      return res.status(503).send("Frontend not built. Run: pnpm --dir frontend build");
    }
    res.sendFile(builtIndex);
  });

  for (const page of ["privacy", "terms", "thanks", "login"]) {
    app.get(`/${page}`, (_req, res) => {
      const target = path.join(FRONTEND_DIST, page, "index.html");
      if (!fs.existsSync(target)) {
        return res.status(503).send("Frontend not built. Run: pnpm --dir frontend build");
      }
      if (page === "thanks" || page === "login") {
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader("Cache-Control", "no-store");
      }
      res.sendFile(target);
    });
  }

  for (const asset of [
    "favicon.ico",
    "favicon.svg",
    "favicon-96x96.png",
    "apple-touch-icon.png",
    "site.webmanifest",
    "web-app-manifest-192x192.png",
    "web-app-manifest-512x512.png",
    "suppbot-logo.webp",
    "robots.txt",
    "sitemap-index.xml",
    "sitemap-0.xml",
  ]) {
    app.get(`/${asset}`, (_req, res) => {
      const target = path.join(FRONTEND_DIST, asset);
      if (!fs.existsSync(target)) return res.status(404).end();
      if (asset === "site.webmanifest") res.type("application/manifest+json");
      res.sendFile(target);
    });
  }

  registerChatRoutes(app, { asyncHandler });
  registerAdminRoutes(app, { frontendDist: FRONTEND_DIST, version: VERSION });

  app.use((req, res) => {
    if (req.method === "GET" && String(req.headers.accept || "").includes("text/html")) {
      const built404 = path.join(FRONTEND_DIST, "404.html");
      if (fs.existsSync(built404)) return res.status(404).sendFile(built404);
    }
    res.status(404).json({ error: "not_found" });
  });

  app.use((error, _req, res, _next) => {
    console.error("Unhandled request error:", error);
    if (res.headersSent) return res.end();
    const status = error.status && error.status >= 400 ? error.status : 500;
    res.status(status).json({
      error: "internal_error",
      message:
        loadConfig().server.nodeEnv === "development" ? error.message : "Something went wrong. Please try again.",
    });
  });

  return app;
}

function scheduleMaintenance(config) {
  const everyMs = Math.max(5, Number(config.analytics.rebuildGapsEveryMinutes || 30)) * 60 * 1000;
  const timer = setInterval(() => {
    try {
      for (const site of listSites()) {
        analytics.rebuildGaps(site.id, { days: 30 });
        analytics.purgeOldData({ siteId: site.id, retentionDays: site.analytics.retentionDays });
      }
    } catch (error) {
      console.error("Maintenance job failed:", error.message);
    }
  }, everyMs);
  timer.unref?.();
  return timer;
}

export async function startServer({ port, host, runChecks = true, ingest = true } = {}) {
  const config = loadConfig();
  getDb();

  if (ingest) {
    console.log("Building search index...");
    await ingestAll();
  }

  scheduleMaintenance(config);

  if (process.env.WATCH_DOCS === "1") {
    const watchTimer = setInterval(() => {
      ingestAll({ log: (line) => console.log(line) }).catch((error) =>
        console.error("Doc watch failed:", error.message)
      );
    }, 5 * 60 * 1000);
    watchTimer.unref?.();
  }

  const app = createApp();
  const listenPort = Number(port || config.server.port);
  const listenHost = host || config.server.host;

  return new Promise((resolve) => {
    const server = app.listen(listenPort, listenHost, () => {
      const actualPort = server.address()?.port || listenPort;
      const proxyDev = process.env.SUPPBOT_DEV_PROXY === "1";
      console.log(
        proxyDev
          ? `\nSuppBot API v${VERSION} running on http://localhost:${actualPort}\n  Sites:  ${listSites().map((site) => site.id).join(", ")}\n  Config: ${config.configPath || "(no config file - using .env / defaults)"}\n`
          : `\nSuppBot v${VERSION} running on http://localhost:${actualPort}\n  Demo:      http://localhost:${actualPort}/test.html\n  Dashboard: http://localhost:${actualPort}/dashboard\n  Sites:     ${listSites().map((site) => site.id).join(", ")}\n  Config:    ${config.configPath || "(no config file - using .env / defaults)"}\n`
      );
      if (runChecks && process.env.SUPPBOT_SKIP_STARTUP_CHECK !== "1") {
        runStartupCheck().catch((error) => console.warn("Startup check failed:", error.message));
      }
      resolve({ app, server, config });
    });
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  startServer().catch((error) => {
    console.error("Failed to start SuppBot:", error);
    process.exit(1);
  });
}
