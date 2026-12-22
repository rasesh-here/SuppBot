import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(ROOT_DIR, ".env");

let loadedPath = null;

function parseEnvContent(raw) {
  const entries = {};
  for (const rawLine of String(raw || "").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const withoutExport = trimmed.startsWith("export ") ? trimmed.slice(7).trim() : trimmed;
    const eq = withoutExport.indexOf("=");
    if (eq <= 0) continue;
    const key = withoutExport.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = withoutExport.slice(eq + 1).trim();
    const quote = value.charAt(0);
    if ((quote === '"' || quote === "'") && value.length >= 2 && value.endsWith(quote)) {
      value = value.slice(1, -1);
      if (quote === '"') {
        value = value.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t");
      }
    } else {
      const commentIdx = value.indexOf(" #");
      if (commentIdx !== -1) value = value.slice(0, commentIdx).trim();
    }
    entries[key] = value;
  }
  return entries;
}

/**
 * Load root .env once without overwriting variables already set in process.env.
 * Falls back to backend/.env only if root .env does not exist yet.
 */
export function loadRootEnv({ force = false } = {}) {
  if (loadedPath && !force) return loadedPath;
  const legacyBackendEnv = path.join(ROOT_DIR, "backend", ".env");
  const target = fs.existsSync(ENV_PATH) ? ENV_PATH : fs.existsSync(legacyBackendEnv) ? legacyBackendEnv : null;
  if (!target) return null;

  const parsed = parseEnvContent(fs.readFileSync(target, "utf8"));
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
  loadedPath = target;
  return target;
}
