import fs from "fs";
import path from "path";
import express from "express";
import {
  loadConfig,
  getSite,
  listSites,
  addSiteToConfig,
  updateSiteInConfig,
  deleteSiteFromConfig,
} from "../config.js";
import { getDb } from "../db.js";
import { ingestSite } from "../rag.js";
import {
  listSiteDocs,
  getSiteDoc,
  getGitSyncStatus,
  saveInAppDoc,
  deleteInAppDoc,
  reprocessSiteDoc,
  syncGitSite,
  verifyGitWebhookSignature,
} from "../docsStore.js";
import { getStartupStatus } from "../aiClient.js";
import { adminAuth, adminLogin, adminLogout, adminMutationGuard } from "../security.js";
import { loginRateLimit } from "../rateLimiter.js";
import * as analytics from "../analytics.js";

function parseRange(query = {}) {
  if (query.from || query.to) {
    return {
      from: query.from ? Number(query.from) : undefined,
      to: query.to ? Number(query.to) : undefined,
    };
  }
  const days = Math.min(Math.max(Number(query.days || 30), 1), 365);
  return analytics.rangeFromDays(days);
}

function filterOptions(query = {}) {
  return {
    ...parseRange(query),
    pageUrl: query.pageUrl || undefined,
    lang: query.lang || undefined,
  };
}

function withSite(req, res, next) {
  const id = req.query.site || req.body?.site;
  const site = id ? getSite(id) : listSites()[0];
  if (!site) return res.status(400).json({ error: "unknown_site", message: `No site "${id}" is configured.` });
  req.adminSite = site;
  next();
}

