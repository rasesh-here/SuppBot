#!/usr/bin/env node
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { BACKEND_DIR, ROOT_DIR, loadConfig, listSites, getSite } from "./config.js";
import { getDb } from "./db.js";
import { ingestAll, ingestSite } from "./rag.js";
import * as analytics from "./analytics.js";
import { checkModels } from "./aiClient.js";

const HELP = `SuppBot CLI

Usage:
  suppbot init [--site <id>]        Initialize SQLite, .env and a docs folder
  suppbot dev                       Start the server with --watch
  suppbot start                     Start the server (production)
  suppbot ingest [site]             Build or refresh the search index
  suppbot report [overview|gaps|questions|docs|handoffs] [--site <id>] [--days 30] [--json]
  suppbot gaps [--site <id>] [--rebuild]
  suppbot eval [--live] [--judge]   Run the evaluation suite
  suppbot doctor [--offline]        Check config, database, index and model
  suppbot sites                     List configured sites
  suppbot --help

Environment:
  Config:  SQLite (suppbot.db; sites and settings managed in the Dashboard)
  Secrets: root .env
`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg.startsWith("--")) {
      const [key, inline] = arg.slice(2).split("=");
      if (inline !== undefined) args[key] = inline;
      else if (argv[index + 1] && !argv[index + 1].startsWith("--")) {
        args[key] = argv[++index];
      } else {
        args[key] = true;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
}

function table(rows) {
  if (!rows.length) {
    console.log("(no rows)");
    return;
  }
  const columns = Object.keys(rows[0]);
  const widths = columns.map((column) =>
    Math.max(column.length, ...rows.map((row) => String(row[column] ?? "").length))
  );
  const line = columns.map((column, index) => column.padEnd(widths[index] + 2)).join("");
  console.log(line);
  console.log(widths.map((width) => "─".repeat(width + 2)).join(""));
  for (const row of rows) {
    console.log(columns.map((column, index) => String(row[column] ?? "").padEnd(widths[index] + 2)).join(""));
  }
}

function pickSite(args, fallbackId = null, positionalIndex = 1) {
  const id = args.site || args.product || args._[positionalIndex] || fallbackId;
  const site = id ? getSite(id) : listSites()[0];
  if (!site) {
    console.error(`[fail] No site found${id ? ` for "${id}"` : ""}. Run "suppbot sites" to see configured sites.`);
    process.exit(1);
  }
  return site;
}

async function commandInit(args) {
  const siteId = String(args.site || "demo");
  const envPath = path.join(ROOT_DIR, ".env");
  const docsDir = path.join(BACKEND_DIR, "docs");
  const docPath = path.join(docsDir, `${siteId}.md`);

  fs.mkdirSync(docsDir, { recursive: true });
  getDb();
  loadConfig({ reload: true });
  console.log("= SQLite database initialized (sites and settings stored in suppbot.db)");

  if (!fs.existsSync(envPath)) {
    const example = fs.readFileSync(path.join(ROOT_DIR, ".env.example"), "utf8");
    fs.writeFileSync(envPath, example);
    console.log(`+ created ${path.relative(ROOT_DIR, envPath)} (add an API key)`);
  } else {
    console.log(`= ${path.relative(ROOT_DIR, envPath)} already exists`);
  }

  if (!fs.existsSync(docPath)) {
    fs.writeFileSync(
      docPath,
      `# ${siteId} Help\n\n## Getting Started\n\nReplace this page with your real documentation.\n`
    );
    console.log(`+ created ${path.relative(ROOT_DIR, docPath)}`);
  }

  console.log(`
Next:
  1. Add GROQ_API_KEY (free tier) or OPENAI_API_KEY to .env
  2. Start SuppBot: pnpm dev
  3. Open Dashboard -> Apps & settings to manage sites, origins and widget tokens
`);
}

function commandDev() {
  const child = spawn(process.execPath, ["--watch", path.join(BACKEND_DIR, "server.js")], {
    stdio: "inherit",
    cwd: BACKEND_DIR,
  });
  child.on("exit", (code) => process.exit(code ?? 0));
}

async function commandStart() {
  const module = await import("./server.js");
  await module.startServer();
}

async function commandIngest(args) {
  getDb();
  const only = args.site || args._[1];
  if (only) {
    const site = pickSite(args);
    const results = await ingestSite(site);
    const indexed = results.reduce((sum, row) => sum + (row.chunks || 0), 0);
    console.log(`\n${site.id}: ${indexed} chunks across ${results.length} source(s)`);
  } else {
    const results = await ingestAll();
    for (const row of results) {
      const indexed = row.sources.reduce((sum, source) => sum + (source.chunks || 0), 0);
      console.log(`${row.site}: ${indexed} chunks`);
    }
  }
}

function commandSites() {
  const config = loadConfig();
  table(
    listSites().map((site) => ({
      id: site.id,
      name: site.name,
      keys: site.keys.length,
      sources: site.sources.length,
      origins: site.origins.length,
      model: `${site.model.provider}/${site.model.name}`,
    }))
  );
  console.log(`\nConfig: ${config.configPath === "sqlite" ? "SQLite (suppbot.db)" : config.configPath}`);
}

function commandReport(args) {
  getDb();
  const site = pickSite(args, null, 2);
  const days = Number(args.days || 30);
  const range = analytics.rangeFromDays(days);
  const kind = args._[1] || "overview";

  if (kind === "gaps" || args.rebuild) analytics.rebuildGaps(site.id, { days });
  analytics.verifyGaps(site.id);

  if (args.json) {
    const payload = {
      site: site.id,
      days,
      overview: analytics.getOverview(site.id, range),
      gaps:
        kind === "gaps" || args.rebuild
          ? analytics.listGaps(site.id, { limit: 200 })
          : undefined,
    };
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  if (kind === "gaps") {
    const gaps = analytics.listGaps(site.id, { limit: 100 });
    console.log(`\nKnowledge gaps - ${site.name} (last ${days} days)\n`);
    table(
      gaps.map((gap) => ({
        status: gap.status,
        count: gap.count,
        topic: gap.topic,
        first: new Date(gap.first_seen).toISOString().slice(0, 10),
        last: new Date(gap.last_seen).toISOString().slice(0, 10),
      }))
    );
    return;
  }

  if (kind === "questions") {
    const rows = analytics.getTopQuestions(site.id, { ...range, limit: 30 });
    console.log(`\nTop questions - ${site.name}\n`);
    table(rows.map((row) => ({ count: row.count, answered: row.answered, question: row.question })));
    return;
  }

  if (kind === "docs") {
    const rows = analytics.getDocPerformance(site.id, { ...range, limit: 30 });
    console.log(`\nDocs performance - ${site.name}\n`);
    table(
      rows.map((row) => ({
        citations: row.citations,
        thumbs_down: row.thumbs_down,
        heading: row.heading_path,
        source: row.source,
      }))
    );
    return;
  }

  if (kind === "handoffs") {
    const rows = analytics.getHandoffs(site.id, { ...range, limit: 50 });
    console.log(`\nHandoffs - ${site.name}\n`);
    table(
      rows.map((row) => ({
        at: new Date(row.at).toISOString().slice(0, 16).replace("T", " "),
        channel: row.channel,
        reason: row.reason,
        status: row.status,
      }))
    );
    return;
  }

  const overview = analytics.getOverview(site.id, range);
  const gaps = analytics.listGaps(site.id, { limit: 200 });
  console.log(`\n${site.name} - last ${days} days\n`);
  table([
    { metric: "Questions", value: overview.questions },
    { metric: "Conversations", value: overview.conversations },
    { metric: "Answer rate", value: `${(overview.answerRate * 100).toFixed(1)}%` },
    { metric: "Missed rate", value: `${(overview.missedRate * 100).toFixed(1)}%` },
    { metric: "Helpful rate", value: overview.rated ? `${(overview.helpfulRate * 100).toFixed(1)}% (n=${overview.rated})` : "n/a" },
    { metric: "Handoff rate", value: `${(overview.handoffRate * 100).toFixed(1)}%` },
    { metric: "Likely resolved", value: `${overview.likelyResolved} (${(overview.likelyResolvedRate * 100).toFixed(1)}%)` },
    { metric: "Silent exits", value: overview.silentExits },
    { metric: "p95 latency", value: `${overview.p95LatencyMs} ms` },
    { metric: "Open gaps", value: gaps.filter((gap) => gap.status === "open").length },
  ]);
  console.log('\nRun "suppbot report gaps" for the knowledge-gap report.');
}

async function commandEval(args) {
  const module = await import("./eval/run.js");
  await module.runEval({
    live: Boolean(args.live),
    judge: Boolean(args.judge),
    check: Boolean(args.check),
    updateBaseline: Boolean(args["update-baseline"]),
    site: args.site,
    ingest: Boolean(args.ingest),
    golden: args.golden,
  });
}

async function commandDoctor(args) {
  getDb();
  const config = loadConfig();
  console.log(`\nSuppBot v2 doctor\n`);
  console.log(`Node:      ${process.version}`);
  console.log(`Config:    ${config.configPath === "sqlite" ? "SQLite (suppbot.db)" : config.configPath}`);
  console.log(`Database:  ${config.analytics.dbPath}`);
  console.log(`Env:       ${config.server.nodeEnv}`);
  console.log("");

  const sites = listSites();
  table(
    sites.map((site) => {
      const chunks = getDb().prepare("SELECT COUNT(*) AS count FROM chunks WHERE site_id = ?").get(site.id)?.count || 0;
      const configured = Object.entries(config.providers)
        .filter(([, provider]) => provider.configured)
        .map(([name]) => name);
      return {
        site: site.id,
        keys: site.keys.length,
        origins: site.origins.length,
        chunks,
        provider: site.model.provider,
        provider_ready: configured.includes(site.model.provider) ? "yes" : "no",
        fallbacks: (site.model.fallback || []).map((entry) => entry.provider).join(",") || "-",
      };
    })
  );

  if (!args.offline && process.env.SUPPBOT_FAKE_AI !== "1") {
    console.log("\nModel check:");
    for (const site of sites) {
      const results = await checkModels(site);
      for (const result of results) {
        console.log(
          result.ok
            ? `  [ok] ${site.id}: ${result.provider}/${result.model} (${result.latencyMs}ms)`
            : `  [fail] ${site.id} (${result.provider || "none"}/${result.model || "none"}): ${result.error}`
        );
      }
    }
  } else {
    console.log("\nModel check skipped (--offline or SUPPBOT_FAKE_AI=1).");
  }

  if (sites.some((site) => site.keys.length === 0)) {
    console.log("\n[warn] Some sites have no widget key. Add keys in Dashboard -> Apps & settings.");
  }
  if (sites.some((site) => site.origins.length <= 2)) {
    console.log("[warn] Only localhost origins are allowed. Add your real site origins in Production.");
  }
}

const argv = process.argv.slice(2);
const args = parseArgs(argv);
const command = args._[0] || (args.help ? "help" : "help");

try {
  switch (command) {
    case "init":
      await commandInit(args);
      break;
    case "dev":
      commandDev();
      break;
    case "start":
      await commandStart();
      break;
    case "ingest":
      await commandIngest(args);
      break;
    case "report":
      if (args._[1] === "gaps") {
        args.rebuild = args.rebuild ?? true;
      }
      commandReport(args);
      break;
    case "gaps":
      args._[1] = "gaps";
      commandReport(args);
      break;
    case "eval":
      await commandEval(args);
      break;
    case "doctor":
      await commandDoctor(args);
      break;
    case "sites":
      commandSites();
      break;
    case "help":
    case "--help":
      console.log(HELP);
      break;
    default:
      console.error(`Unknown command "${command}".\n`);
      console.log(HELP);
      process.exitCode = 1;
  }
} catch (error) {
  console.error(`\n[error] ${error.message}`);
  if (process.env.DEBUG) console.error(error.stack);
  process.exitCode = 1;
}
