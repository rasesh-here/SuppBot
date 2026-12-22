import crypto from "crypto";
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { BACKEND_DIR } from "./config.js";
import { allToObjects, getDb } from "./db.js";
import { hashContent } from "./privacy.js";
import { indexMarkdownSource, removeSourceIndex } from "./rag.js";

const execFileAsync = promisify(execFile);

export const SUPPORTED_DOC_EXTENSIONS = [".md", ".mdx", ".txt"];

export function isSupportedDocFilename(filename) {
  const ext = path.extname(String(filename || "").trim()).toLowerCase();
  return SUPPORTED_DOC_EXTENSIONS.includes(ext);
}

function cleanSlug(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/\.(md|mdx|txt)$/i, "")
    .replace(/[^a-z0-9/_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function inAppSourceName(slug) {
  return `in-app/${slug}.md`;
}

function inAppKey(slug) {
  return `in-app:${slug}`;
}

function gitSourceName(relPath) {
  return `git/${relPath.replace(/\\/g, "/")}`;
}

function gitKey(relPath) {
  return `git:${relPath.replace(/\\/g, "/")}`;
}

function extractTitle(content, fallback) {
  const match = String(content || "").match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

export function listSiteDocs(siteId) {
  const db = getDb();
  const rows = allToObjects(
    db
      .prepare(
        "SELECT d.id, d.site_id, d.slug, d.title, d.source_mode, d.source_path, d.source_url, " +
          "d.content_hash, d.commit_sha, d.updated_at, " +
          "(SELECT COUNT(*) FROM chunks c WHERE c.site_id = d.site_id AND c.source = COALESCE(d.source_path, 'in-app/' || d.slug || '.md')) AS chunks " +
          "FROM docs d WHERE d.site_id = ? ORDER BY d.updated_at DESC, d.slug ASC"
      )
      .all(siteId)
  );
  return rows;
}

export function getSiteDoc(siteId, slug) {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, site_id, slug, title, source_mode, source_path, source_url, content, content_hash, commit_sha, updated_at " +
        "FROM docs WHERE site_id = ? AND slug = ?"
    )
    .get(siteId, slug);
  return row ? { ...row } : null;
}

export function getGitSyncStatus(siteId) {
  const db = getDb();
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(`git_sync:${siteId}`);
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value);
  } catch {
    return null;
  }
}

export function saveInAppDoc(site, { slug, title, content, filename = "", sourceUrl = "" }) {
  if (site.docsMode === "git") {
    throw new Error("Site uses Git-based docs tracking; edit docs in the Git repository.");
  }
  if (filename && !isSupportedDocFilename(filename)) {
    throw new Error(`Unsupported file format. Supported formats: ${SUPPORTED_DOC_EXTENSIONS.join(", ")}`);
  }
  const normalizedSlug = cleanSlug(slug || title || filename);
  if (!normalizedSlug) throw new Error("A document slug or title is required");
  const body = String(content || "").trim();
  if (!body) throw new Error("Markdown content is required");

  const docTitle = String(title || "").trim() || extractTitle(body, normalizedSlug);
  const source = inAppSourceName(normalizedSlug);
  const key = inAppKey(normalizedSlug);
  const url = String(sourceUrl || "").trim();
  const now = Date.now();
  const contentHash = hashContent(`${url}\n${body}`);

  const db = getDb();
  const existing = db
    .prepare("SELECT source_mode, source_path FROM docs WHERE site_id = ? AND slug = ?")
    .get(site.id, normalizedSlug);
  if (existing?.source_path && existing.source_path !== source) {
    removeSourceIndex(site.id, `markdown:${existing.source_path}`, existing.source_path);
  }
  const id = `${site.id}:${normalizedSlug}`;
  db.prepare(
    "INSERT INTO docs(id, site_id, slug, title, source_mode, source_path, source_url, content, content_hash, commit_sha, updated_at) " +
      "VALUES (?, ?, ?, ?, 'in-app', ?, ?, ?, ?, NULL, ?) " +
      "ON CONFLICT(site_id, slug) DO UPDATE SET " +
      "title = excluded.title, source_mode = 'in-app', source_path = excluded.source_path, " +
      "source_url = excluded.source_url, content = excluded.content, content_hash = excluded.content_hash, " +
      "commit_sha = NULL, updated_at = excluded.updated_at"
  ).run(id, site.id, normalizedSlug, docTitle, source, url, body, contentHash, now);

  const indexed = indexMarkdownSource(site, { key, source, sourceUrl: url, content: body });
  return {
    doc: getSiteDoc(site.id, normalizedSlug),
    ...indexed,
  };
}

