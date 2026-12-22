import test from "node:test";
import assert from "node:assert/strict";
import { deepMerge, loadConfig, resolveSiteByToken, addSiteToConfig, updateSiteInConfig, deleteSiteFromConfig } from "../config.js";
import { resetDbForTests } from "../db.js";

test("deepMerge keeps defaults and replaces arrays", () => {
  const merged = deepMerge({ a: 1, nested: { b: 2 }, list: [1, 2] }, { nested: { c: 3 }, list: [9] });
  assert.equal(merged.a, 1);
  assert.equal(merged.nested.b, 2);
  assert.equal(merged.nested.c, 3);
  assert.deepEqual(merged.list, [9]);
});

test("loadConfig seeds SQLite and resolves sites, keys and default-deny origins", () => {
  resetDbForTests(":memory:");
  const config = loadConfig({ reload: true });
  assert.ok(config.sites.length >= 1);
  const site = config.sites[0];
  assert.ok(site.id);
  assert.ok(Array.isArray(site.origins));
  assert.ok(!site.origins.includes("*"));
  assert.ok(site.origins.some((origin) => origin.includes("localhost")));
  assert.ok(site.model.name, "site inherits the top-level model");
  assert.ok(site.model.refusalText, "site inherits the top-level refusal text");
  assert.ok(site.limits.dailyBudgetUsd >= 0, "site inherits limits");
});

test("a configured widget token resolves to exactly one site", () => {
  resetDbForTests(":memory:");
  const site = loadConfig({ reload: true }).sites.find((candidate) => candidate.keys.length > 0);
  assert.ok(site, "expected a seeded site with a key in SQLite");
  const resolved = resolveSiteByToken(site.keys[0]);
  assert.equal(resolved.id, site.id);
  assert.equal(resolveSiteByToken("not-a-real-token"), null);
  assert.equal(resolveSiteByToken(""), null);
});

test("addSiteToConfig, updateSiteInConfig and deleteSiteFromConfig persist in SQLite", () => {
  resetDbForTests(":memory:");
  loadConfig({ reload: true });
  const initialCount = loadConfig().sites.length;

  const created = addSiteToConfig({
    name: "Acme App",
    origins: "https://acme.example, *",
    docsMode: "in-app",
  });
  assert.equal(created.id, "acme-app");
  assert.ok(created.token.startsWith("pub_acme_app_"));
  assert.deepEqual(created.origins, ["https://acme.example"]);
  assert.equal(loadConfig().sites.length, initialCount + 1);

  const updated = updateSiteInConfig("acme-app", {
    name: "Acme Support",
    origins: "https://support.acme.example",
    docsMode: "git",
    git: { repo: "org/docs", branch: "main", dir: "docs" },
  });
  assert.equal(updated.name, "Acme Support");
  assert.deepEqual(updated.origins, ["https://support.acme.example"]);
  assert.equal(updated.docsMode, "git");
  assert.equal(updated.git.repo, "org/docs");

  const deleted = deleteSiteFromConfig("acme-app");
  assert.equal(deleted.id, "acme-app");
  assert.equal(loadConfig().sites.length, initialCount);
  const lastId = loadConfig().sites[0].id;
  assert.throws(() => deleteSiteFromConfig(lastId), /last remaining site/i);
});

test("indexing docs never wipes a site's widget token or origins", async () => {
  const { indexMarkdownSource } = await import("../rag.js");
  resetDbForTests(":memory:");
  loadConfig({ reload: true });
  const created = addSiteToConfig({
    name: "Token Safe",
    origins: "https://safe.example.com",
    docsMode: "in-app",
  });
  const site = loadConfig().siteMap.get(created.id);
  indexMarkdownSource(site, {
    key: "guide",
    source: "guide.md",
    content: "# Guide\n\n## Setup\n\nHello world.",
    force: true,
  });
  const reloaded = loadConfig({ reload: true }).siteMap.get(created.id);
  assert.deepEqual(reloaded.keys, [created.token]);
  assert.ok(reloaded.origins.includes("https://safe.example.com"));
  assert.equal(reloaded.docsMode, "in-app");
});
