import test from "node:test";
import assert from "node:assert/strict";
import http from "http";

process.env.ANALYTICS_DB_PATH = ":memory:";
process.env.DASHBOARD_PASSWORD = "testpass";
process.env.NODE_ENV = "test";
process.env.SUPPBOT_SKIP_STARTUP_CHECK = "1";
process.env.GROQ_API_KEY = "test-key";
process.env.OPENAI_API_KEY = "test-key";
delete process.env.SUPPBOT_FAKE_AI;

const mock = http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => {
    raw += chunk;
  });
  req.on("end", () => {
    let body = {};
    try {
      body = JSON.parse(raw || "{}");
    } catch {
      body = {};
    }
    if (body.stream) {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content: "Fallback stream answer." }, finish_reason: "stop" }] })}\n\n`
      );
      res.write(`data: ${JSON.stringify({ usage: { prompt_tokens: 12, completion_tokens: 4 } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        id: "mock",
        model: body.model || "mock-model",
        choices: [{ message: { role: "assistant", content: "Fallback model answer." } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      })
    );
  });
});

await new Promise((resolve) => mock.listen(0, "127.0.0.1", resolve));
process.env.GROQ_BASE_URL = `http://127.0.0.1:${mock.address().port}`;
process.env.OPENAI_BASE_URL = process.env.GROQ_BASE_URL;

const { loadConfig } = await import("../config.js");
const { resetDbForTests } = await import("../db.js");
const { createApp } = await import("../server.js");
const { checkModels } = await import("../aiClient.js");

let server;
let base;
let site;
const basic = "Basic " + Buffer.from("admin:testpass").toString("base64");

test.before(async () => {
  resetDbForTests(":memory:");
  site = loadConfig({ reload: true }).sites.find((candidate) => candidate.id === "suppbot");
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => {
  server?.close();
  mock.close();
});

function headers(extra = {}) {
  return { "x-widget-token": site.keys[0], Origin: site.origins[0], ...extra };
}

test("startup model checks include every configured fallback model", async () => {
  const withFallback = {
    ...site,
    model: {
      ...site.model,
      fallback: [{ provider: "openai", name: "fallback-model" }],
    },
  };
  const results = await checkModels(withFallback);
  assert.equal(results.length, 2);
  assert.deepEqual(
    results.map((result) => result.provider),
    ["groq", "openai"]
  );
  assert.ok(results.every((result) => result.ok));
});

test("fallback answers are stored with a question id and counted in analytics", async () => {
  const response = await fetch(`${base}/chat`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "xylophone zebra question" }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.provider, "groq");
  assert.equal(data.answered, true);
  assert.equal(data.missReason, null);
  assert.ok(data.questionId.startsWith("q_"));

  const overviewResponse = await fetch(`${base}/api/admin/overview?site=${site.id}`, {
    headers: { Authorization: basic },
  });
  const overview = await overviewResponse.json();
  assert.ok(overview.questions >= 1);
});

test("streamed fallback answers are stored with a question id and counted in analytics", async () => {
  const response = await fetch(`${base}/chat/stream`, {
    method: "POST",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message: "xylophone zebra stream question" }),
  });
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.match(text, /event: meta/);
  assert.match(text, /event: token/);
  assert.match(text, /event: done/);
  const doneMatch = text.match(/event: done\ndata: (.+)/);
  assert.ok(doneMatch, "expected a done event payload");
  const done = JSON.parse(doneMatch[1]);
  assert.equal(done.provider, "groq");
  assert.equal(done.answered, true);
  assert.equal(done.missReason, null);
  assert.ok(done.questionId.startsWith("q_"));

  const questionsResponse = await fetch(`${base}/api/admin/questions?site=${site.id}`, {
    headers: { Authorization: basic },
  });
  const questions = await questionsResponse.json();
  assert.ok(questions.total >= 2);
  assert.ok(questions.rows.some((row) => row.id === done.questionId && row.answered === 1));
});
