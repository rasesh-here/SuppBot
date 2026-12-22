import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { loadRootEnv, ROOT_DIR } from "../env.js";

loadRootEnv();

const BACKEND_DIR = path.join(ROOT_DIR, "backend");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");
const startedAt = Date.now();
const ready = { backend: false, frontend: false };
let announcedReady = false;

function elapsed() {
  return `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
}

function stripAnsi(line) {
  return line.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "");
}

function markReady(key, label, url) {
  if (ready[key]) return;
  ready[key] = true;
  console.log(`  [ok] ${label.padEnd(16)} ${url} (${elapsed()})`);
  if (ready.backend && ready.frontend && !announcedReady) {
    announcedReady = true;
    console.log(`\nReady in ${elapsed()} - Ctrl+C to stop\n`);
  }
}

function wireLines(stream, onLine) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) onLine(line);
  });
  stream.on("end", () => {
    if (buffer) onLine(buffer);
    buffer = "";
  });
}

function spawnBackend() {
  return spawn(process.execPath, ["--watch", "server.js"], {
    cwd: BACKEND_DIR,
    stdio: ["inherit", "pipe", "pipe"],
    env: { ...process.env, SUPPBOT_DEV_PROXY: "1", FORCE_COLOR: "1" },
  });
}

function spawnFrontend() {
  const astroArgs = ["dev"];
  if (process.env.ASTRO_PORT) astroArgs.push("--port", process.env.ASTRO_PORT);
  const astroBin = path.join(FRONTEND_DIR, "node_modules", "astro", "bin", "astro.mjs");
  const env = { ...process.env, FORCE_COLOR: "1" };

  if (fs.existsSync(astroBin)) {
    return spawn(process.execPath, [astroBin, ...astroArgs], {
      cwd: FRONTEND_DIR,
      stdio: ["inherit", "pipe", "pipe"],
      env,
    });
  }
  const cmd = process.platform === "win32" ? "cmd.exe" : "pnpm";
  const args = process.platform === "win32"
    ? ["/c", "pnpm", "--dir", "frontend", ...astroArgs]
    : ["--dir", "frontend", ...astroArgs];
  return spawn(cmd, args, { cwd: ROOT_DIR, stdio: ["inherit", "pipe", "pipe"], env });
}

function handleBackend(raw, isErr) {
  const clean = stripAnsi(raw).trim();
  if (!clean) return;
  const match = clean.match(/running on (https?:\/\/[^\s]+)/i);
  if (match) return markReady("backend", "Backend API", match[1]);
  if (/Model check:/i.test(clean)) return console.log(`  ${clean}`);
  if (/^Sites:|^Config:|^SuppBot (API )?v|^Building search index/i.test(clean) && !announcedReady) return;
  if (isErr || announcedReady || /error|failed|warn/i.test(clean)) {
    console.log(`  [api] ${raw}`);
  }
}

function handleFrontend(raw, isErr) {
  const clean = stripAnsi(raw).trim();
  if (!clean) return;
  const match = clean.match(/Local\s+(https?:\/\/[^\s]+)/i);
  if (match) return markReady("frontend", "App & Dashboard", match[1].replace(/\/$/, ""));
  if (/^┃|watching for file changes|\[types\]|\[vite\]|astro\s+v[\d.]+\s+ready/i.test(clean)) return;
  if (isErr || announcedReady || /error|failed|warn/i.test(clean)) {
    console.log(`  [web] ${raw}`);
  }
}

console.log("\nSuppBot v2.0.0 dev\n");

const backend = spawnBackend();
const frontend = spawnFrontend();
const children = [backend, frontend];

wireLines(backend.stdout, (line) => handleBackend(line, false));
wireLines(backend.stderr, (line) => handleBackend(line, true));
wireLines(frontend.stdout, (line) => handleFrontend(line, false));
wireLines(frontend.stderr, (line) => handleFrontend(line, true));

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill("SIGTERM");
  }
  process.exit(code);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
for (const child of children) {
  child.on("exit", (code) => {
    if (code && code !== 0) shutdown(code);
  });
}
