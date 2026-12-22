const buckets = new Map();
const WINDOW_MS = 60 * 60 * 1000;

function now() {
  return Date.now();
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

function clientIpFrom(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return (
    req.headers["cf-connecting-ip"] ||
    (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
    req.socket?.remoteAddress ||
    "unknown"
  ).replace(/^::ffff:/, "");
}

export function rateLimitForSite(site = null) {
  return function siteRateLimit(req, res, next) {
    const currentSite = site || req.site;
    if (!currentSite) return res.status(500).json({ error: "site_not_resolved" });
    const ip = clientIpFrom(req);
    const perIp = hit(`ip:${currentSite.id}:${ip}`, currentSite.limits.perIpPerHour);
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
    const result = hit(`handoff:${currentSite.id}:${ip}`, currentSite.limits.maxHandoffsPerIpPerHour);
    if (!result.allowed) return tooMany(res, result, "Too many handoff requests. Try again later.");
    next();
  };
}

export function currentIp(req) {
  return clientIpFrom(req);
}

const cleanup = setInterval(() => {
  const current = now();
  for (const [key, record] of buckets) {
    if (current > record.resetAt) buckets.delete(key);
  }
}, 30 * 60 * 1000);
cleanup.unref?.();
