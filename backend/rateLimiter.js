import { loadConfig } from "./config.js";
import { hashIp } from "./privacy.js";

const buckets = new Map();
const loginBuckets = new Map();
const WINDOW_MS = 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

function now() {
  return Date.now();
}

function normalizeIp(value) {
  return String(value || "unknown").replace(/^::ffff:/, "");
}

function hit(key, max, windowMs = WINDOW_MS) {
  const current = now();
  const record = buckets.get(key);

  if (!record || current > record.resetAt) {
    buckets.set(key, { count: 1, resetAt: current + windowMs });
    return { allowed: true, remaining: max - 1, resetAt: current + windowMs };
  }

  if (record.count >= max) {
    return { allowed: false, remaining: 0, resetAt: record.resetAt };
  }

  record.count++;
  return { allowed: true, remaining: max - record.count, resetAt: record.resetAt };
}

function tooMany(res, record, message) {
  const retryAfter = Math.max(1, Math.ceil((record.resetAt - now()) / 1000));
  res.setHeader("Retry-After", String(retryAfter));
  return res.status(429).json({ error: "rate_limited", message, retryAfter });
}

/**
 * Resolve the client IP. Forwarded headers are ignored unless TRUST_PROXY is
 * configured, so a visitor cannot spoof a fresh IP on every request.
 */
function clientIpFrom(req) {
  const socketIp = normalizeIp(req.socket?.remoteAddress || req.ip || "unknown");
  const trust = loadConfig().server.trustProxy;
  if (!trust) return socketIp;

  if (req.headers["cf-connecting-ip"]) {
    return normalizeIp(req.headers["cf-connecting-ip"]);
  }

  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length) {
      if (trust === true) return normalizeIp(parts[0]);
      return normalizeIp(parts[Math.max(0, parts.length - trust)]);
    }
  }
  return socketIp;
}

function bucketKey(scope, ip) {
  return `${scope}:${hashIp(ip, scope)}`;
}

export function rateLimitForSite(site = null) {
  return function siteRateLimit(req, res, next) {
    const currentSite = site || req.site;
    if (!currentSite) return res.status(500).json({ error: "site_not_resolved" });
    const ip = clientIpFrom(req);
    const perIp = hit(bucketKey(`ip:${currentSite.id}`, ip), currentSite.limits.perIpPerHour);
    if (!perIp.allowed) return tooMany(res, perIp, "Too many messages from this address. Try again later.");

    const perSite = hit(`site:${currentSite.id}`, currentSite.limits.perSitePerHour);
    if (!perSite.allowed) return tooMany(res, perSite, "This site is receiving too many messages. Try again later.");

    const global = hit("global", currentSite.limits.globalPerHour);
    if (!global.allowed) return tooMany(res, global, "The service is busy. Try again later.");

    next();
  };
}

export function handoffRateLimit(site = null) {
  return function handoffLimit(req, res, next) {
    const currentSite = site || req.site;
    if (!currentSite) return res.status(500).json({ error: "site_not_resolved" });
    const ip = clientIpFrom(req);
    const result = hit(
      bucketKey(`handoff:${currentSite.id}`, ip),
      currentSite.limits.maxHandoffsPerIpPerHour
    );
    if (!result.allowed) return tooMany(res, result, "Too many handoff requests. Try again later.");
    next();
  };
}

export function currentIp(req) {
  return clientIpFrom(req);
}

export function loginRateLimit(req, res, next) {
  const key = bucketKey("login", clientIpFrom(req));
  const record = loginBuckets.get(key);
  if (record && now() <= record.resetAt && record.count >= LOGIN_MAX_FAILURES) {
    return tooMany(res, record, "Too many failed sign-in attempts. Try again later.");
  }
  next();
}

export function recordLoginFailure(req) {
  const key = bucketKey("login", clientIpFrom(req));
  const current = now();
  const record = loginBuckets.get(key);
  if (!record || current > record.resetAt) {
    loginBuckets.set(key, { count: 1, resetAt: current + LOGIN_WINDOW_MS });
    return;
  }
  record.count++;
}

export function recordLoginSuccess(req) {
  loginBuckets.delete(bucketKey("login", clientIpFrom(req)));
}

const cleanup = setInterval(() => {
  const current = now();
  for (const [key, record] of buckets) {
    if (current > record.resetAt) buckets.delete(key);
  }
  for (const [key, record] of loginBuckets) {
    if (current > record.resetAt) loginBuckets.delete(key);
  }
}, 30 * 60 * 1000);
cleanup.unref?.();
