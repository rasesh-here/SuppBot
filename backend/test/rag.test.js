import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { resetDbForTests } from "../db.js";
import { chunkMarkdown, ingestSite, searchSite, isRefusal } from "../rag.js";
import { loadConfig } from "../config.js";

test("chunkMarkdown keeps heading paths, anchors and code fences", () => {
  const markdown = [
    "# Product",
    "",
    "Intro text that is long enough to become a chunk on its own.",
    "",
    "## Pricing",
    "",
    "The Pro plan costs $5 per month and supports five devices.",
    "",
    "```js",
    "const price = 5;",
    "```",
    "",
    "## Nested",
    "",
    "### Deep heading",
    "",
    "Deep content that should keep the full heading path in its citation.",
  ].join("\n");

  const chunks = chunkMarkdown(markdown, { source: "doc.md", sourceUrl: "https://docs.example/guide" });
  assert.ok(chunks.length >= 3);
  const pricing = chunks.find((chunk) => chunk.headingPath.endsWith("Pricing"));
  assert.ok(pricing);
  assert.equal(pricing.anchor, "pricing");
  assert.equal(pricing.sourceUrl, "https://docs.example/guide#pricing");
  assert.match(pricing.text, /Pro plan/);
  const deep = chunks.find((chunk) => chunk.headingPath.endsWith("Deep heading"));
  assert.match(deep.headingPath, /Product > Nested > Deep heading/);
});

test("searchSite finds Pricing for a pricing question and refuses out-of-scope", async () => {
  resetDbForTests();
  const site = loadConfig().siteMap.get("suppbot") || loadConfig().sites[0];
  const results = await ingestSite(site, { log: () => {} });
  assert.ok(results.some((row) => row.chunks > 0), "expected at least one indexed source");

  const pricing = searchSite(site.id, "How much does SuppBot cost to self-host?", { threshold: 0.3 });
  assert.ok(pricing.chunks.length > 0);
  assert.ok(pricing.confidence >= 0.3);
  assert.ok(pricing.citations.some((citation) => /pricing/i.test(citation.heading)));
  assert.ok(pricing.citations.every((citation) => !/javascript:/i.test(citation.url)));

  const outOfScope = searchSite(site.id, "Who is the CEO of SuppBot Inc?", { threshold: 0.3 });
  assert.equal(outOfScope.chunks.length, 0);
  assert.ok(["no_match", "low_confidence"].includes(outOfScope.reason));

  const typoPricing = searchSite(site.id, "What are the pricng details?", { threshold: 0.3 });
  assert.ok(typoPricing.chunks.length > 0, "typo 'pricng' should match 'pricing'");
  const typoEmbed = searchSite(site.id, "How to embedd the widgt?", { threshold: 0.3 });
  assert.ok(typoEmbed.chunks.length > 0, "typo 'embedd widgt' should match 'embed widget'");
});

test("chunks are isolated by site_id", async () => {
  resetDbForTests();
  const suppbot = loadConfig().siteMap.get("suppbot") || loadConfig().sites[0];
  await ingestSite(suppbot, { log: () => {} });

  const file = path.join(os.tmpdir(), `suppbot-other-${process.pid}.md`);
  fs.writeFileSync(file, "## Zebra\n\nThe zebra migration happens in April every year.");
  const other = {
    id: "other-site",
    name: "Other",
    origins: [],
    sources: [{ type: "markdown", path: file }],
    retrieval: { topK: 4, confidenceThreshold: 0.2 },
    analytics: { enabled: true },
  };
  await ingestSite(other, { log: () => {} });

  const zebraInOther = searchSite("other-site", "When is the zebra migration?", { threshold: 0.2 });
  assert.ok(zebraInOther.chunks.length > 0);
  const zebraInSuppbot = searchSite(suppbot.id, "When is the zebra migration?", { threshold: 0.2 });
  assert.equal(zebraInSuppbot.chunks.length, 0);

  const pricingInOther = searchSite("other-site", "open source pricing self-host", { threshold: 0.2 });
  assert.equal(pricingInOther.chunks.length, 0);
  fs.unlinkSync(file);
});

test("refusal detection matches the honest-I-don't-know phrase", () => {
  assert.equal(isRefusal("I don't have information on that in the documentation I have."), true);
  assert.equal(isRefusal("The Pro plan costs $5 per month."), false);
});
