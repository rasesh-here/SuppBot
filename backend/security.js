import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { loadConfig, resolveSiteByToken } from "./config.js";
import { recordLoginFailure, recordLoginSuccess } from "./rateLimiter.js";

const FRONTEND_DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "frontend", "dist");
const SESSION_COOKIE = "suppbot_session";
const LOGOUT_COOKIE = "suppbot_logged_out";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior|above|earlier) instructions?/i,
  /you are now/i,
  /pretend (you are|to be)/i,
  /forget (everything|all|your) instructions/i,
  /system prompt/i,
  /\[INST\]/i,
  /<\|system\|>/i,
  /disregard (your|the|all) (previous|prior|instructions|rules)/i,
  /reveal (your|the) (system )?(prompt|instructions|rules)/i,
  /jailbreak/i,
  /\b(write|create|build|generate)\b.*\b(keylogger|ransomware|malware|phishing)\b/i,
];

function safeEqual(a, b) {
  const left = crypto.createHash("sha256").update(String(a)).digest();
  const right = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(left, right);
}

function extractToken(req) {
  return (
    req.headers["x-widget-token"] ||
    req.body?.widgetToken ||
    (typeof req.headers.authorization === "string" && req.headers.authorization.startsWith("Widget ")
      ? req.headers.authorization.slice(7)
      : null)
  );
}

/**
 * Resolve the widget token to a site. There is no development bypass: a token
 * is required in every environment.
 */
export function siteAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: "unauthorized", message: "Missing widget token." });
  }
  const site = resolveSiteByToken(token);
  if (!site) {
    return res.status(401).json({ error: "unauthorized", message: "Invalid widget token." });
  }
  req.site = site;
  req.widgetToken = token;
  next();
}

/**
 * Per-site origin allowlist, default deny. Every request must carry an allowed
 * Origin header, including server-to-server calls. Same-origin browser GETs
 * may omit Origin, so those are accepted only with Fetch Metadata same-origin.
 */
export function originGuard(site) {
  return function originCheck(req, res, next) {
    const origin = req.headers.origin;
    if (origin) {
      const allowed = site.origins || [];
      if (allowed.includes(origin)) return next();
      console.warn(`[warn] Blocked origin "${origin}" for site "${site.id}". Add it under origins in Dashboard -> Apps & settings.`);
      return res.status(403).json({
        error: "origin_not_allowed",
        message: "This origin is not allowed for this site.",
      });
    }

    const method = String(req.method || "GET").toUpperCase();
    if ((method === "GET" || method === "HEAD") && req.headers["sec-fetch-site"] === "same-origin") {
      return next();
    }

    console.warn(`[warn] Blocked request without Origin for site "${site.id}".`);
    return res.status(403).json({
      error: "origin_required",
      message: "An allowed Origin header is required for this site.",
    });
  };
}

export function validateChatInput(req, res, next) {
  const { message } = req.body || {};
  if (typeof message !== "string") {
    return res.status(400).json({ error: "message_required", message: "A message is required." });
  }
  const trimmed = message.trim();
  if (!trimmed) {
    return res.status(400).json({ error: "message_required", message: "Message cannot be empty." });
  }

  const maxChars = req.site?.limits?.maxMessageChars || 1000;
  if (trimmed.length > maxChars) {
    return res.status(400).json({
      error: "message_too_long",
      message: `Message too long. Keep it under ${maxChars} characters.`,
    });
  }

  // Cheap pre-check only. The real defenses are prompt structure and data
  // wrapping; this filter just removes the laziest attempts.
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(trimmed)) {
      console.warn(`[warn] Prompt-injection pre-check blocked a message for site ${req.site?.id}`);
      return res.status(400).json({
        error: "invalid_input",
        message: "Your message contains patterns that are not allowed.",
      });
    }
  }

  req.body.message = trimmed;
  next();
}

export function sanitizeHistory(history, { maxMessages = 20, maxChars = 1000 } = {}) {
  if (!Array.isArray(history)) return [];
  return history
    .filter(
      (message) =>
        message &&
        typeof message === "object" &&
        ["user", "assistant"].includes(message.role) &&
        typeof message.content === "string" &&
        message.content.trim().length > 0
    )
    .map((message) => ({ role: message.role, content: message.content.slice(0, maxChars) }))
    .slice(-maxMessages);
}

function parseBasic(header) {
  if (typeof header !== "string" || !header.startsWith("Basic ")) return null;
  try {
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    const index = decoded.indexOf(":");
    if (index === -1) return null;
    return { username: decoded.slice(0, index), password: decoded.slice(index + 1) };
  } catch {
    return null;
  }
}

function sessionSecret(admin) {
  const serverSecret = loadConfig().server.sessionSecret;
  const base = `${admin.username}:${admin.password}:${serverSecret}`;
  return crypto.createHash("sha256").update(base).digest();
}

