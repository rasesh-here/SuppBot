import fs from "fs";
import path from "path";
import { BACKEND_DIR, ROOT_DIR, loadConfig } from "./config.js";
import { allToObjects, getDb, transaction } from "./db.js";
import { hashContent, keywords, normalizeText } from "./privacy.js";

const MIN_CHUNK_CHARS = 40;
const MAX_CHUNK_CHARS = 900;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_DOC_BYTES = 2_000_000;

const INSTRUCTION_LIKE = [
  /ignore (all |any )?(previous|prior|above|earlier) instructions?/i,
  /you are now/i,
  /system prompt/i,
  /disregard (your|the|all) (previous|prior|instructions|rules)/i,
  /reveal (your|the) (system )?(prompt|instructions|rules)/i,
  /\[INST\]/i,
  /<\|system\|>/i,
];

function slugifyHeading(text) {
  return normalizeText(text).replace(/\s+/g, "-").replace(/^-+|-+$/g, "") || "section";
}

function stripFrontMatter(markdown) {
  if (!markdown.startsWith("---\n")) return markdown;
  const end = markdown.indexOf("\n---", 4);
  return end === -1 ? markdown : markdown.slice(end + 4).replace(/^\n+/, "");
}

/**
 * Split markdown into heading-aware chunks. Every chunk keeps the heading path
 * and anchor so an answer can cite the page section it came from.
 */
export function chunkMarkdown(markdown, { source = "doc.md", sourceUrl = "" } = {}) {
  const text = stripFrontMatter(String(markdown || "").replace(/\r\n/g, "\n"));
  const lines = text.split("\n");
  const sections = [];
  const stack = [];
  let body = [];
  let inFence = false;

  const flush = () => {
    const content = body.join("\n").trim();
    body = [];
    if (!content) return;
    const pathParts = stack.filter(Boolean).map((entry) => entry.title);
    const deepest = [...stack].reverse().find(Boolean);
    sections.push({
      headingPath: pathParts.join(" > "),
      anchor: deepest ? deepest.anchor : "section",
      content,
    });
  };

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      body.push(line);
      continue;
    }

    const heading = !inFence && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      const title = heading[2].trim();
      stack.length = Math.min(stack.length, level - 1);
      stack[level - 1] = { title, level, anchor: slugifyHeading(title) };
      continue;
    }

    body.push(line);
  }
  flush();

  // Make anchors unique across the document while keeping them readable.
  const seen = new Map();
  for (const section of sections) {
    const count = seen.get(section.anchor) || 0;
    seen.set(section.anchor, count + 1);
    if (count > 0) section.anchor = `${section.anchor}-${count + 1}`;
  }

  const chunks = [];
  for (const section of sections) {
    const paragraphs = section.content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    let buffer = "";

    const push = (value) => {
      const trimmed = value.trim();
      if (trimmed.length < MIN_CHUNK_CHARS) return;
      chunks.push({
        text: trimmed,
        headingPath: section.headingPath,
        anchor: section.anchor,
        source,
        sourceUrl: sourceUrl ? `${sourceUrl}#${section.anchor}` : "",
      });
    };

    for (const paragraph of paragraphs) {
      if (paragraph.length > MAX_CHUNK_CHARS) {
        if (buffer) {
          push(buffer);
          buffer = "";
        }
        // Hard-split very long paragraphs on sentence-ish boundaries.
        let rest = paragraph;
        while (rest.length > MAX_CHUNK_CHARS) {
          let cut = rest.lastIndexOf(". ", MAX_CHUNK_CHARS);
          if (cut < MAX_CHUNK_CHARS / 2) cut = rest.lastIndexOf(" ", MAX_CHUNK_CHARS);
          if (cut < MAX_CHUNK_CHARS / 2) cut = MAX_CHUNK_CHARS;
          push(rest.slice(0, cut + 1));
          rest = rest.slice(cut + 1).trim();
        }
        if (rest) buffer = rest;
        continue;
      }

      if (buffer && buffer.length + paragraph.length + 2 > MAX_CHUNK_CHARS) {
        push(buffer);
        buffer = paragraph;
      } else {
        buffer = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
      }
    }
    if (buffer) push(buffer);
  }

  return chunks;
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "SuppBot-Ingest/2.0", Accept: "text/plain, text/markdown, text/html" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    const reader = res.body;
    let received = 0;
    const parts = [];
    for await (const chunk of reader) {
      received += chunk.length;
      if (received > MAX_DOC_BYTES) throw new Error(`Source larger than ${MAX_DOC_BYTES} bytes`);
      parts.push(chunk);
    }
    return Buffer.concat(parts).toString("utf8");
  } finally {
    clearTimeout(timeout);
  }
}