export function deleteInAppDoc(site, slug) {
  if (site.docsMode === "git") {
    throw new Error("Site uses Git-based docs tracking; delete docs in the Git repository.");
  }
  const normalizedSlug = cleanSlug(slug);
  if (!normalizedSlug) return { deleted: false, chunksRemoved: 0 };

  const db = getDb();
  const existing = db
    .prepare("SELECT source_mode, source_path FROM docs WHERE site_id = ? AND slug = ?")
    .get(site.id, normalizedSlug);
  if (!existing) return { deleted: false, chunksRemoved: 0 };
  if (existing.source_mode === "git") {
    throw new Error("Cannot delete a Git-tracked document from the dashboard");
  }

  db.prepare("DELETE FROM docs WHERE site_id = ? AND slug = ?").run(site.id, normalizedSlug);
  const chunksRemoved = removeSourceIndex(
    site.id,
    inAppKey(normalizedSlug),
    existing.source_path || inAppSourceName(normalizedSlug)
  );
  return { deleted: true, chunksRemoved };
}

export function reprocessSiteDoc(site, slug) {
  const doc = getSiteDoc(site.id, slug);
  if (!doc) return null;
  const source = doc.source_path || inAppSourceName(doc.slug);
  const key =
    doc.source_mode === "git"
      ? gitKey(doc.slug)
      : doc.source_mode === "file"
        ? `markdown:${doc.source_path || doc.slug}`
        : inAppKey(doc.slug);
  const indexed = indexMarkdownSource(site, {
    key,
    source,
    sourceUrl: doc.source_url || "",
    content: doc.content,
    force: true,
  });
  const now = Date.now();
  getDb().prepare("UPDATE docs SET updated_at = ? WHERE site_id = ? AND slug = ?").run(now, site.id, doc.slug);
  return {
    doc: getSiteDoc(site.id, doc.slug),
    ...indexed,
  };
}

function collectMarkdownFiles(dirPath, rootDir) {
  if (!fs.existsSync(dirPath)) return [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(full, rootDir));
    } else if (entry.isFile() && isSupportedDocFilename(entry.name)) {
      files.push(path.relative(rootDir, full).split(path.sep).join("/"));
    }
  }
  return files;
}

