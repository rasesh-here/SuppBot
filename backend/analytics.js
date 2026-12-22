import crypto from "crypto";
import { getDb, allToObjects, transaction } from "./db.js";
import { loadConfig } from "./config.js";
import { isRefusal } from "./rag.js";
import { jaccard, keywords, redact } from "./privacy.js";

const DAY_MS = 86_400_000;
const REPHRASE_WINDOW_MS = 5 * 60 * 1000;
const REPHRASE_JACCARD = 0.8;

function newId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function rangeFromDays(days = 30) {
  return { from: Date.now() - Number(days) * DAY_MS, to: Date.now() };
}

function questionFilters(siteId, options = {}, alias = "q") {
  const clauses = [`${alias}.site_id = ?`];
  const params = [siteId];
  if (options.from) {
    clauses.push(`${alias}.asked_at >= ?`);
    params.push(Number(options.from));
  }
  if (options.to) {
    clauses.push(`${alias}.asked_at <= ?`);
    params.push(Number(options.to));
  }
  if (options.category) {
    clauses.push(`lower(${alias}.text_redacted) LIKE ?`);
    params.push(`%${String(options.category).toLowerCase()}%`);
  }
  if (options.pageUrl) {
    clauses.push(
      `${alias}.conversation_id IN (SELECT pc.id FROM conversations pc WHERE pc.page_url = ?)`
    );
    params.push(String(options.pageUrl));
  }
  if (options.lang) {
    clauses.push(`${alias}.conversation_id IN (SELECT lc.id FROM conversations lc WHERE lc.lang = ?)`);
    params.push(String(options.lang));
  }
  return { sql: clauses.join(" AND "), params };
}

function conversationFilters(siteId, options = {}, alias = "c") {
  const clauses = [`${alias}.site_id = ?`];
  const params = [siteId];
  if (options.from) {
    clauses.push(`${alias}.started_at >= ?`);
    params.push(Number(options.from));
  }
  if (options.to) {
    clauses.push(`${alias}.started_at <= ?`);
    params.push(Number(options.to));
  }
  if (options.pageUrl) {
    clauses.push(`${alias}.page_url = ?`);
    params.push(String(options.pageUrl));
  }
  if (options.lang) {
    clauses.push(`${alias}.lang = ?`);
    params.push(String(options.lang));
  }
  return { sql: clauses.join(" AND "), params };
}

export function startConversation({ site, pageUrl = "", lang = "", ip = "" }) {
  if (site.analytics?.enabled === false) return null;
  const db = getDb();
  const id = newId("conv");
  db.prepare(
    `INSERT INTO conversations(id, site_id, started_at, page_url, lang, ip_hash, handoff)
     VALUES (?, ?, ?, ?, ?, ?, 0)`
  ).run(
    id,
    site.id,
    Date.now(),
    String(pageUrl || "").slice(0, 500),
    String(lang || "").slice(0, 20),
    ip ? String(ip) : ""
  );
  return id;
}

export function findConversation(id, siteId) {
  if (!id) return null;
  return (
    getDb()
      .prepare("SELECT * FROM conversations WHERE id = ? AND site_id = ?")
      .get(String(id), siteId) || null
  );
}

export function endConversation(id, siteId) {
  getDb()
    .prepare("UPDATE conversations SET ended_at = ? WHERE id = ? AND site_id = ?")
    .run(Date.now(), String(id), siteId);
}

export function getConversationQuestions(conversationId, siteId) {
  return allToObjects(
    getDb()
      .prepare(
        "SELECT id, text_redacted, answer_redacted, asked_at, answered, citations, miss_reason FROM questions " +
        "WHERE conversation_id = ? AND site_id = ? ORDER BY asked_at ASC"
      )
      .all(String(conversationId), siteId)
  );
}

function detectRephrase(siteId, conversationId, text) {
  if (!conversationId) return false;
  const previous = getDb()
    .prepare(
      "SELECT text_redacted FROM questions WHERE conversation_id = ? AND site_id = ? AND asked_at >= ? " +
      "ORDER BY asked_at DESC LIMIT 5"
    )
    .all(String(conversationId), siteId, Date.now() - REPHRASE_WINDOW_MS);
  if (!previous.length) return false;
  return previous.some(
    (row) => jaccard(keywords(text), keywords(row.text_redacted)) >= REPHRASE_JACCARD
  );
}

function pickMissReason({ retrievalReason, answer, citations, rephrased, answered }) {
  if (retrievalReason === "low_confidence" || retrievalReason === "no_match" || retrievalReason === "no_terms") {
    return "low_retrieval";
  }
  if (isRefusal(answer) || (!answered && citations === 0)) return "model_fallback";
  if (citations === 0) return "no_citation";
  if (rephrased) return "rephrased";
  return null;
}

function dayKey(timestamp = Date.now()) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

/**
 * Aggregate usage is kept even when per-question analytics is switched off, so
 * budget caps keep working without storing anyone's words.
 */
