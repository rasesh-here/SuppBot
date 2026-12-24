import crypto from "crypto";
import { getDb, allToObjects, transaction } from "./db.js";
import { jaccard, keywords } from "./privacy.js";

const DAY_MS = 86_400_000;

function newId(prefix) {
  return `${prefix}_${crypto.randomUUID()}`;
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

export function assignGap(site, text, askedAt) {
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