function buildDocUrl(baseUrl, relPath) {
  if (!baseUrl) return "";
  const cleanBase = baseUrl.replace(/\/$/, "");
  const cleanRel = relPath.replace(/\.md$/i, "").replace(/^\.\//, "");
  return `${cleanBase}/${cleanRel}`;
}

export async function syncGitSite(site, { changedFiles = null, removedFiles = null } = {}) {
  if (!site.git?.repo) {
    throw new Error(`Site "${site.id}" does not have git.repo configured`);
  }
  const branch = site.git.branch || "main";
  const cacheDir = path.join(BACKEND_DIR, "data", "git-cache", site.id);
  fs.mkdirSync(path.dirname(cacheDir), { recursive: true });

  const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  try {
    if (!fs.existsSync(path.join(cacheDir, ".git"))) {
      await execFileAsync("git", ["clone", "--depth", "1", "--branch", branch, site.git.repo, cacheDir], {
        timeout: 60_000,
        env: gitEnv,
      });
    } else {
      await execFileAsync("git", ["-C", cacheDir, "fetch", "--depth", "1", "origin", branch], {
        timeout: 60_000,
        env: gitEnv,
      });
      await execFileAsync("git", ["-C", cacheDir, "reset", "--hard", `origin/${branch}`], {
        timeout: 30_000,
        env: gitEnv,
      });
    }
  } catch (error) {
    const detail = `${error?.stderr || ""}\n${error?.message || ""}`;
    if (/could not read Username|Authentication failed|Repository not found|Permission denied/i.test(detail)) {
      throw new Error(
        "Could not access this Git repository. Make sure the URL is correct and the repository is set to Public (private repos are not supported yet)."
      );
    }
    throw error;
  }

  const { stdout: shaOut } = await execFileAsync("git", ["-C", cacheDir, "rev-parse", "HEAD"], {
    timeout: 10_000,
  });
  const commitSha = shaOut.trim();
  const docsSubdir = site.git.dir && site.git.dir !== "." ? site.git.dir.replace(/^\/+|\/+$/g, "") : "";
  const scanRoot = docsSubdir ? path.join(cacheDir, docsSubdir) : cacheDir;

  const isIncremental = Array.isArray(changedFiles) || Array.isArray(removedFiles);
  const toProcess = isIncremental
    ? [...new Set((changedFiles || []).filter((f) => isSupportedDocFilename(f)))]
    : collectMarkdownFiles(scanRoot, cacheDir);

  const db = getDb();
  const now = Date.now();
  let updated = 0;
  let unchanged = 0;
  let removed = 0;

  for (const relPath of toProcess) {
    if (docsSubdir && !relPath.startsWith(`${docsSubdir}/`) && relPath !== docsSubdir) continue;
    const fullPath = path.resolve(cacheDir, relPath);
    if (!fullPath.startsWith(path.resolve(cacheDir) + path.sep)) continue;
    if (!fs.existsSync(fullPath)) continue;

    const content = fs.readFileSync(fullPath, "utf8");
    const slug = relPath;
    const source = gitSourceName(relPath);
    const key = gitKey(relPath);
    const sourceUrl = buildDocUrl(site.git.baseUrl, relPath);
    const title = extractTitle(content, path.basename(relPath, ".md"));
    const contentHash = hashContent(`${sourceUrl}\n${content}`);

    db.prepare(
      "INSERT INTO docs(id, site_id, slug, title, source_mode, source_path, source_url, content, content_hash, commit_sha, updated_at) " +
        "VALUES (?, ?, ?, ?, 'git', ?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT(site_id, slug) DO UPDATE SET " +
        "title = excluded.title, source_mode = 'git', source_path = excluded.source_path, " +
        "source_url = excluded.source_url, content = excluded.content, content_hash = excluded.content_hash, " +
        "commit_sha = excluded.commit_sha, updated_at = excluded.updated_at"
    ).run(`${site.id}:${slug}`, site.id, slug, title, source, sourceUrl, content, contentHash, commitSha, now);

    const outcome = indexMarkdownSource(site, { key, source, sourceUrl, content });
    if (outcome.skipped) unchanged += 1;
    else updated += 1;
  }

  const staleSlugs = isIncremental
    ? (removedFiles || []).filter((f) => /\.md$/i.test(f))
    : allToObjects(db.prepare("SELECT slug FROM docs WHERE site_id = ? AND source_mode = 'git'").all(site.id))
        .map((row) => row.slug)
        .filter((slug) => !toProcess.includes(slug));

  for (const slug of staleSlugs) {
    db.prepare("DELETE FROM docs WHERE site_id = ? AND slug = ? AND source_mode = 'git'").run(site.id, slug);
    removeSourceIndex(site.id, gitKey(slug), gitSourceName(slug));
    removed += 1;
  }

  db.prepare("INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    `git_sync:${site.id}`,
    JSON.stringify({ commitSha, syncedAt: now, branch, repo: site.git.repo })
  );

  return { commitSha, branch, updated, unchanged, removed };
}

export function verifyGitWebhookSignature(rawBody, headers, secret) {
  if (!secret) return false;
  const hubSig = headers["x-hub-signature-256"];
  if (typeof hubSig === "string" && hubSig.startsWith("sha256=")) {
    const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody || "").digest("hex");
    const left = Buffer.from(hubSig, "utf8");
    const right = Buffer.from(expected, "utf8");
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }
  const token = headers["x-gitlab-token"] || headers["x-webhook-secret"];
  if (typeof token === "string") {
    const left = Buffer.from(token, "utf8");
    const right = Buffer.from(secret, "utf8");
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }
  return false;
}