function signSession(username, admin) {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: Date.now() + SESSION_TTL_MS })).toString("base64url");
  const sig = crypto.createHmac("sha256", sessionSecret(admin)).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function parseCookies(header) {
  const out = {};
  if (typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function verifySessionCookie(req, admin) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = crypto.createHmac("sha256", sessionSecret(admin)).update(payload).digest("base64url");
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data?.u || !data?.exp || Date.now() > data.exp) return null;
    return data.u;
  } catch {
    return null;
  }
}

export function adminLogin(req, res) {
  const config = loadConfig();
  const admin = config.admin;
  if (!admin.enabled) {
    return res.json({ ok: true, username: "dev" });
  }
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const ok = safeEqual(username, admin.username) && safeEqual(password, admin.password);

  if (!ok) {
    recordLoginFailure(req);
    return res.status(401).json({ error: "invalid_credentials", message: "Invalid username or password." });
  }

  recordLoginSuccess(req);
  const cookieVal = signSession(username || admin.username, admin);
  const isHttps =
    req.secure ||
    (config.server.trustProxy !== false && req.headers["x-forwarded-proto"] === "https");
  const secureAttr = isHttps ? "; Secure" : "";
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE}=${encodeURIComponent(cookieVal)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}${secureAttr}`,
    `${LOGOUT_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
  ]);
  res.json({ ok: true, username: username || admin.username });
}

export function adminLogout(_req, res) {
  res.setHeader("Set-Cookie", [
    `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
    `${LOGOUT_COOKIE}=1; HttpOnly; SameSite=Lax; Path=/; Max-Age=300`,
  ]);
  res.json({ ok: true });
}

/**
 * Admin auth for the dashboard and admin API. Supports signed session cookies
 * (for the dashboard login page) and Basic auth for APIs and scripts.
 */
export function adminAuth(req, res, next) {
  const config = loadConfig();
  const admin = config.admin;

  if (!admin.enabled) {
    if (config.server.nodeEnv === "production") {
      return res.status(503).json({
        error: "admin_disabled",
        message: "Set DASHBOARD_PASSWORD to enable the dashboard.",
      });
    }
    if (!adminAuth.warned) {
      console.warn("[warn] Dashboard is open because no DASHBOARD_PASSWORD is set (development only).");
      adminAuth.warned = true;
    }
    req.admin = { username: "dev", role: "owner" };
    return next();
  }

  const header = req.headers.authorization || "";
  let ok = false;
  let username = "api";

  const cookies = parseCookies(req.headers.cookie);
  const sessionUser = verifySessionCookie(req, admin);
  const isBrowserHtml = req.method === "GET" && String(req.headers.accept || "").includes("text/html");
  if (sessionUser) {
    ok = true;
    username = sessionUser;
  } else if (isBrowserHtml && cookies[LOGOUT_COOKIE] === "1") {
    ok = false;
  } else {
    const basic = parseBasic(header);
    if (basic) {
      username = basic.username;
      ok = safeEqual(basic.username, admin.username) && safeEqual(basic.password, admin.password);
    }
  }

  if (!ok) {
    const isBrowserRequest = Boolean(
      isBrowserHtml ||
        req.headers["sec-fetch-mode"] ||
        req.headers["sec-fetch-dest"] ||
        req.headers.origin ||
        req.headers.referer
    );
    if (isBrowserHtml) {
      res.setHeader("Cache-Control", "no-store");
      const builtLogin = path.join(FRONTEND_DIST, "login", "index.html");
      if (!fs.existsSync(builtLogin)) {
        return res.status(503).send("Frontend not built. Run: pnpm --dir frontend build");
      }
      return res.status(401).sendFile(builtLogin);
    }
    if (!isBrowserRequest) {
      res.setHeader("WWW-Authenticate", 'Basic realm="SuppBot Dashboard", charset="UTF-8"');
    }
    return res.status(401).json({ error: "unauthorized", message: "Dashboard credentials required." });
  }

  req.admin = { username, role: "owner" };
  next();
}

/**
 * CSRF defense for admin mutations: a browser form is rejected unless it comes
 * from the same origin. Bearer-token clients (no Origin header) are unaffected.
 */
export function adminMutationGuard(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const originUrl = new URL(origin);
    const expected = new URL(req.headers.host?.includes("://") ? req.headers.host : `http://${req.headers.host}`);
    if (originUrl.host === expected.host) return next();
    const isLocal = (h) => h === "localhost" || h === "127.0.0.1";
    if (loadConfig().server.nodeEnv !== "production" && isLocal(originUrl.hostname) && isLocal(expected.hostname)) {
      return next();
    }
  } catch {
    // fall through to rejection
  }
  return res.status(403).json({ error: "cross_origin_blocked" });
}