export function registerAdminRoutes(app, { frontendDist, version }) {
  app.post("/api/admin/login", adminMutationGuard, loginRateLimit, adminLogin);
  app.post("/api/admin/logout", adminMutationGuard, adminLogout);

  const admin = express.Router();
  admin.use(adminAuth);
  admin.use(adminMutationGuard);

  admin.get("/sites", (_req, res) => {
    const db = getDb();
    res.json({
      sites: listSites().map((site) => {
        const docCount = db.prepare("SELECT COUNT(*) AS count FROM docs WHERE site_id = ?").get(site.id)?.count || 0;
        const chunkCount = db.prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ?").get(site.id)?.count || 0;
        return {
          id: site.id,
          name: site.name,
          origins: site.origins,
          docsMode: site.docsMode || (site.git ? "git" : "in-app"),
          git: site.git ? { repo: site.git.repo, branch: site.git.branch, dir: site.git.dir } : null,
          token: site.keys?.[0] || "",
          docCount,
          chunkCount,
          sources: site.sources.length,
          model: site.model,
          keys: site.keys.length,
          analytics: site.analytics,
          limits: site.limits,
          branding: site.branding,
          handoff: {
            enabled: site.handoff?.enabled !== false,
            contactConsentRequired: site.handoff?.contactConsentRequired !== false,
          },
        };
      }),
      configPath: loadConfig().configPath,
    });
  });

  admin.post("/sites", (req, res) => {
    try {
      const created = addSiteToConfig(req.body || {});
      res.status(201).json({ ok: true, site: created });
    } catch (error) {
      res.status(400).json({ error: "site_create_failed", message: error.message });
    }
  });

  admin.patch("/sites/:id", (req, res) => {
    try {
      const updated = updateSiteInConfig(req.params.id, req.body || {});
      res.json({
        ok: true,
        site: { id: updated.id, name: updated.name, origins: updated.origins, docsMode: updated.docsMode },
      });
    } catch (error) {
      res.status(400).json({ error: "site_update_failed", message: error.message });
    }
  });

  admin.delete("/sites/:id", (req, res) => {
    try {
      res.json(deleteSiteFromConfig(req.params.id));
    } catch (error) {
      res.status(400).json({ error: "site_delete_failed", message: error.message });
    }
  });

  admin.get("/overview", withSite, (req, res) => {
    res.json(analytics.getOverview(req.adminSite.id, filterOptions(req.query)));
  });

  admin.get("/series", withSite, (req, res) => {
    res.json({ series: analytics.getDailySeries(req.adminSite.id, filterOptions(req.query)) });
  });

  admin.get("/questions", withSite, (req, res) => {
    res.json(
      analytics.getQuestions(req.adminSite.id, {
        ...filterOptions(req.query),
        search: req.query.search,
        missOnly: req.query.missOnly === "1" || req.query.missOnly === "true",
        reason: req.query.reason,
        limit: req.query.limit,
        offset: req.query.offset,
      })
    );
  });

  admin.get("/weak", withSite, (req, res) => {
    res.json({ rows: analytics.getWeakAnswers(req.adminSite.id, filterOptions(req.query)) });
  });

  admin.get("/docs", withSite, (req, res) => {
    res.json({
      rows: analytics.getDocPerformance(req.adminSite.id, {
        ...filterOptions(req.query),
        neverCited: req.query.neverCited === "1" || req.query.neverCited === "true",
        limit: req.query.limit,
      }),
    });
  });

  admin.get("/handoffs", withSite, (req, res) => {
    res.json({ rows: analytics.getHandoffs(req.adminSite.id, filterOptions(req.query)) });
  });

  admin.get("/gaps", withSite, (req, res) => {
    res.json({
      rows: analytics.listGaps(req.adminSite.id, {
        status: req.query.status || null,
        limit: req.query.limit,
      }),
    });
  });

  admin.get("/gaps/:id", withSite, (req, res) => {
    const gap = analytics.listGaps(req.adminSite.id, { limit: 500 }).find((row) => row.id === req.params.id);
    if (!gap) return res.status(404).json({ error: "gap_not_found" });
    res.json({ gap, samples: analytics.getGapQuestions(req.adminSite.id, gap) });
  });

  admin.post("/gaps/:id/status", withSite, (req, res) => {
    try {
      const ok = analytics.updateGapStatus(req.adminSite.id, req.params.id, req.body?.status);
      if (!ok) return res.status(404).json({ error: "gap_not_found" });
      res.json({ ok: true });
    } catch (error) {
      res.status(400).json({ error: "invalid_status", message: error.message });
    }
  });

  admin.post("/gaps/rebuild", withSite, (req, res) => {
    const days = Number(req.body?.days || req.query.days || 30);
    res.json({ rows: analytics.rebuildGaps(req.adminSite.id, { days }) });
  });

  admin.get("/health", withSite, (req, res) => {
    res.json(analytics.getHealth(req.adminSite.id, filterOptions(req.query)));
  });

  admin.get("/status", withSite, (req, res) => {
    const config = loadConfig();
    const startup = getStartupStatus();
    const siteChecks = startup
      ? startup.checks.filter((check) => check.site === req.adminSite.id)
      : [];
    res.json({
      version,
      configPath: config.configPath,
      nodeEnv: config.server.nodeEnv,
      site: req.adminSite.id,
      model: req.adminSite.model,
      startupCheck: startup
        ? siteChecks.length
          ? { ...siteChecks[0], ok: siteChecks.every((check) => check.ok), checks: siteChecks }
          : startup
        : null,
      providers: Object.fromEntries(
        Object.entries(config.providers).map(([name, provider]) => [
          name,
          { configured: provider.configured, baseUrl: provider.baseUrl },
        ])
      ),
      usageToday: analytics.getUsageToday(req.adminSite.id),
      retentionDays: req.adminSite.analytics.retentionDays,
    });
  });

  admin.get("/conversation/:id", withSite, (req, res) => {
    const conversation = analytics.findConversation(req.params.id, req.adminSite.id);
    if (!conversation) return res.status(404).json({ error: "conversation_not_found" });
    res.json({
      conversation,
      questions: analytics.getConversationQuestions(req.params.id, req.adminSite.id),
    });
  });

  admin.delete("/conversation/:id", withSite, (req, res) => {
    const result = analytics.deleteConversation(req.adminSite.id, req.params.id);
    if (!result.conversation) return res.status(404).json({ error: "conversation_not_found" });
    res.json({ ok: true, ...result });
  });

  admin.get("/export", withSite, (req, res) => {
    const dataset = String(req.query.dataset || "questions");
    const format = String(req.query.format || "json");
    const rows = analytics.exportRows(req.adminSite.id, dataset, filterOptions(req.query));
    if (format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="suppbot-${req.adminSite.id}-${dataset}.csv"`);
      return res.send(analytics.toCsv(rows));
    }
    res.setHeader("Content-Disposition", `attachment; filename="suppbot-${req.adminSite.id}-${dataset}.json"`);
    res.json({ site: req.adminSite.id, dataset, exportedAt: new Date().toISOString(), rows });
  });

  admin.post("/retention/purge", withSite, (req, res) => {
    const retentionDays = req.body?.retentionDays
      ? Number(req.body.retentionDays)
      : req.adminSite.analytics.retentionDays;
    res.json(analytics.purgeOldData({ siteId: req.adminSite.id, retentionDays }));
  });

  admin.get("/inapp-docs", withSite, async (req, res) => {
    const site = req.adminSite;
    let rows = listSiteDocs(site.id);
    if (rows.length === 0 && site.sources?.length) {
      await ingestSite(site, { log: () => {} });
      rows = listSiteDocs(site.id);
    }
    res.json({
      site: site.id,
      docsMode: site.docsMode || (site.git ? "git" : "in-app"),
      git: site.git
        ? {
            repo: site.git.repo,
            branch: site.git.branch,
            dir: site.git.dir,
            baseUrl: site.git.baseUrl,
            lastSync: getGitSyncStatus(site.id),
          }
        : null,
      rows,
    });
  });

  admin.post("/inapp-docs/:slug/reprocess", withSite, (req, res) => {
    const result = reprocessSiteDoc(req.adminSite, req.params.slug);
    if (!result) return res.status(404).json({ error: "doc_not_found" });
    res.json({ ok: true, ...result });
  });

  admin.get("/inapp-docs/:slug", withSite, (req, res) => {
    const doc = getSiteDoc(req.adminSite.id, req.params.slug);
    if (!doc) return res.status(404).json({ error: "doc_not_found" });
    res.json({ doc });
  });

  admin.post("/inapp-docs", withSite, (req, res) => {
    try {
      const result = saveInAppDoc(req.adminSite, req.body || {});
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(400).json({ error: "doc_save_failed", message: error.message });
    }
  });

  admin.delete("/inapp-docs/:slug", withSite, (req, res) => {
    try {
      const result = deleteInAppDoc(req.adminSite, req.params.slug);
      if (!result.deleted) return res.status(404).json({ error: "doc_not_found" });
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(400).json({ error: "doc_delete_failed", message: error.message });
    }
  });

  admin.post("/docs/sync", withSite, async (req, res) => {
    try {
      const site = req.adminSite;
      if (site.git?.repo) {
        const result = await syncGitSite(site);
        return res.json({ ok: true, mode: "git", ...result });
      }
      const results = await ingestSite(site);
      res.json({ ok: true, mode: "sources", results });
    } catch (error) {
      res.status(500).json({ error: "sync_failed", message: error.message });
    }
  });

  app.use("/api/admin", admin);

  const handleGitWebhook = async (req, res) => {
    const siteId = req.params.siteId || req.query.site || listSites()[0]?.id;
    const site = getSite(siteId);
    if (!site || !site.git?.repo) {
      return res.status(404).json({ error: "git_site_not_found" });
    }
    if (!verifyGitWebhookSignature(req.rawBody, req.headers, site.git.webhookSecret)) {
      return res.status(401).json({ error: "invalid_webhook_signature" });
    }
    const targetBranch = site.git.branch || "main";
    const ref = req.body?.ref;
    if (ref && ref !== `refs/heads/${targetBranch}`) {
      return res.json({ ok: true, skipped: true, reason: `Ignored ref ${ref}` });
    }
    const commits = Array.isArray(req.body?.commits) ? req.body.commits : [];
    const changedFiles = [];
    const removedFiles = [];
    for (const commit of commits) {
      if (Array.isArray(commit.added)) changedFiles.push(...commit.added);
      if (Array.isArray(commit.modified)) changedFiles.push(...commit.modified);
      if (Array.isArray(commit.removed)) removedFiles.push(...commit.removed);
    }
    try {
      const result = await syncGitSite(site, {
        changedFiles: commits.length ? changedFiles : null,
        removedFiles: commits.length ? removedFiles : null,
      });
      res.json({ ok: true, site: site.id, ...result });
    } catch (error) {
      res.status(500).json({ error: "git_sync_failed", message: error.message });
    }
  };
  app.post("/api/webhooks/git", handleGitWebhook);
  app.post("/api/webhooks/git/:siteId", handleGitWebhook);

  app.get("/api/stats", adminAuth, withSite, (req, res) => {
    res.json(analytics.getOverview(req.adminSite.id, filterOptions(req.query)));
  });
  app.get("/api/unanswered", adminAuth, withSite, (req, res) => {
    res.json({ rows: analytics.listGaps(req.adminSite.id, { status: "open" }) });
  });

  const dashboardHandler = (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; " +
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
        "font-src 'self' https://fonts.gstatic.com data:; " +
        "img-src 'self' data:; connect-src 'self'; frame-src https://ko-fi.com; frame-ancestors 'none'; base-uri 'none'"
    );
    const builtDashboard = path.join(frontendDist, "dashboard", "index.html");
    if (!fs.existsSync(builtDashboard)) {
      return res.status(503).send("Frontend not built. Run: pnpm --dir frontend build");
    }
    res.sendFile(builtDashboard);
  };
  app.use("/dashboard", adminAuth, dashboardHandler);

  app.get("/metrics", adminAuth, (_req, res) => {
    const lines = [];
    for (const site of listSites()) {
      const overview = analytics.getOverview(site.id, analytics.rangeFromDays(30));
      const label = `{site="${site.id}"}`;
      lines.push(`suppbot_questions_total${label} ${overview.questions}`);
      lines.push(`suppbot_answered_total${label} ${overview.answered}`);
      lines.push(`suppbot_missed_total${label} ${overview.missed}`);
      lines.push(`suppbot_handoffs_total${label} ${overview.handoffs}`);
      lines.push(`suppbot_p95_latency_ms${label} ${overview.p95LatencyMs}`);
    }
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(lines.join("\n") + "\n");
  });
}
