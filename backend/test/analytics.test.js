import test from "node:test";
import assert from "node:assert/strict";
import { getDb, resetDbForTests } from "../db.js";
import {
  startConversation,
  logQuestion,
  recordFeedback,
  getOverview,
  getQuestions,
  getTopQuestions,
  listGaps,
  rebuildGaps,
  getDocPerformance,
  getUsageToday,
  deleteConversation,
  toCsv,
} from "../analytics.js";

const site = {
  id: "analytics-test",
  name: "Analytics Test",
  analytics: { enabled: true, redact: true },
  limits: { retentionDays: 90 },
  model: {},
  widget: {},
};

function citation(heading) {
  return {
    id: 1,
    title: heading,
    heading,
    url: `https://docs.example/#${heading}`,
    source: "docs.md",
    snippet: "snippet",
  };
}

test("questions, answers, feedback and gaps are logged per site", () => {
  resetDbForTests();
  getDb()
    .prepare(
      "INSERT INTO chunks(id, site_id, source, source_url, heading_path, anchor, text, hash) VALUES (1, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(site.id, "docs.md", "https://docs.example/#pricing", "Pricing", "pricing", "Pro costs $5", "hash");

  const conversationId = startConversation({
    site,
    pageUrl: "/pricing",
    lang: "en",
    ip: "hashed-ip",
  });

  const good = logQuestion({
    site,
    conversationId,
    text: "How much is Pro? mail me at user@example.com",
    retrievalReason: "ok",
    answer: "Pro costs $5 per month [1]",
    confidence: 0.8,
    topScore: 4,
    citations: [citation("Pricing")],
    chunks: [{ id: 1, score: 4 }],
    latencyMs: 120,
    tokensIn: 100,
    tokensOut: 40,
    model: "test-model",
    provider: "test",
  });
  assert.equal(good.answered, true);
  assert.equal(good.missReason, null);

  const missed = logQuestion({
    site,
    conversationId,
    text: "Who is the CEO?",
    retrievalReason: "no_match",
    answer: "I don't have information on that in the documentation I have.",
    confidence: 0,
    topScore: 0,
    citations: [],
    chunks: [],
    latencyMs: 5,
  });
  assert.equal(missed.missReason, "low_retrieval");

  const overview = getOverview(site.id, {});
  assert.equal(overview.questions, 2);
  assert.equal(overview.conversations, 1);
  assert.equal(overview.answered, 1);
  assert.equal(overview.missed, 1);
  assert.equal(overview.up + overview.down, 0);
  assert.equal(overview.tokensIn, 100);
  assert.equal(overview.tokensOut, 40);

  const questions = getQuestions(site.id, {});
  assert.equal(questions.total, 2);
  const first = questions.rows.find((row) => row.id === good.questionId);
  assert.match(first.text_redacted, /\[email\]/);
  assert.match(first.answer_redacted, /Pro costs/);
  assert.equal(first.page_url, "/pricing");

  assert.equal(recordFeedback({ siteId: site.id, questionId: good.questionId, value: -1 }), true);
  assert.equal(recordFeedback({ siteId: site.id, questionId: "missing", value: 1 }), false);

  const afterFeedback = getOverview(site.id, {});
  assert.equal(afterFeedback.down, 1);
  assert.equal(afterFeedback.helpfulRate, 0);
  const downRow = getQuestions(site.id, {}).rows.find((row) => row.id === good.questionId);
  assert.equal(downRow.miss_reason, "thumbs_down");

  const top = getTopQuestions(site.id, {});
  assert.ok(top.length >= 2);

  const gaps = rebuildGaps(site.id, { days: 30 });
  assert.ok(gaps.length >= 1);
  assert.equal(listGaps(site.id, { status: "open" }).length, gaps.length);

  const docs = getDocPerformance(site.id, {});
  assert.ok(docs.some((row) => row.heading_path === "Pricing" && row.citations === 1));
});

test("every analytics query is scoped by site_id", () => {
  resetDbForTests();
  logQuestion({
    site,
    conversationId: startConversation({ site, pageUrl: "/", lang: "en", ip: "x" }),
    text: "Pro plan price",
    retrievalReason: "ok",
    answer: "Pro costs $5 [1]",
    confidence: 0.8,
    topScore: 2,
    citations: [citation("Pricing")],
    chunks: [],
  });

  const other = getOverview("other-site", {});
  assert.equal(other.questions, 0);
  assert.equal(getQuestions("other-site", {}).total, 0);
  assert.equal(listGaps("other-site", {}).length, 0);
  assert.equal(getDocPerformance("other-site", {}).length, 0);
});

test("a repeated question within five minutes is marked rephrased", () => {  resetDbForTests();
  const conversationId = startConversation({ site, pageUrl: "/", lang: "en", ip: "x" });
  logQuestion({
    site,
    conversationId,
    text: "How do I cancel my subscription?",
    retrievalReason: "ok",
    answer: "Open Settings > Billing [1]",
    confidence: 0.9,
    topScore: 4,
    citations: [citation("Billing")],
    chunks: [],
  });
  const repeated = logQuestion({
    site,
    conversationId,
    text: "How can I cancel my subscription?",
    retrievalReason: "ok",
    answer: "Open Settings > Billing [1]",
    confidence: 0.9,
    topScore: 4,
    citations: [citation("Billing")],
    chunks: [],
  });
  assert.equal(repeated.rephrased, true);
  assert.equal(repeated.missReason, "rephrased");
});

test("analytics can be switched off without losing daily usage counts", () => {
  resetDbForTests();
  const privateSite = {
    ...site,
    id: "private-site",
    analytics: { enabled: false, redact: true },
  };
  const conversationId = startConversation({ site: privateSite, pageUrl: "/secret", lang: "en", ip: "x" });
  assert.equal(conversationId, null);

  const logged = logQuestion({
    site: privateSite,
    conversationId,
    text: "private question with user@example.com",
    retrievalReason: "ok",
    answer: "private answer",
    confidence: 0.9,
    topScore: 2,
    citations: [citation("Pricing")],
    chunks: [],
    tokensIn: 50,
    tokensOut: 20,
  });
  assert.equal(logged.questionId, null);
  assert.equal(getQuestions("private-site", {}).total, 0);
  const usage = getUsageToday("private-site");
  assert.equal(usage.questions, 1);
  assert.equal(usage.tokensIn, 50);
});

test("fallback answers are logged with the answered override", () => {
  resetDbForTests();
  const conversationId = startConversation({ site, pageUrl: "/", lang: "en", ip: "x" });
  const logged = logQuestion({
    site,
    conversationId,
    text: "xylophone zebra question",
    retrievalReason: "no_match",
    answer: "Here is a helpful answer from the fallback model.",
    confidence: 0,
    topScore: 0,
    citations: [],
    chunks: [],
    answeredOverride: true,
  });
  assert.equal(logged.answered, true);
  assert.equal(logged.missReason, null);
  assert.ok(logged.questionId.startsWith("q_"));
  assert.equal(getQuestions(site.id, {}).total, 1);

  const refused = logQuestion({
    site,
    conversationId,
    text: "another out of scope question",
    retrievalReason: "no_match",
    answer: "I don't have information on that in the documentation I have.",
    confidence: 0,
    topScore: 0,
    citations: [],
    chunks: [],
    answeredOverride: true,
  });
  assert.equal(refused.answered, false);
  assert.equal(refused.missReason, "low_retrieval");
});

test("CSV export neutralizes spreadsheet formula prefixes", () => {
  const csv = toCsv([
    { question: "=HYPERLINK(\"https://evil.example\")", value: 1, note: "plain, text" },
    { question: "+1+1", value: -2, note: "@SUM(A1:A2)" },
    { question: "-cmd", value: 0, note: "normal" },
  ]);
  assert.match(csv, /^"'=HYPERLINK\(""https:\/\/evil\.example""\)",1,"plain, text"$/m);
  assert.match(csv, /^'\+1\+1,-2,'@SUM\(A1:A2\)$/m);
  assert.match(csv, /^'-cmd,0,normal$/m);
});

test("deleteConversation removes its questions, feedback and handoffs", () => {
  resetDbForTests();
  const conversationId = startConversation({ site, pageUrl: "/", lang: "en", ip: "x" });
  const logged = logQuestion({
    site,
    conversationId,
    text: "Delete me",
    retrievalReason: "ok",
    answer: "ok [1]",
    confidence: 0.9,
    topScore: 1,
    citations: [citation("Pricing")],
    chunks: [],
  });
  recordFeedback({ siteId: site.id, questionId: logged.questionId, value: 1 });
  assert.equal(getQuestions(site.id, {}).total, 1);

  const result = deleteConversation(site.id, conversationId);
  assert.equal(result.questions, 1);
  assert.equal(result.conversation, 1);
  assert.equal(getQuestions(site.id, {}).total, 0);
  assert.equal(deleteConversation(site.id, "missing").conversation, 0);
});
