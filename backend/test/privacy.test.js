import test from "node:test";
import assert from "node:assert/strict";
import {
  redact,
  normalizeText,
  keywords,
  jaccard,
  hashIp,
  shortSummary,
  tokenSet,
} from "../privacy.js";

test("redact removes emails, phones, card numbers and API keys", () => {
  const input =
    "Email me at person@example.com or +1 (555) 123-4567. " +
    "Card 4111 1111 1111 1111 and key sk-abcdefghijklmnop1234.";
  const output = redact(input);
  assert.match(output, /\[email\]/);
  assert.match(output, /\[phone\]/);
  assert.match(output, /\[card\]/);
  assert.match(output, /\[secret\]/);
  assert.doesNotMatch(output, /person@example\.com/);
  assert.doesNotMatch(output, /4111 1111/);
});

test("redact leaves ordinary support questions alone", () => {
  const input = "How do I cancel my Pro plan and export notes to PDF?";
  assert.equal(redact(input), input);
});

test("redact can be disabled per site", () => {
  const input = "mail me at a@b.com";
  assert.equal(redact(input, { enabled: false }), input);
});

test("normalizeText and keywords drop punctuation and stopwords", () => {
  assert.equal(normalizeText("  Can I   cancel my plan?! "), "can i cancel my plan");
  assert.deepEqual(keywords("How do I cancel my subscription?"), ["cancel", "subscription"]);
});

test("jaccard similarity is stable and bounded", () => {
  assert.equal(jaccard(tokenSet("cancel my plan"), tokenSet("cancel the plan")), 1);
  assert.equal(jaccard("", "anything"), 0);
  assert.equal(jaccard("same words here", "same words here"), 1);
});

test("IP hashes are salted per site and never return the raw IP", () => {
  const a = hashIp("203.0.113.10", "site-a");
  const b = hashIp("203.0.113.10", "site-b");
  assert.match(a, /^[a-f0-9]{24}$/);
  assert.notEqual(a, b);
  assert.notEqual(a, "203.0.113.10");
});

test("shortSummary truncates with an ellipsis", () => {
  const value = shortSummary("a".repeat(30), 10);
  assert.equal(value.length, 10);
  assert.ok(value.endsWith("…"));
});
