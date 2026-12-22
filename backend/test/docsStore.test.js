import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";

process.env.ANALYTICS_DB_PATH = ":memory:";

const { loadConfig } = await import("../config.js");
const { resetDbForTests } = await import("../db.js");
const { ingestSite, searchSite } = await import("../rag.js");
const {
  listSiteDocs,
  getSiteDoc,
  saveInAppDoc,
  deleteInAppDoc,
  reprocessSiteDoc,
  syncGitSite,
  verifyGitWebhookSignature,
  SUPPORTED_DOC_EXTENSIONS,
  isSupportedDocFilename,
} = await import("../docsStore.js");

test("in-app docs save, immediately update search, and delete cleanly", () => {
  resetDbForTests();
  const site = { id: "inapp-site", name: "InApp", docsMode: "in-app" };

  const saved = saveInAppDoc(site, {
    slug: "sso-setup",
    title: "SSO Setup",
    sourceUrl: "https://docs.example.com/sso",
    content: "# SSO Setup\n\nConfigure SAML 2.0 in Settings > Security > Single Sign On.",
  });

  assert.equal(saved.doc.slug, "sso-setup");
  assert.equal(saved.doc.source_mode, "in-app");
  assert.ok(saved.chunks >= 1);

  const list = listSiteDocs(site.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].chunks, saved.chunks);

  const found = searchSite(site.id, "How do I configure SAML single sign on?");
  assert.ok(found.chunks.length >= 1);
  assert.equal(found.citations[0].url, "https://docs.example.com/sso#sso-setup");

  const fetched = getSiteDoc(site.id, "sso-setup");
  assert.ok(fetched.content.includes("SAML 2.0"));

  const reprocessed = reprocessSiteDoc(site, "sso-setup");
  assert.ok(reprocessed && reprocessed.chunks >= 1);

  const del = deleteInAppDoc(site, "sso-setup");
  assert.equal(del.deleted, true);
  assert.equal(listSiteDocs(site.id).length, 0);

  const afterDelete = searchSite(site.id, "How do I configure SAML single sign on?");
  assert.equal(afterDelete.chunks.length, 0);
});

test("git-tracked site blocks in-app edits and syncs from a git repo", async () => {
  resetDbForTests();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "suppbot-git-test-"));
  const repoDir = path.join(tmpDir, "repo");
  fs.mkdirSync(path.join(repoDir, "docs"), { recursive: true });

  execFileSync("git", ["init", "-b", "main"], { cwd: repoDir });
  execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repoDir });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: repoDir });

  fs.writeFileSync(
    path.join(repoDir, "docs", "billing.md"),
    "# Billing\n\nAnnual plans include a 20% discount when billed yearly in Settings > Billing.\n",
    "utf8"
  );
  execFileSync("git", ["add", "."], { cwd: repoDir });
  execFileSync("git", ["commit", "-m", "init docs"], { cwd: repoDir });

  const site = {
    id: "git-test-site",
    name: "Git Test",
    docsMode: "git",
    git: {
      repo: repoDir,
      branch: "main",
      dir: "docs",
      baseUrl: "https://help.example.com",
      webhookSecret: "top-secret",
    },
  };

  assert.throws(
    () => saveInAppDoc(site, { slug: "hack", title: "Hack", content: "# Hi" }),
    /Git-based docs tracking/
  );

  try {
    const first = await syncGitSite(site);
    assert.equal(first.updated, 1);
    assert.equal(first.removed, 0);
    assert.ok(first.commitSha.length >= 7);

    const search1 = searchSite(site.id, "annual plans discount");
    assert.ok(search1.chunks.length >= 1);
    assert.equal(search1.citations[0].url, "https://help.example.com/docs/billing#billing");

    // Update + remove in git and test incremental sync
    fs.writeFileSync(
      path.join(repoDir, "docs", "api.md"),
      "# API Keys\n\nGenerate API keys in Developer Settings to authenticate your requests.\n",
      "utf8"
    );
    fs.unlinkSync(path.join(repoDir, "docs", "billing.md"));
    execFileSync("git", ["add", "-A"], { cwd: repoDir });
    execFileSync("git", ["commit", "-m", "replace billing with api"], { cwd: repoDir });

    const second = await syncGitSite(site, {
      changedFiles: ["docs/api.md"],
      removedFiles: ["docs/billing.md"],
    });
    assert.equal(second.updated, 1);
    assert.equal(second.removed, 1);

    assert.equal(searchSite(site.id, "annual plans discount").chunks.length, 0);
    assert.ok(searchSite(site.id, "generate api keys").chunks.length >= 1);
  } finally {
    const cacheDir = path.resolve("data/git-cache/git-test-site");
    if (fs.existsSync(cacheDir)) fs.rmSync(cacheDir, { recursive: true, force: true });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("verifyGitWebhookSignature validates GitHub HMAC and GitLab token", () => {
  const secret = "webhook-secret-123";
  const body = Buffer.from('{"ref":"refs/heads/main"}', "utf8");
  const sig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyGitWebhookSignature(body, { "x-hub-signature-256": sig }, secret), true);
  assert.equal(verifyGitWebhookSignature(body, { "x-hub-signature-256": "sha256=deadbeef" }, secret), false);
  assert.equal(verifyGitWebhookSignature(body, { "x-gitlab-token": secret }, secret), true);
  assert.equal(verifyGitWebhookSignature(body, {}, secret), false);
});

test("ingestSite seeds config markdown sources into docs table", async () => {
  resetDbForTests();
  const site = loadConfig({ reload: true }).siteMap.get("suppbot") || loadConfig().sites[0];
  await ingestSite(site, { log: () => {} });
  const docs = listSiteDocs(site.id);
  assert.ok(docs.some((d) => d.slug === "suppbot" && d.source_mode === "file" && d.chunks > 0));
});

test("supported doc formats are enforced in in-app docs", () => {
  resetDbForTests();
  const site = { id: "format-site", name: "FormatTest", docsMode: "in-app" };
  assert.deepEqual(SUPPORTED_DOC_EXTENSIONS, [".md", ".mdx", ".txt"]);
  assert.equal(isSupportedDocFilename("guide.md"), true);
  assert.equal(isSupportedDocFilename("faq.mdx"), true);
  assert.equal(isSupportedDocFilename("notes.txt"), true);
  assert.equal(isSupportedDocFilename("manual.pdf"), false);
  assert.equal(isSupportedDocFilename("doc.docx"), false);

  assert.throws(
    () => saveInAppDoc(site, { filename: "manual.pdf", title: "Manual", content: "hello" }),
    /Unsupported file format/i
  );

  const ok = saveInAppDoc(site, {
    filename: "guide.txt",
    content: "# Guide\n\nConfigure SAML 2.0 in Settings > Security > Single Sign On.",
  });
  assert.equal(ok.doc.slug, "guide");
  assert.ok(ok.chunks >= 1);
});