function bumpUsage(siteId, { questions = 0, tokensIn = 0, tokensOut = 0, costUsd = 0 } = {}) {
  const day = dayKey();
  getDb()
    .prepare(
      `INSERT INTO usage_daily(site_id, day, questions, tokens_in, tokens_out, cost_usd)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(site_id, day) DO UPDATE SET
         questions = questions + excluded.questions,
         tokens_in = tokens_in + excluded.tokens_in,
         tokens_out = tokens_out + excluded.tokens_out,
         cost_usd = cost_usd + excluded.cost_usd`
    )
    .run(siteId, day, Number(questions || 0), Number(tokensIn || 0), Number(tokensOut || 0), Number(costUsd || 0));
}

export function logQuestion({
  site,
  conversationId,
  text,
  retrievalReason,
  answer,
  confidence,
  topScore,
  citations = [],
  chunks = [],
  latencyMs = 0,
  tokensIn = 0,
  tokensOut = 0,
  costUsd = 0,
  model = "",
  provider = "",
}) {
  const db = getDb();
  const id = newId("q");
  const redactEnabled = site.analytics?.redact !== false;
  const stored = redactEnabled ? redact(text) : String(text).slice(0, 5000);
  const answered = Boolean(citations.length > 0 && !isRefusal(answer));
  const rephrased = detectRephrase(site.id, conversationId, stored);
  const missReason = pickMissReason({
    retrievalReason,
    answer,
    citations,
    rephrased,
    answered,
  });

  bumpUsage(site.id, { questions: 1, tokensIn, tokensOut, costUsd });

  if (site.analytics?.enabled === false) {
    return { questionId: null, missReason, answered, rephrased };
  }

  transaction((database) => {
    database
      .prepare(
        `INSERT INTO questions(
          id, conversation_id, site_id, asked_at, text_redacted, answer_redacted, top_score, confidence,
          answered, citations, miss_reason, latency_ms, tokens_in, tokens_out, cost_usd, model, provider
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        conversationId || null,
        site.id,
        Date.now(),
        stored,
        redactEnabled ? redact(answer || "") : String(answer || "").slice(0, 5000),
        Number(topScore || 0),
        Number(confidence || 0),
        answered ? 1 : 0,
        citations.length,
        missReason,
        Math.round(latencyMs),
        Math.round(tokensIn),
        Math.round(tokensOut),
        Number(costUsd || 0),
        model || "",
        provider || ""
      );

    const insertRetrieval = database.prepare(
      "INSERT INTO retrievals(site_id, question_id, chunk_id, rank, score) VALUES (?, ?, ?, ?, ?)"
    );
    chunks.forEach((chunk, index) => {
      insertRetrieval.run(site.id, id, chunk.id || null, index + 1, Number(chunk.score || 0));
    });

    if (conversationId) {
      database
        .prepare("UPDATE conversations SET ended_at = ? WHERE id = ? AND site_id = ?")
        .run(Date.now(), conversationId, site.id);
    }
  });

  if (missReason && site.analytics?.enabled !== false) {
    assignGap(site, stored, Date.now());
  }

  return { questionId: id, missReason, answered, rephrased };
}

export function recordFeedback({ siteId, questionId, value, comment = "" }) {
  const db = getDb();
  const question = db
    .prepare("SELECT id FROM questions WHERE id = ? AND site_id = ?")
    .get(String(questionId), siteId);
  if (!question) return false;

  db.prepare("INSERT INTO feedback(site_id, question_id, value, comment, at) VALUES (?, ?, ?, ?, ?)").run(
    siteId,
    String(questionId),
    Number(value) > 0 ? 1 : -1,
    String(comment || "").slice(0, 500),
    Date.now()
  );

  if (Number(value) < 0) {
    db.prepare(
      "UPDATE questions SET miss_reason = COALESCE(miss_reason, 'thumbs_down') WHERE id = ? AND site_id = ?"
    ).run(String(questionId), siteId);
    const row = db.prepare("SELECT text_redacted, asked_at FROM questions WHERE id = ?").get(String(questionId));
    const site = loadConfig().siteMap.get(siteId);
    if (row && site && site.analytics?.enabled !== false) assignGap(site, row.text_redacted, row.asked_at);
  }

  return true;
}

function markHandoff({ siteId, questionId, conversationId }) {
  const db = getDb();
  if (questionId) {
    db.prepare(
      "UPDATE questions SET miss_reason = COALESCE(miss_reason, 'handoff_requested') WHERE id = ? AND site_id = ?"
    ).run(String(questionId), siteId);
  }
  if (conversationId) {
    db.prepare("UPDATE conversations SET handoff = 1 WHERE id = ? AND site_id = ?").run(
      String(conversationId),
      siteId
    );
  }
}

export function createHandoff({ site, conversationId, channel, reason, summary, contact, questionId }) {
  const db = getDb();
  const id = newId("ho");
  db.prepare(
    `INSERT INTO handoffs(id, site_id, conversation_id, channel, reason, summary, contact, at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new')`
  ).run(
    id,
    site.id,
    conversationId || null,
    channel || "webhook",
    String(reason || "").slice(0, 100),
    String(summary || "").slice(0, 2000),
    String(contact || "").slice(0, 500),
    Date.now()
  );
  markHandoff({ siteId: site.id, questionId, conversationId });
  return id;
}

export function logEvent({ siteId, type, payload = {} }) {
  getDb()
    .prepare("INSERT INTO events(site_id, type, payload, at, delivered, attempts) VALUES (?, ?, ?, ?, 0, 0)")
    .run(siteId || null, type, JSON.stringify(payload).slice(0, 4000), Date.now());
}

export function getUsageToday(siteId) {
  const row = getDb()
    .prepare(
      "SELECT COALESCE(SUM(cost_usd), 0) AS cost, COALESCE(SUM(questions), 0) AS questions " +
      "FROM usage_daily WHERE site_id = ? AND day = ?"
    )
    .get(siteId, dayKey());
  return { costUsd: Number(row?.cost || 0), questions: Number(row?.questions || 0) };
}

export function getGlobalUsageToday() {
  const row = getDb()
    .prepare(
      "SELECT COALESCE(SUM(cost_usd), 0) AS cost, COALESCE(SUM(questions), 0) AS questions " +
      "FROM usage_daily WHERE day = ?"
    )
    .get(dayKey());
  return { costUsd: Number(row?.cost || 0), questions: Number(row?.questions || 0) };
}

export function getLastQuestion(conversationId, siteId) {
  if (!conversationId) return null;
  return (
    getDb()
      .prepare(
        "SELECT * FROM questions WHERE conversation_id = ? AND site_id = ? ORDER BY asked_at DESC LIMIT 1"
      )
      .get(String(conversationId), siteId) || null
  );
}

function p95(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, index)];
}

export function getOverview(siteId, options = {}) {
  const db = getDb();
  const questionWhere = questionFilters(siteId, options);
  const convWhere = conversationFilters(siteId, options);

  const totals =
    db
      .prepare(
        `SELECT COUNT(*) AS questions,
                COALESCE(SUM(CASE WHEN answered = 1 THEN 1 ELSE 0 END), 0) AS answered,
                COALESCE(SUM(CASE WHEN miss_reason IS NOT NULL THEN 1 ELSE 0 END), 0) AS missed,
                COALESCE(SUM(citations), 0) AS citations,
                COALESCE(SUM(cost_usd), 0) AS cost,
                COALESCE(SUM(tokens_in), 0) AS tokens_in,
                COALESCE(SUM(tokens_out), 0) AS tokens_out,
                COALESCE(AVG(confidence), 0) AS confidence
         FROM questions q WHERE ${questionWhere.sql}`
      )
      .get(...questionWhere.params) || {};

  const conversations =
    db
      .prepare(
        `SELECT COUNT(*) AS total,
                COALESCE(SUM(CASE WHEN handoff = 1 THEN 1 ELSE 0 END), 0) AS handoffs
         FROM conversations c WHERE ${convWhere.sql}`
      )
      .get(...convWhere.params) || {};

  const feedback =
    db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN f.value = 1 THEN 1 ELSE 0 END), 0) AS up,
                COALESCE(SUM(CASE WHEN f.value = -1 THEN 1 ELSE 0 END), 0) AS down
         FROM feedback f JOIN questions q ON q.id = f.question_id
         WHERE f.site_id = ? AND ${questionWhere.sql}`
      )
      .get(siteId, ...questionWhere.params) || {};

  const likelyResolved =
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM conversations c
         WHERE ${convWhere.sql}
           AND c.handoff = 0
           AND EXISTS (SELECT 1 FROM questions q2 WHERE q2.conversation_id = c.id AND q2.answered = 1)
           AND NOT EXISTS (
             SELECT 1 FROM questions q3 JOIN feedback f3 ON f3.question_id = q3.id
             WHERE q3.conversation_id = c.id AND f3.value = -1
           )
           AND NOT EXISTS (
             SELECT 1 FROM questions q4 WHERE q4.conversation_id = c.id AND q4.miss_reason = 'rephrased'
           )`
      )
      .get(...convWhere.params)?.count || 0;

  const silentExits =
    db
      .prepare(
        `SELECT COUNT(*) AS count FROM conversations c
         WHERE ${convWhere.sql}
           AND c.handoff = 0
           AND NOT EXISTS (
             SELECT 1 FROM questions q5 JOIN feedback f5 ON f5.question_id = q5.id
             WHERE q5.conversation_id = c.id
           )
           AND (SELECT COUNT(*) FROM questions q6 WHERE q6.conversation_id = c.id) <= 1`
      )
      .get(...convWhere.params)?.count || 0;

  const latencies = allToObjects(
    db
      .prepare(
        `SELECT latency_ms FROM questions q WHERE ${questionWhere.sql} AND latency_ms IS NOT NULL LIMIT 10000`
      )
      .all(...questionWhere.params)
  ).map((row) => Number(row.latency_ms));

  const questions = Number(totals.questions || 0);
  const convTotal = Number(conversations.total || 0);
  const rated = Number(feedback.up || 0) + Number(feedback.down || 0);

  return {
    siteId,
    from: options.from || null,
    to: options.to || null,
    questions,
    answered: Number(totals.answered || 0),
    missed: Number(totals.missed || 0),
    conversations: convTotal,
    handoffs: Number(conversations.handoffs || 0),
    up: Number(feedback.up || 0),
    down: Number(feedback.down || 0),
    costUsd: Number(Number(totals.cost || 0).toFixed(6)),
    tokensIn: Number(totals.tokens_in || 0),
    tokensOut: Number(totals.tokens_out || 0),
    avgConfidence: Number(Number(totals.confidence || 0).toFixed(3)),
    answerRate: questions ? Number((Number(totals.answered || 0) / questions).toFixed(3)) : 0,
    missedRate: questions ? Number((Number(totals.missed || 0) / questions).toFixed(3)) : 0,
    helpfulRate: rated ? Number((Number(feedback.up || 0) / rated).toFixed(3)) : 0,
    rated,
    handoffRate: convTotal ? Number((Number(conversations.handoffs || 0) / convTotal).toFixed(3)) : 0,
    contained: convTotal ? Number(((convTotal - Number(conversations.handoffs || 0)) / convTotal).toFixed(3)) : 0,
    likelyResolved,
    likelyResolvedRate: convTotal ? Number((likelyResolved / convTotal).toFixed(3)) : 0,
    silentExits,
    p95LatencyMs: p95(latencies),
  };
}

