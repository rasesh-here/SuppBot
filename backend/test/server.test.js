import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPPBOT_FAKE_AI = "1";
process.env.SUPPBOT_SKIP_STARTUP_CHECK = "1";
process.env.ANALYTICS_DB_PATH = ":memory:";
process.env.DASHBOARD_PASSWORD = "testpass";
process.env.NODE_ENV = "test";

const { loadConfig } = await import("../config.js");
const { resetDbForTests } = await import("../db.js");
const { createApp } = await import("../server.js");

const site = loadConfig().sites.find((candidate) => candidate.keys.length > 0);
site.limits.maxHandoffsPerIpPerHour = 20;
const token = site.keys[0];
const origin = site.origins.find((entry) => entry.includes("localhost")) || site.origins[0];
const basic = "Basic " + Buffer.from("admin:testpass").toString("base64");

let server;
let base;

test.before(async () => {
  resetDbForTests();
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server?.close();
});

function headers(extra = {}) {
  return { "x-widget-token": token, Origin: origin, ...extra };
}

test("health and public config respond", async () => {
  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.status, "ok");

  const configResponse = await fetch(`${base}/api/config`, { headers: headers() });
  assert.equal(configResponse.status, 200);
  const publicConfig = await configResponse.json();
  assert.equal(publicConfig.siteId, site.id);
  assert.equal(publicConfig.version, 2);
  assert.equal(publicConfig.branding.title, site.branding.title);
});

test("chat answers with citations and logs analytics", async () => {
  const response = await fetch(`${base}/chat`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      message: "How do I embed SuppBot on my website?",
      history: [],
      pageUrl: "https://example.com/pricing?secret=1",
      lang: "en",
    }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.ok(data.reply.length > 0);
  assert.equal(data.provider, "fake");
  assert.ok(data.citations.length > 0);
  assert.ok(data.questionId.startsWith("q_"));
  assert.ok(data.conversationId.startsWith("conv_"));

  const feedback = await fetch(`${base}/feedback`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ questionId: data.questionId, value: 1 }),
  });
  assert.equal(feedback.status, 200);
  assert.equal((await feedback.json()).ok, true);

  const overviewResponse = await fetch(
    `${base}/api/admin/overview?site=${site.id}`,
    { headers: { Authorization: basic } }
  );
  assert.equal(overviewResponse.status, 200);
  const overview = await overviewResponse.json();
  assert.ok(overview.questions >= 1);
  assert.ok(overview.up >= 1);
});

test("chat/stream returns meta, tokens and a done event", async () => {
  const response = await fetch(`${base}/chat/stream`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "Where are human handoff notifications sent?", history: [] }),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);
  const text = await response.text();
  assert.match(text, /event: meta/);
  assert.match(text, /event: token/);
  assert.match(text, /event: done/);
  assert.doesNotMatch(text, /event: error/);
});

