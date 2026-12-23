import { loadConfig } from "./config.js";
import { createHandoff, logEvent } from "./analytics.js";
import { shortSummary } from "./privacy.js";

const DELIVERY_TIMEOUT_MS = 8000;

function transcriptUrl(site, conversationId) {
  const base = loadConfig().server.publicUrl || site.publicUrl || "";
  if (!base) return "";
  return `${base}/dashboard?conversation=${encodeURIComponent(conversationId || "")}`;
}

function buildSummary({ site, question, answer, contact = "", conversationId, history = [] }) {
  const lastUser = question || "No question recorded";
  const reply = shortSummary(answer || "No answer recorded", 400);
  const earlier = history
    .filter((message) => message.role === "user")
    .slice(-3)
    .map((message) => shortSummary(message.content, 100));

  const lines = [
    `Site: ${site.name} (${site.id})`,
  ];
  if (contact) lines.push(`Contact: ${contact}`);
  lines.push(`Question: ${lastUser}`);
  lines.push(`Last answer: ${reply}`);
  if (earlier.length) lines.push(`Earlier questions: ${earlier.join(" | ")}`);
  const link = transcriptUrl(site, conversationId);
  if (link) lines.push(`Transcript (admin only): ${link}`);
  return lines.join("\n");
}

async function postJson(url, body, headers = {}) {
  if (!url) throw new Error("Webhook URL is not configured");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "SuppBot-Handoff/2.0", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Webhook returned HTTP ${res.status}`);
  return true;
}

function normalizeChannels(site) {
  const configured = Array.isArray(site.handoff?.channels)
    ? site.handoff.channels
    : site.handoff?.channels
      ? [site.handoff.channels]
      : [];
  const channels = configured
    .map((channel) => (typeof channel === "string" ? { type: channel } : { ...channel }))
    .filter((channel) => {
      const target = channel.url || channel.webhookUrl || "";
      if (target.includes("${")) {
        console.warn(`[warn] Skipping handoff channel "${channel.type}": unresolved environment variable.`);
        return false;
      }
      return true;
    });

  if (!channels.some((channel) => channel.type === "slack") && process.env.SLACK_WEBHOOK_URL) {
    channels.push({ type: "slack", webhookUrl: process.env.SLACK_WEBHOOK_URL });
  }
  if (!channels.some((channel) => channel.type === "discord") && process.env.DISCORD_WEBHOOK_URL) {
    channels.push({ type: "discord", webhookUrl: process.env.DISCORD_WEBHOOK_URL });
  }
  return channels;
}

async function deliver(channel, context) {
  const { site, summary } = context;
  const type = channel.type;

  if (type === "slack") {
    await postJson(channel.webhookUrl || channel.url || process.env.SLACK_WEBHOOK_URL, {
      text: `:wave: *Human handoff requested* - ${site.name}\n\`\`\`${summary}\`\`\``,
    });
    return;
  }

  if (type === "discord") {
    await postJson(channel.webhookUrl || channel.url || process.env.DISCORD_WEBHOOK_URL, {
      content: `**Human handoff requested** - ${site.name}\n\`\`\`${summary}\`\`\``.slice(0, 1900),
    });
    return;
  }

  throw new Error(`Unknown handoff channel type "${type}"`);
}

/**
 * Record the handoff first, then deliver it. A failed Slack webhook must never
 * lose the transcript.
 */
export async function triggerHandoff({
  site,
  conversationId,
  questionId,
  question,
  answer,
  history = [],
  contact = "",
  reason = "visitor_requested",
  channel = "",
  deliverTo = true,
}) {
  const summary = buildSummary({ site, question, answer, contact, conversationId, history });
  const channels = deliverTo ? normalizeChannels(site) : [];
  const id = createHandoff({
    site,
    conversationId,
    channel: channel || channels.map((entry) => entry.type).join(",") || "none",
    reason,
    summary,
    contact,
    questionId,
  });

  const deliveries = await Promise.allSettled(
    channels.map(async (entry) => {
      await deliver(entry, { site, summary, contact, question, conversationId, reason });
      return entry.type;
    })
  );

  const results = deliveries.map((outcome, index) => {
    const type = channels[index]?.type || "unknown";
    if (outcome.status === "fulfilled") return { type, ok: true, detail: outcome.value?.url || "" };
    logEvent({
      siteId: site.id,
      type: "webhook_error",
      payload: { channel: type, error: outcome.reason?.message || "delivery failed", handoffId: id },
    });
    return { type, ok: false, error: outcome.reason?.message || "delivery failed" };
  });

  return { id, summary, deliveries: results, channels: channels.map((entry) => entry.type) };
}

const ALERT_COOLDOWN_MS = 5 * 60_000;
const lastAdminAlertAt = new Map();

/**
 * Notify configured Slack/Discord webhooks when the AI provider is down or
 * rate-limited. Debounced per site to avoid alert storms.
 */
export async function notifyAdminError({ site, errorMessage, conversationId = "" }) {
  const channels = normalizeChannels(site);
  if (!channels.length) return;

  const key = site.id || "default";
  const now = Date.now();
  if (now - (lastAdminAlertAt.get(key) || 0) < ALERT_COOLDOWN_MS) return;
  lastAdminAlertAt.set(key, now);

  const link = transcriptUrl(site, conversationId);
  const text = [
    `SuppBot AI alert - ${site.name} (${site.id})`,
    `Model: ${site.model?.provider || "unknown"}/${site.model?.name || "unknown"}`,
    `Error: ${shortSummary(errorMessage || "unknown error", 300)}`,
    ...(link ? [`Dashboard: ${link}`] : []),
  ].join("\n");

  await Promise.allSettled(
    channels.map(async (entry) => {
      if (entry.type === "slack") {
        await postJson(entry.webhookUrl || entry.url || process.env.SLACK_WEBHOOK_URL, {
          text: `:warning: *SuppBot AI alert* - ${site.name}\n\`\`\`${text}\`\`\``,
        });
      } else if (entry.type === "discord") {
        await postJson(entry.webhookUrl || entry.url || process.env.DISCORD_WEBHOOK_URL, {
          content: `**SuppBot AI alert** - ${site.name}\n\`\`\`${text}\`\`\``.slice(0, 1900),
        });
      }
    })
  );
}