export function getTopQuestions(siteId, options = {}) {
  const questionWhere = questionFilters(siteId, options);
  const limit = Math.min(Math.max(Number(options.limit || 20), 1), 200);
  return allToObjects(
    getDb()
      .prepare(
        `SELECT lower(trim(text_redacted)) AS question,
                COUNT(*) AS count,
                COALESCE(SUM(CASE WHEN answered = 1 THEN 1 ELSE 0 END), 0) AS answered,
                MAX(asked_at) AS last_seen
         FROM questions q
         WHERE ${questionWhere.sql}
         GROUP BY lower(trim(text_redacted))
         ORDER BY count DESC, last_seen DESC
         LIMIT ?`
      )
      .all(...questionWhere.params, limit)
  );
}

export function getQuestions(siteId, options = {}) {
  const db = getDb();
  const questionWhere = questionFilters(siteId, options);
  const limit = Math.min(Math.max(Number(options.limit || 50), 1), 500);
  const offset = Math.max(Number(options.offset || 0), 0);

  let sql = questionWhere.sql;
  const params = [...questionWhere.params];
  if (options.missOnly) sql += " AND q.miss_reason IS NOT NULL";
  if (options.reason) {
    sql += " AND q.miss_reason = ?";
    params.push(String(options.reason));
  }
  if (options.search) {
    sql += " AND lower(q.text_redacted) LIKE ?";
    params.push(`%${String(options.search).toLowerCase()}%`);
  }

  const base = `FROM questions q LEFT JOIN conversations c ON c.id = q.conversation_id WHERE ${sql}`;
  const total = db.prepare(`SELECT COUNT(*) AS count ${base}`).get(...params)?.count || 0;

  const rows = allToObjects(
    db
      .prepare(
        `SELECT q.id, q.conversation_id, q.asked_at, q.text_redacted, q.answer_redacted,
                q.answered, q.citations, q.confidence, q.miss_reason, q.latency_ms, q.cost_usd,
                q.model, q.provider, c.page_url, c.lang,
                (SELECT f.value FROM feedback f WHERE f.question_id = q.id ORDER BY f.at DESC LIMIT 1) AS feedback
         ${base}
         ORDER BY q.asked_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset)
  );

  return { total, limit, offset, rows };
}

export function getWeakAnswers(siteId, options = {}) {
  const questionWhere = questionFilters(siteId, options);
  return allToObjects(
    getDb()
      .prepare(
        `SELECT q.id, q.asked_at, q.text_redacted, q.miss_reason, q.citations, q.confidence,
                c.page_url,
                (SELECT f.value FROM feedback f WHERE f.question_id = q.id ORDER BY f.at DESC LIMIT 1) AS feedback
         FROM questions q LEFT JOIN conversations c ON c.id = q.conversation_id
         WHERE ${questionWhere.sql}
           AND (
             q.miss_reason IN ('thumbs_down', 'rephrased', 'handoff_requested', 'no_citation')
             OR EXISTS (SELECT 1 FROM feedback f2 WHERE f2.question_id = q.id AND f2.value = -1)
           )
         ORDER BY q.asked_at DESC LIMIT ?`
      )
      .all(...questionWhere.params, Math.min(Number(options.limit || 50), 200))
  );
}

export function getDocPerformance(siteId, options = {}) {
  const clauses = ["ch.site_id = ?"];
  const params = [siteId];
  if (options.from) {
    clauses.push("(r.question_id IS NULL OR q.asked_at >= ?)");
    params.push(Number(options.from));
  }
  if (options.to) {
    clauses.push("(r.question_id IS NULL OR q.asked_at <= ?)");
    params.push(Number(options.to));
  }
  if (options.neverCited) clauses.push("r.question_id IS NULL");

  return allToObjects(
    getDb()
      .prepare(
        `SELECT ch.id, ch.source, ch.source_url, ch.heading_path, ch.anchor,
                COUNT(DISTINCT r.question_id) AS questions,
                COUNT(r.question_id) AS citations,
                COUNT(DISTINCT CASE WHEN f.value = -1 THEN f.id END) AS thumbs_down
         FROM chunks ch
         LEFT JOIN retrievals r ON r.chunk_id = ch.id AND r.site_id = ch.site_id
         LEFT JOIN questions q ON q.id = r.question_id
         LEFT JOIN feedback f ON f.question_id = r.question_id AND f.site_id = ch.site_id
         WHERE ${clauses.join(" AND ")}
         GROUP BY ch.id
         ORDER BY citations DESC, ch.heading_path ASC
         LIMIT ?`
      )
      .all(...params, Math.min(Number(options.limit || 100), 500))
  );
}

export function getHandoffs(siteId, options = {}) {
  const clauses = ["h.site_id = ?"];
  const params = [siteId];
  if (options.from) {
    clauses.push("h.at >= ?");
    params.push(Number(options.from));
  }
  if (options.to) {
    clauses.push("h.at <= ?");
    params.push(Number(options.to));
  }
  return allToObjects(
    getDb()
      .prepare(
        `SELECT h.* FROM handoffs h WHERE ${clauses.join(" AND ")} ORDER BY h.at DESC LIMIT ?`
      )
      .all(...params, Math.min(Number(options.limit || 100), 500))
  );
}

export function getHealth(siteId, options = {}) {
  const db = getDb();
  const from = Number(options.from || Date.now() - 7 * DAY_MS);
  const events = allToObjects(
    db
      .prepare(
        "SELECT type, COUNT(*) AS count FROM events WHERE (site_id = ? OR site_id IS NULL) AND at >= ? GROUP BY type"
      )
      .all(siteId, from)
  );
  const errors = allToObjects(
    db
      .prepare(
        "SELECT type, payload, at FROM events WHERE (site_id = ? OR site_id IS NULL) AND at >= ? " +
        "AND type IN ('model_error','webhook_error','budget_exceeded') ORDER BY at DESC LIMIT 20"
      )
      .all(siteId, from)
  );
  const costByModel = allToObjects(
    db
      .prepare(
        `SELECT model, COUNT(*) AS questions, COALESCE(SUM(cost_usd), 0) AS cost_usd,
                COALESCE(SUM(tokens_in), 0) AS tokens_in, COALESCE(SUM(tokens_out), 0) AS tokens_out
         FROM questions WHERE site_id = ? AND asked_at >= ?
         GROUP BY model ORDER BY cost_usd DESC`
      )
      .all(siteId, from)
  );
  const usageToday = getUsageToday(siteId);
  const site = loadConfig().siteMap.get(siteId);
  const budget = Number(site?.limits?.dailyBudgetUsd || 0);

  return {
    events,
    errors,
    costByModel,
    usageToday,
    budget,
    budgetUsedRatio: budget > 0 ? Number((usageToday.costUsd / budget).toFixed(3)) : 0,
  };
}

export function getDailySeries(siteId, options = {}) {
  const questionWhere = questionFilters(siteId, options);
  return allToObjects(
    getDb()
      .prepare(
        `SELECT date(asked_at / 1000, 'unixepoch') AS day,
                COUNT(*) AS questions,
                COALESCE(SUM(CASE WHEN answered = 1 THEN 1 ELSE 0 END), 0) AS answered,
                COALESCE(SUM(CASE WHEN miss_reason IS NOT NULL THEN 1 ELSE 0 END), 0) AS missed,
                COALESCE(SUM(cost_usd), 0) AS cost_usd
         FROM questions q WHERE ${questionWhere.sql}
         GROUP BY day ORDER BY day ASC`
      )
      .all(...questionWhere.params)
  );
}

/* ------------------------------------------------------------------ *
 * Knowledge gaps                                                      *
 * ------------------------------------------------------------------ */

function clusterMissedQuestions(siteId, { days = 30 } = {}) {
  const since = Date.now() - days * DAY_MS;
  const rows = allToObjects(
    getDb()
      .prepare(
        `SELECT id, text_redacted, asked_at, miss_reason FROM questions
         WHERE site_id = ? AND miss_reason IS NOT NULL AND asked_at >= ?
         ORDER BY asked_at ASC`
      )
      .all(siteId, since)
  );

  const clusters = [];
  for (const row of rows) {
    const tokens = keywords(row.text_redacted);
    if (!tokens.length) continue;
    let best = null;
    let bestScore = 0;
    for (const cluster of clusters) {
      const score = jaccard(tokens, cluster.tokenSet);
      if (score > bestScore) {
        bestScore = score;
        best = cluster;
      }
    }
    if (best && bestScore >= 0.45) {
      best.count++;
      best.firstSeen = Math.min(best.firstSeen, row.asked_at);
      best.lastSeen = Math.max(best.lastSeen, row.asked_at);
      best.days.add(new Date(row.asked_at).toISOString().slice(0, 10));
      best.ids.push(row.id);
      best.texts.push(row.text_redacted);
      for (const token of tokens) best.freq.set(token, (best.freq.get(token) || 0) + 1);
      best.tokenSet = new Set(
        [...best.freq.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([token]) => token)
      );
    } else {
      const freq = new Map();
      for (const token of tokens) freq.set(token, (freq.get(token) || 0) + 1);
      clusters.push({
        count: 1,
        firstSeen: row.asked_at,
        lastSeen: row.asked_at,
        days: new Set([new Date(row.asked_at).toISOString().slice(0, 10)]),
        ids: [row.id],
        texts: [row.text_redacted],
        freq,
        tokenSet: new Set([...freq.keys()].slice(0, 12)),
      });
    }
  }

  return clusters.sort((a, b) => b.count - a.count);
}

function topicFromCluster(cluster) {
  const top = [...cluster.freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([token]) => token);
  if (!top.length) return String(cluster.texts[0] || "untitled").slice(0, 60);
  return top.join(" ");
}

function gapKeywordCsv(cluster) {
  return [...cluster.freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([token]) => token)
    .join(",");
}

function suggestedLocationFor(siteId, questionIds) {
  if (!questionIds.length) return "";
  const ids = questionIds.slice(0, 200);
  const placeholders = ids.map(() => "?").join(",");
  const row = getDb()
    .prepare(
      `SELECT ch.source_url, ch.heading_path, COUNT(*) AS hits
       FROM retrievals r JOIN chunks ch ON ch.id = r.chunk_id
       WHERE r.site_id = ? AND r.question_id IN (${placeholders})
       GROUP BY ch.id ORDER BY hits DESC LIMIT 1`
    )
    .get(siteId, ...ids);
  if (!row) return "";
  return [row.heading_path, row.source_url].filter(Boolean).join(" - ");
}

/**
 * Recompute gaps from missed questions. Statuses on existing gaps are kept so
 * "fixed" does not silently become "open" on the next rebuild.
 */
export function rebuildGaps(siteId, { days = 30 } = {}) {
  const db = getDb();
  const clusters = clusterMissedQuestions(siteId, { days });
  const existing = allToObjects(db.prepare("SELECT * FROM gaps WHERE site_id = ?").all(siteId));
  const used = new Set();

  transaction((database) => {
    for (const cluster of clusters) {
      const topic = topicFromCluster(cluster);
      const tokenSet = cluster.tokenSet;
      let match = null;
      let bestScore = 0;
      for (const gap of existing) {
        if (used.has(gap.id)) continue;
        const score = jaccard(tokenSet, keywords(gap.keywords || gap.topic));
        if (score > bestScore) {
          bestScore = score;
          match = gap;
        }
      }
      if (!match || bestScore < 0.34) match = null;

      const location = suggestedLocationFor(siteId, cluster.ids);
      if (match) {
        used.add(match.id);
        database
          .prepare(
            `UPDATE gaps SET topic = ?, keywords = ?, count = ?, first_seen = ?, last_seen = ?,
                    suggested_location = COALESCE(NULLIF(?, ''), suggested_location)
             WHERE id = ? AND site_id = ?`
          )
          .run(
            match.topic || topic,
            gapKeywordCsv(cluster),
            cluster.count,
            cluster.firstSeen,
            cluster.lastSeen,
            location,
            match.id,
            siteId
          );
      } else {
        const id = newId("gap");
        database
          .prepare(
            `INSERT INTO gaps(id, site_id, topic, keywords, status, first_seen, last_seen, count, suggested_location)
             VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?)`
          )
          .run(id, siteId, topic, gapKeywordCsv(cluster), cluster.firstSeen, cluster.lastSeen, cluster.count, location);
      }
    }

    // Drop stale open gaps that no longer have any missed questions in range.
    for (const gap of existing) {
      if (!used.has(gap.id) && gap.status === "open") {
        const stillOpen = clusters.some(
          (cluster) => jaccard(cluster.tokenSet, keywords(gap.keywords || gap.topic)) >= 0.34
        );
        if (!stillOpen) database.prepare("DELETE FROM gaps WHERE id = ? AND site_id = ?").run(gap.id, siteId);
      }
    }
  });

  verifyGaps(siteId);
  return listGaps(siteId);
}

function assignGap(site, text, askedAt) {
  const db = getDb();
  const tokenSet = new Set(keywords(text));
  if (!tokenSet.size) return null;

  const gaps = allToObjects(db.prepare("SELECT * FROM gaps WHERE site_id = ?").all(site.id));
  let best = null;
  let bestScore = 0;
  for (const gap of gaps) {
    const score = jaccard(tokenSet, keywords(gap.keywords || gap.topic));
    if (score > bestScore) {
      bestScore = score;
      best = gap;
    }
  }

  if (best && bestScore >= 0.45) {
    db.prepare(
      "UPDATE gaps SET count = count + 1, last_seen = MAX(COALESCE(last_seen, 0), ?) WHERE id = ? AND site_id = ?"
    ).run(askedAt, best.id, site.id);
    if (best.status === "verified") {
      db.prepare("UPDATE gaps SET status = 'open', fixed_at = NULL, verify_at = NULL WHERE id = ? AND site_id = ?").run(
        best.id,
        site.id
      );
    }
    return best.id;
  }

  const id = newId("gap");
  const topic = [...tokenSet].slice(0, 3).join(" ");
  db.prepare(
    `INSERT INTO gaps(id, site_id, topic, keywords, status, first_seen, last_seen, count)
     VALUES (?, ?, ?, ?, 'open', ?, ?, 1)`
  ).run(id, site.id, topic, [...tokenSet].slice(0, 10).join(","), askedAt, askedAt);
  return id;
}

export function listGaps(siteId, { status = null, limit = 100 } = {}) {
  const params = [siteId];
  let sql = "SELECT * FROM gaps WHERE site_id = ?";
  if (status) {
    sql += " AND status = ?";
    params.push(status);
  }
  sql += " LIMIT 500";
  const rows = allToObjects(getDb().prepare(sql).all(...params));

  // Rank by frequency × recency. A topic that is asked twice today matters more
  // than one asked fifty times last year.
  const now = Date.now();
  rows.sort((a, b) => {
    const score = (gap) => Number(gap.count || 0) * (1 + 1 / (1 + (now - (gap.last_seen || 0)) / DAY_MS));
    return score(b) - score(a);
  });
  return rows.slice(0, Math.min(Number(limit || 100), 500));
}

export function deleteConversation(siteId, conversationId) {
  const db = getDb();
  const questions = allToObjects(
    db.prepare("SELECT id FROM questions WHERE conversation_id = ? AND site_id = ?").all(String(conversationId), siteId)
  );
  const ids = questions.map((row) => row.id);

  return transaction((database) => {
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      database.prepare(`DELETE FROM feedback WHERE question_id IN (${placeholders})`).run(...ids);
      database.prepare(`DELETE FROM retrievals WHERE question_id IN (${placeholders})`).run(...ids);
      database.prepare(`DELETE FROM questions WHERE id IN (${placeholders})`).run(...ids);
    }
    database.prepare("DELETE FROM handoffs WHERE conversation_id = ? AND site_id = ?").run(String(conversationId), siteId);
    const conversation = database
      .prepare("DELETE FROM conversations WHERE id = ? AND site_id = ?")
      .run(String(conversationId), siteId);
    return {
      questions: ids.length,
      conversation: Number(conversation.changes || 0),
    };
  });
}

export function getGapQuestions(siteId, gap, { limit = 20 } = {}) {
  const db = getDb();
  const max = Math.min(Number(limit || 20), 100);
  const topicWords = keywords(gap.topic).slice(0, 3);

  const query = (words, operator) => {
    if (!words.length) return [];
    const clauses = words.map(() => "lower(text_redacted) LIKE ?");
    const params = words.map((word) => `%${word}%`);
    return allToObjects(
      db
        .prepare(
          `SELECT id, text_redacted, asked_at, miss_reason FROM questions
           WHERE site_id = ? AND ${clauses.join(` ${operator} `)}
           ORDER BY asked_at DESC LIMIT ?`
        )
        .all(siteId, ...params, max)
    );
  };

  // Prefer questions that contain every topic word so a common word like the
  // product name doesn't pull unrelated samples into the modal.
  const strict = query(topicWords, "AND");
  if (strict.length) return strict;
  return query(keywords(gap.keywords || gap.topic).slice(0, 4), "OR");
}

export function updateGapStatus(siteId, gapId, status) {
  const allowed = new Set(["open", "drafted", "fixed", "verified"]);
  if (!allowed.has(status)) throw new Error(`Invalid gap status: ${status}`);
  const db = getDb();
  const gap = db.prepare("SELECT id FROM gaps WHERE id = ? AND site_id = ?").get(String(gapId), siteId);
  if (!gap) return false;

  const now = Date.now();
  const fixedAt = status === "fixed" ? now : status === "open" ? null : undefined;
  const verifyAt = status === "fixed" ? now + 7 * DAY_MS : null;

  if (status === "fixed") {
    db.prepare("UPDATE gaps SET status = ?, fixed_at = ?, verify_at = ? WHERE id = ? AND site_id = ?").run(
      status,
      fixedAt,
      verifyAt,
      String(gapId),
      siteId
    );
  } else {
    db.prepare("UPDATE gaps SET status = ?, verify_at = ? WHERE id = ? AND site_id = ?").run(
      status,
      verifyAt,
      String(gapId),
      siteId
    );
    if (status === "open") db.prepare("UPDATE gaps SET fixed_at = NULL WHERE id = ? AND site_id = ?").run(String(gapId), siteId);
  }
  return true;
}

/**
 * Seven days after a fix, check whether the topic really stopped appearing.
 * "Docs fixed" is not the same as "problem solved".
 */
export function verifyGaps(siteId, { now = Date.now() } = {}) {
  const db = getDb();
  const due = allToObjects(
    db
      .prepare("SELECT * FROM gaps WHERE site_id = ? AND status = 'fixed' AND verify_at IS NOT NULL AND verify_at <= ?")
      .all(siteId, now)
  );

  const results = [];
  for (const gap of due) {
    const words = keywords(gap.keywords || gap.topic).slice(0, 6);
    if (!words.length) continue;
    const clauses = words.map(() => "lower(text_redacted) LIKE ?");
    const params = words.map((word) => `%${word}%`);
    const row = db
      .prepare(
        `SELECT COUNT(*) AS count FROM questions
         WHERE site_id = ? AND miss_reason IS NOT NULL AND asked_at >= ?
           AND (${clauses.join(" OR ")})`
      )
      .get(siteId, now - 7 * DAY_MS, ...params);

    if (Number(row?.count || 0) === 0) {
      db.prepare("UPDATE gaps SET status = 'verified' WHERE id = ? AND site_id = ?").run(gap.id, siteId);
      results.push({ id: gap.id, status: "verified" });
    } else {
      db.prepare("UPDATE gaps SET status = 'open', verify_at = NULL, fixed_at = NULL WHERE id = ? AND site_id = ?").run(
        gap.id,
        siteId
      );
      results.push({ id: gap.id, status: "open", misses: row.count });
    }
  }
  return results;
}

export function purgeOldData({ siteId = null, retentionDays = null } = {}) {
  const db = getDb();
  const config = loadConfig();
  const days = Number(retentionDays ?? config.analytics.retentionDays);
  const cutoff = Date.now() - days * DAY_MS;
  const siteClause = siteId ? " AND site_id = ?" : "";
  const params = siteId ? [cutoff, siteId] : [cutoff];

  const counts = transaction((database) => {
    const questions = database
      .prepare(`SELECT id FROM questions WHERE asked_at < ?${siteClause}`)
      .all(...params);
    const ids = questions.map((row) => row.id);
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      database.prepare(`DELETE FROM feedback WHERE question_id IN (${placeholders})`).run(...ids);
      database.prepare(`DELETE FROM retrievals WHERE question_id IN (${placeholders})`).run(...ids);
      database.prepare(`DELETE FROM questions WHERE id IN (${placeholders})`).run(...ids);
    }
    const conversations = database
      .prepare(`DELETE FROM conversations WHERE started_at < ?${siteClause}`)
      .run(...params);
    const handoffs = database
      .prepare(`DELETE FROM handoffs WHERE at < ?${siteClause}`)
      .run(...params);
    const events = database
      .prepare(`DELETE FROM events WHERE at < ?${siteClause}`)
      .run(...params);
    return {
      questions: ids.length,
      conversations: Number(conversations.changes || 0),
      handoffs: Number(handoffs.changes || 0),
      events: Number(events.changes || 0),
    };
  });

  return { ...counts, retentionDays: days };
}

export function exportRows(siteId, type = "questions", options = {}) {
  if (type === "gaps") return listGaps(siteId, { limit: 500 });
  if (type === "handoffs") return getHandoffs(siteId, { ...options, limit: 500 });
  if (type === "weak") return getWeakAnswers(siteId, { ...options, limit: 500 });
  if (type === "docs") return getDocPerformance(siteId, { ...options, limit: 500 });
  return getQuestions(siteId, { ...options, limit: 500 }).rows;
}

export function toCsv(rows) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]);
  const escape = (value) => {
    if (value === null || value === undefined) return "";
    const text = String(value).replace(/"/g, '""');
    return /[",\n]/.test(text) ? `"${text}"` : text;
  };
  return [
    columns.join(","),
    ...rows.map((row) => columns.map((column) => escape(row[column])).join(",")),
  ].join("\n");
}
