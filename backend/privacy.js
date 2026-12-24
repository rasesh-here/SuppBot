import crypto from "crypto";
import { loadConfig } from "./config.js";

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const API_KEY_RES = [
  /\b(?:sk|rk|gsk|pk)-[A-Za-z0-9_-]{12,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9+/=._-]{12,}\b/gi,
  /\b[0-9a-f]{32,}\b/gi,
];
const CARD_RE = /\b(?:\d[ -]*?){13,19}\b/g;
const PHONE_RE = /\+?\d[\d ().-]{8,}\d/g;

function countDigits(text) {
  return (text.match(/\d/g) || []).length;
}

/**
 * Remove personal data and secrets before anything is written to the database.
 * Analytics stores people's words, so this runs before persistence, not before logging.
 */
export function redact(text, { enabled = true } = {}) {
  if (typeof text !== "string") return "";
  const input = text.length > 5000 ? text.slice(0, 5000) : text;
  if (!enabled) return input;

  let output = input.replace(EMAIL_RE, "[email]");

  output = output.replace(CARD_RE, (match) => {
    const digits = countDigits(match);
    return digits >= 13 && digits <= 19 ? "[card]" : match;
  });

  output = output.replace(PHONE_RE, (match) => {
    const digits = countDigits(match);
    return digits >= 9 && digits <= 15 ? "[phone]" : match;
  });

  for (const pattern of API_KEY_RES) output = output.replace(pattern, "[secret]");

  return output;
}

export function normalizeText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set(
  (
    "the and for that this with from are was were not can could would should you your " +
    "have has had will how what does did when where but all get got its our was been has " +
    "about into than then them they there their here when why who whom which while also " +
    "i me my we us our is it to of in on at as be do if or by an a"
  ).split(" ")
);

export function keywords(text) {
  return normalizeText(text)
    .split(" ")
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

export function tokenSet(text) {
  return new Set(keywords(text));
}

export function jaccard(a, b) {
  const left = a instanceof Set ? a : tokenSet(a);
  const right = b instanceof Set ? b : tokenSet(b);
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const token of left) if (right.has(token)) intersection++;
  return intersection / (left.size + right.size - intersection);
}

/**
 * Salted, rotating IP hash. The month suffix means hashes stop correlating
 * across months without keeping the raw IP anywhere.
 */
export function hashIp(ip, siteId = "") {
  const config = loadConfig();
  const salt = config.analytics.ipSalt;
  if (!salt) throw new Error("IP hash salt is not configured");
  const period = new Date().toISOString().slice(0, 7);
  return crypto
    .createHash("sha256")
    .update(`${salt}:${period}:${siteId}:${ip || "unknown"}`)
    .digest("hex")
    .slice(0, 24);
}

export function hashContent(text) {
  return crypto.createHash("sha256").update(String(text)).digest("hex").slice(0, 32);
}

export function shortSummary(text, max = 255) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1))}…`;
}