test("greetings receive a friendly reply without triggering a refusal", async () => {
  for (const msg of ["hello", "how are you", "who are you?"]) {
    const response = await fetch(`${base}/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-widget-token": site.keys[0],
        Origin: site.origins[0],
      },
      body: JSON.stringify({ message: msg }),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.answered, true);
    assert.equal(data.missReason, null);
    assert.ok(data.reply.length > 0);
  }
});

test("low confidence refuses without calling the model", async () => {
  const response = await fetch(`${base}/chat`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "What is the weather in Paris?" }),
  });
  const data = await response.json();
  assert.equal(data.provider, "none");
  assert.equal(data.answered, false);
  assert.equal(data.missReason, "low_retrieval");
  assert.equal(data.citations.length, 0);
});

test("human handoff intent replies warmly and opens handoff when webhook configured", async () => {
  const prev = process.env.SLACK_WEBHOOK_URL;
  process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/T00/B00/TEST";
  try {
    const response = await fetch(`${base}/chat`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ message: "can i talk to a human?" }),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.answered, true);
    assert.equal(data.openHandoff, true);
    assert.equal(data.missReason, null);
  } finally {
    if (prev === undefined) delete process.env.SLACK_WEBHOOK_URL;
    else process.env.SLACK_WEBHOOK_URL = prev;
  }
});

test("a bad origin and a bad token are rejected", async () => {
  const badOrigin = await fetch(`${base}/chat`, {
    method: "POST",
    headers: { "x-widget-token": token, Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hello" }),
  });
  assert.equal(badOrigin.status, 403);

  const noOrigin = await fetch(`${base}/chat`, {
    method: "POST",
    headers: { "x-widget-token": token, "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hello" }),
  });
  assert.equal(noOrigin.status, 403);
  assert.equal((await noOrigin.json()).error, "origin_required");

  const badToken = await fetch(`${base}/chat`, {
    method: "POST",
    headers: { "x-widget-token": "wrong", Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ message: "hello" }),
  });
  assert.equal(badToken.status, 401);
});

test("handoff is disabled without webhook and records message-only request when configured", async () => {
  const prev = process.env.SLACK_WEBHOOK_URL;
  delete process.env.SLACK_WEBHOOK_URL;
  delete process.env.DISCORD_WEBHOOK_URL;

  const disabledRes = await fetch(`${base}/handoff`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "Need help" }),
  });
  assert.equal(disabledRes.status, 400);

  process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.com/services/T00/B00/TEST";
  try {
    const noConsent = await fetch(`${base}/handoff`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ message: "Please follow up", contact: "user@example.com" }),
    });
    assert.equal(noConsent.status, 400);
    assert.equal((await noConsent.json()).error, "consent_required");

    const noContact = await fetch(`${base}/handoff`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ message: "Please follow up", consent: true }),
    });
    assert.equal(noContact.status, 400);
    assert.equal((await noContact.json()).error, "contact_required");

    const response = await fetch(`${base}/handoff`, {
      method: "POST",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        message: "Please follow up",
        contact: "user@example.com",
        consent: true,
        reason: "visitor_requested",
      }),
    });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.ok, true);
    assert.ok(data.handoffId.startsWith("ho_"));
    assert.match(data.summary, /Contact:\s*user@example\.com/);

    const handoffs = await fetch(`${base}/api/admin/handoffs?site=${site.id}`, {
      headers: { Authorization: basic },
    });
    assert.equal(handoffs.status, 200);
    assert.ok((await handoffs.json()).rows.length >= 1);
  } finally {
    if (prev === undefined) delete process.env.SLACK_WEBHOOK_URL;
    else process.env.SLACK_WEBHOOK_URL = prev;
  }
});

test("admin API and dashboard require credentials", async () => {
  const unauthorized = await fetch(`${base}/api/admin/overview?site=${site.id}`);
  assert.equal(unauthorized.status, 401);

  const authorized = await fetch(`${base}/api/admin/overview?site=${site.id}`, {
    headers: { Authorization: basic },
  });
  assert.equal(authorized.status, 200);

  assert.equal((await fetch(`${base}/dashboard`)).status, 401);
  const browserDash = await fetch(`${base}/dashboard`, { headers: { Accept: "text/html" } });
  assert.equal(browserDash.status, 401);
  assert.equal(browserDash.headers.get("www-authenticate"), null);
  assert.match(await browserDash.text(), /Sign in/);

  const loginRes = await fetch(`${base}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "testpass" }),
  });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie && cookie.startsWith("suppbot_session="));

  const cookieDash = await fetch(`${base}/dashboard`, { headers: { Cookie: cookie } });
  assert.equal(cookieDash.status, 200);
  assert.match(await cookieDash.text(), /SuppBot/);

  const logoutRes = await fetch(`${base}/api/admin/logout`, { method: "POST" });
  assert.equal(logoutRes.status, 200);
  const logoutCookies = logoutRes.headers.getSetCookie?.().join("; ") || logoutRes.headers.get("set-cookie") || "";
  assert.match(logoutCookies, /suppbot_logged_out=1/);

  const afterLogout = await fetch(`${base}/dashboard`, {
    headers: { Accept: "text/html", Authorization: basic, Cookie: "suppbot_logged_out=1" },
  });
  assert.equal(afterLogout.status, 401);
  assert.match(await afterLogout.text(), /Sign in/);

  const dashboard = await fetch(`${base}/dashboard`, { headers: { Authorization: basic } });
  assert.equal(dashboard.status, 200);
  assert.match(await dashboard.text(), /SuppBot/);

  const metrics = await fetch(`${base}/metrics`, { headers: { Authorization: basic } });
  assert.equal(metrics.status, 200);
  assert.match(await metrics.text(), /suppbot_questions_total/);
});

test("widget and test page are served with cross-origin headers", async () => {
  const widget = await fetch(`${base}/widget.js`);
  assert.equal(widget.status, 200);
  assert.match(widget.headers.get("cross-origin-resource-policy") || "", /cross-origin/);
  assert.match(await widget.text(), /__SuppBotLoaded/);

  const page = await fetch(`${base}/test.html`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /SuppBot/);
});

test("admin login throttles repeated failures", async () => {
  for (let attempt = 0; attempt < 10; attempt++) {
    const res = await fetch(`${base}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "wrong-password" }),
    });
    assert.equal(res.status, 401);
  }
  const blocked = await fetch(`${base}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "testpass" }),
  });
  assert.equal(blocked.status, 429);
  assert.match(blocked.headers.get("retry-after") || "", /\d+/);
});