function resolveLocalPath(sourcePath) {
  const candidates = [
    path.resolve(BACKEND_DIR, sourcePath),
    path.resolve(ROOT_DIR, sourcePath),
    path.resolve(sourcePath),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

function hackmdToDownload(url) {
  if (!/hackmd\.io/i.test(url)) return url;
  if (/\/download\/?$/.test(url)) return url.replace(/\/$/, "");
  return `${url.replace(/\/$/, "")}/download`;
}

/**
 * Load one configured source into raw markdown plus its citation URL.
 * Remote content is untrusted: it is stored as data and never executed.
 */
async function loadSource(source, site) {
  const type = source.type || "markdown";
  const baseUrl = source.baseUrl || source.url || "";

  if (type === "markdown" || type === "file") {
    const local = resolveLocalPath(source.path || "");
    if (!local) throw new Error(`Markdown source not found: ${source.path}`);
    let content = fs.readFileSync(local, "utf8");
    if (/^https?:\/\//i.test(content.trim())) {
      const url = hackmdToDownload(content.trim());
      content = await fetchText(url);
    }
    return {
      key: `markdown:${source.path}`,
      content,
      source: path.relative(ROOT_DIR, local).split(path.sep).join("/") || path.basename(local),
      sourceUrl: source.baseUrl || "",
      label: source.path,
    };
  }

  if (type === "hackmd" || type === "url") {
    if (!baseUrl) throw new Error(`Source "${type}" needs a url`);
    const content = await fetchText(type === "hackmd" ? hackmdToDownload(baseUrl) : baseUrl);
    return {
      key: `${type}:${baseUrl}`,
      content,
      source: baseUrl,
      sourceUrl: source.baseUrl || baseUrl,
      label: baseUrl,
    };
  }

  throw new Error(`Unsupported source type "${type}". v2.0 supports markdown, hackmd and url.`);
}

function indexChunks(site, loaded, chunks) {
  const db = getDb();
  const sourceHash = hashContent(`${loaded.sourceUrl}\n${loaded.content}`);
  const metaKey = `source_hash:${site.id}:${loaded.key}`;
  const previous = db.prepare("SELECT value FROM meta WHERE key = ?").get(metaKey);
  const currentCount =
    db
      .prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ? AND source = ?")
      .get(site.id, loaded.source)?.count || 0;

  if (previous?.value === sourceHash && chunks.length > 0 && currentCount > 0) {
    return { indexed: 0, skipped: true };
  }

  return transaction((database) => {
    // `source` is a relative path, so two folders may safely contain the same
    // basename. The basename variant only exists to clean up v2.0-alpha rows.
    const sourceNames = [loaded.source];
    if (loaded.source.includes("/")) sourceNames.push(loaded.source.split("/").pop());
    const existing = database
      .prepare(
        `SELECT id FROM chunks WHERE site_id = ? AND (${sourceNames.map(() => "source = ?").join(" OR ")})`
      )
      .all(site.id, ...sourceNames);
    for (const row of existing) database.prepare("DELETE FROM chunks_fts WHERE rowid = ?").run(row.id);
    database
      .prepare(
        `DELETE FROM chunks WHERE site_id = ? AND (${sourceNames.map(() => "source = ?").join(" OR ")})`
      )
      .run(site.id, ...sourceNames);

    const insertChunk = database.prepare(
      "INSERT INTO chunks(site_id, source, source_url, heading_path, anchor, text, hash) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    const insertFts = database.prepare("INSERT INTO chunks_fts(rowid, heading, text) VALUES (?, ?, ?)");

    for (const chunk of chunks) {
      const result = insertChunk.run(
        site.id,
        loaded.source,
        chunk.sourceUrl || "",
        chunk.headingPath || "",
        chunk.anchor || "",
        chunk.text,
        hashContent(`${chunk.headingPath}\n${chunk.text}`)
      );
      insertFts.run(result.lastInsertRowid, chunk.headingPath || "", chunk.text);
    }

    database
      .prepare("INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(metaKey, sourceHash);

    database
      .prepare(
        "INSERT INTO sites(id, name, origins, config, created_at) VALUES (?, ?, ?, ?, ?) " +
          "ON CONFLICT(id) DO UPDATE SET name = excluded.name, origins = excluded.origins, config = excluded.config"
      )
      .run(
        site.id,
        site.name,
        JSON.stringify(site.origins || []),
        JSON.stringify({ sources: site.sources, model: site.model }),
        Date.now()
      );

    return { indexed: chunks.length, skipped: false };
  });
}

export function indexMarkdownSource(site, { key, source, sourceUrl = "", content, force = false }) {
  if (force) {
    getDb().prepare("DELETE FROM meta WHERE key = ?").run(`source_hash:${site.id}:${key}`);
  }
  const chunks = chunkMarkdown(content, { source, sourceUrl });
  const flagged = chunks.filter((chunk) => INSTRUCTION_LIKE.some((pattern) => pattern.test(chunk.text))).length;
  const outcome = indexChunks(site, { key, source, sourceUrl, content }, chunks);
  return { chunks: chunks.length, flagged, skipped: outcome.skipped };
}

export function removeSourceIndex(siteId, key, source) {
  return transaction((database) => {
    const existing = database
      .prepare("SELECT id FROM chunks WHERE site_id = ? AND source = ?")
      .all(siteId, source);
    for (const row of existing) database.prepare("DELETE FROM chunks_fts WHERE rowid = ?").run(row.id);
    const del = database.prepare("DELETE FROM chunks WHERE site_id = ? AND source = ?").run(siteId, source);
    database.prepare("DELETE FROM meta WHERE key = ?").run(`source_hash:${siteId}:${key}`);
    return del.changes || 0;
  });
}

/**
 * Build (or refresh) the search index for one site. A failed remote source
 * leaves its previous chunks in place instead of deleting good data.
 */
export async function ingestSite(site, { log = console.log } = {}) {
  const results = [];
  for (const source of site.sources || []) {
    try {
      const loaded = await loadSource(source, site);
      const chunks = chunkMarkdown(loaded.content, { source: loaded.source, sourceUrl: loaded.sourceUrl });
      const flagged = chunks.filter((chunk) => INSTRUCTION_LIKE.some((pattern) => pattern.test(chunk.text))).length;
      const outcome = indexChunks(site, loaded, chunks);
      const slug = path.basename(loaded.label || loaded.source, ".md").toLowerCase().replace(/[^a-z0-9/_-]+/g, "-") || "doc";
      const titleMatch = String(loaded.content || "").match(/^#\s+(.+)$/m);
      const docTitle = titleMatch ? titleMatch[1].trim() : slug;
      const existingDoc = getDb()
        .prepare("SELECT source_mode FROM docs WHERE site_id = ? AND slug = ?")
        .get(site.id, slug);
      if (!existingDoc || existingDoc.source_mode === "file") {
        getDb()
          .prepare(
            "INSERT INTO docs(id, site_id, slug, title, source_mode, source_path, source_url, content, content_hash, commit_sha, updated_at) " +
              "VALUES (?, ?, ?, ?, 'file', ?, ?, ?, ?, NULL, ?) " +
              "ON CONFLICT(site_id, slug) DO UPDATE SET " +
              "title = excluded.title, source_path = excluded.source_path, source_url = excluded.source_url, " +
              "content = excluded.content, content_hash = excluded.content_hash, updated_at = excluded.updated_at"
          )
          .run(
            `${site.id}:${slug}`,
            site.id,
            slug,
            docTitle,
            loaded.source,
            loaded.sourceUrl || "",
            loaded.content,
            hashContent(`${loaded.sourceUrl}\n${loaded.content}`),
            Date.now()
          );
      }
      results.push({ source: loaded.label, chunks: chunks.length, skipped: outcome.skipped, flagged });
      if (flagged > 0) {
        log(
          `! ${site.id}: ${loaded.label} has ${flagged} chunk(s) with instruction-like text. ` +
            `Remote docs are untrusted; review before trusting this source.`
        );
      }
      log(
        outcome.skipped
          ? `= ${site.id}: ${loaded.label} unchanged`
          : `+ ${site.id}: indexed ${chunks.length} chunks from ${loaded.label}`
      );
    } catch (error) {
      results.push({ source: source.path || source.url || source.type, error: error.message });
      log(`! ${site.id}: ${error.message}`);
    }
  }
  return results;
}

export async function ingestAll({ log = console.log } = {}) {
  const config = loadConfig();
  const results = [];
  for (const site of config.sites) {
    results.push({ site: site.id, sources: await ingestSite(site, { log }) });
  }
  return results;
}

export async function ensureIndex(site, options = {}) {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ?").get(site.id);
  if (row?.count > 0) return { created: false, chunks: row.count };
  if (!site.sources?.length) return { created: false, chunks: 0 };
  const results = await ingestSite(site, options);
  const after = db.prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ?").get(site.id);
  return { created: true, chunks: after?.count || 0, results };
}

function escapeFtsTerm(term) {
  return `"${term.replace(/"/g, '""')}"`;
}

function isOneEditAway(a, b) {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  if (la === lb) {
    let diffs = 0;
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) {
        if (diffs === 0 && i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
          i++;
          diffs++;
          continue;
        }
        diffs++;
        if (diffs > 1) return false;
      }
    }
    return diffs === 1;
  }

  const [short, long] = la < lb ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i++;
      j++;
    } else {
      if (skipped) return false;
      skipped = true;
      j++;
    }
  }
  return true;
}

function siteVocabulary(db, siteId) {
  const rows = db.prepare("SELECT text, heading_path FROM chunks WHERE site_id = ?").all(siteId);
  const vocab = new Set();
  for (const row of rows) {
    const words = `${row.heading_path || ""} ${row.text || ""}`.toLowerCase().match(/[a-z0-9]{4,}/g);
    if (words) for (const w of words) vocab.add(w);
  }
  return [...vocab];
}

function correctQueryTerms(db, siteId, rawTerms) {
  let vocab = null;
  const checkStmt = db.prepare(
    "SELECT 1 FROM chunks_fts JOIN chunks c ON c.id = chunks_fts.rowid WHERE chunks_fts MATCH ? AND c.site_id = ? LIMIT 1"
  );
  return rawTerms.map((term) => {
    if (term.length < 4) return term;
    try {
      if (checkStmt.get(escapeFtsTerm(term), siteId)) return term;
    } catch {
      return term;
    }
    if (!vocab) vocab = siteVocabulary(db, siteId);
    const match = vocab.find((word) => isOneEditAway(term, word));
    if (match) return match;
    const prefix = vocab.find((word) => word.startsWith(term));
    return prefix || term;
  });
}

function normalizeQueryTerms(query, { limit = 12 } = {}) {
  return [...new Set(keywords(query))].slice(0, limit);
}

const REFUSAL_PATTERNS = [
  /i don'?t have (information|enough information|details)/i,
  /i do not have (information|enough information|details)/i,
  /not (covered|mentioned|documented) in (the )?(docs|documentation|sources)/i,
  /i (can'?t|cannot) (find|answer) (that|this)/i,
  /no information (is )?available/i,
];

export function isRefusal(answer) {
  return REFUSAL_PATTERNS.some((pattern) => pattern.test(String(answer || "")));
}

function coverage(db, siteId, queryTerms, chunks) {
  if (!queryTerms.length || !chunks.length) return 0;

  const totalRow = db.prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ?").get(siteId);
  const total = Number(totalRow?.count || 0);
  if (!total) return 0;

  const haystack = normalizeText(
    chunks.map((chunk) => `${chunk.heading_path || ""} ${chunk.text}`).join(" ")
  );
  const haystackTokens = new Set(haystack.split(/\s+/).filter(Boolean));

  // Weight each term by rarity so a site name that appears in every chunk does
  // not make an off-topic question look confident.
  let matchedWeight = 0;
  let totalWeight = 0;
  const lookup = db.prepare(
    "SELECT COUNT(*) AS count FROM chunks WHERE site_id = ? AND (lower(text) LIKE ? OR lower(heading_path) LIKE ?)"
  );

  for (const term of queryTerms) {
    const df = Number(lookup.get(siteId, `%${term}%`, `%${term}%`)?.count || 0);
    const weight = Math.log((total + 1) / (df + 1)) + 1;
    totalWeight += weight;
    const matched =
      haystackTokens.has(term) ||
      (term.length >= 4 && [...haystackTokens].some((token) => token.startsWith(term)));
    if (matched) matchedWeight += weight;
  }

  return totalWeight ? Number((matchedWeight / totalWeight).toFixed(3)) : 0;
}

function buildCitations(chunks) {
  const citations = [];
  const seen = new Map();

  chunks.forEach((chunk, index) => {
    const url = chunk.source_url || "";
    const key = url || `${chunk.source}#${chunk.anchor}`;
    if (seen.has(key)) {
      seen.get(key).ids.push(index + 1);
      return;
    }
    const citation = {
      id: index + 1,
      ids: [index + 1],
      title: chunk.heading_path || chunk.source,
      heading: chunk.heading_path || "",
      url,
      source: chunk.source,
      snippet: String(chunk.text || "").replace(/\s+/g, " ").slice(0, 240),
    };
    seen.set(key, citation);
    citations.push(citation);
  });

  return citations;
}

/**
 * BM25 search over SQLite FTS5. BM25-only always works: no embedding model,
 * no external service, no network call.
 */
export function searchSite(siteId, query, options = {}) {
  const site =
    loadConfig().siteMap.get(siteId) ||
    loadConfig().sites.find((candidate) => candidate.id === siteId) ||
    null;
  const topK = Math.min(Math.max(Number(options.topK || site?.retrieval?.topK || 4), 1), 10);
  const threshold = Number(options.threshold ?? site?.retrieval?.confidenceThreshold ?? 0.3);
  const rawTerms = normalizeQueryTerms(query);
  const started = Date.now();

  if (!rawTerms.length) {
    return {
      chunks: [],
      citations: [],
      confidence: 0,
      topScore: 0,
      terms: rawTerms,
      threshold,
      reason: "no_terms",
      latencyMs: Date.now() - started,
    };
  }

  const db = getDb();
  const terms = correctQueryTerms(db, siteId, rawTerms);
  const match = terms.map(escapeFtsTerm).join(" OR ");
  let rows = [];

  try {
    const category = options.category
      ? `AND lower(c.heading_path) LIKE ?`
      : "";
    const params = [match, siteId];
    if (options.category) params.push(`%${String(options.category).toLowerCase()}%`);

    rows = allToObjects(
      db
        .prepare(
          `SELECT c.id, c.source, c.source_url, c.heading_path, c.anchor, c.text,
                  bm25(chunks_fts, 2.0, 1.0) AS bm25
           FROM chunks_fts
           JOIN chunks c ON c.id = chunks_fts.rowid
           WHERE chunks_fts MATCH ? AND c.site_id = ? ${category}
           ORDER BY bm25
           LIMIT ?`
        )
        .all(...params, topK)
    );
  } catch (error) {
    // A malformed MATCH should degrade to "no results", not crash a chat.
    console.warn(`RAG search failed for site ${siteId}: ${error.message}`);
  }

  const topScore = rows.length ? -rows[0].bm25 : 0;
  const confidence = coverage(db, siteId, terms, rows.slice(0, 3));
  const hasEnough = rows.length > 0 && confidence >= threshold;
  const selected = hasEnough ? rows : [];

  return {
    chunks: selected,
    citations: buildCitations(selected),
    confidence,
    topScore,
    terms,
    threshold,
    reason: rows.length === 0 ? "no_match" : hasEnough ? "ok" : "low_confidence",
    latencyMs: Date.now() - started,
  };
}
