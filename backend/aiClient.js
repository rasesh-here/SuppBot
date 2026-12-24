import { loadConfig } from "./config.js";
import {
  chatCompletion as openaiChatCompletion,
  chatCompletionStream as openaiChatCompletionStream,
  extractUsageFromAnswer,
} from "./providers/openaiCompatible.js";
import * as anthropic from "./providers/anthropic.js";
import * as fake from "./providers/fake.js";

const openaiCompatible = {
  chatCompletion: openaiChatCompletion,
  chatCompletionStream: openaiChatCompletionStream,
  extractUsageFromAnswer,
};
const PROVIDER_MODULES = { anthropic, fake };
const CHECK_TIMEOUT_MS = 15_000;

let startupStatus = null;

function providerModule(name) {
  return PROVIDER_MODULES[name] || openaiCompatible;
}

function cloneModel(model) {
  return {
    provider: model?.provider,
    name: model?.name,
    fallback: Array.isArray(model?.fallback) ? model.fallback : [],
  };
}

export function buildChain(site) {
  const config = loadConfig();
  const primary = cloneModel(site?.model || config.model);
  const all = [
    ...(process.env.SUPPBOT_FAKE_AI === "1" ? [{ provider: "fake", name: "fake-model" }] : []),
    primary,
    ...primary.fallback,
    ...(site?.model ? [] : config.model.fallback || []),
  ];

  const chain = [];
  const seen = new Set();
  for (const entry of all) {
    if (!entry || !entry.provider || !entry.name) continue;
    const key = `${entry.provider}/${entry.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const provider = config.providers[entry.provider];
    if (!provider) continue;
    if (!provider.configured) continue;
    chain.push({
      provider: entry.provider,
      name: entry.name,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      module: providerModule(entry.provider),
    });
  }
  return chain;
}

export function missingProviderMessage(site) {
  const model = site?.model || loadConfig().model;
  const keyVar = {
    groq: "GROQ_API_KEY",
    openai: "OPENAI_API_KEY",
    openrouter: "OPENROUTER_API_KEY",
    mistral: "MISTRAL_API_KEY",
    gemini: "GEMINI_API_KEY",
    anthropic: "ANTHROPIC_API_KEY",
  }[model.provider] || "the provider API key";

  return (
    `No LLM provider is configured for site "${site?.id || "default"}" ` +
    `(model ${model.provider}/${model.name}). Set ${keyVar} in the environment. ` +
    `For a keyless local test, start the server with SUPPBOT_FAKE_AI=1.`
  );
}

function usageFrom(text, promptText, usage) {
  return openaiCompatible.extractUsageFromAnswer(text, promptText, usage);
}

export async function callAI(messages, { site, maxTokens, temperature, signal } = {}) {
  const chain = buildChain(site);
  if (chain.length === 0) throw new Error(missingProviderMessage(site));

  const promptText = messages.map((message) => message.content).join("\n");
  const started = Date.now();
  let lastError = null;

  for (const entry of chain) {
    try {
      const result = await entry.module.chatCompletion({
        baseUrl: entry.baseUrl,
        apiKey: entry.apiKey,
        model: entry.name,
        messages,
        temperature: temperature ?? site?.model?.temperature ?? 0.2,
        maxTokens: maxTokens ?? site?.model?.maxOutputTokens ?? 500,
        signal,
      });
      const usage = usageFrom(result.text, promptText, result.usage);
      return {
        text: result.text,
        provider: entry.provider,
        model: result.model || entry.name,
        usage,
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      lastError = error;
      console.warn(`LLM ${entry.provider}/${entry.name} failed: ${error.message}`);
    }
  }

  const error = new Error(`All LLM providers failed. Last error: ${lastError?.message || "unknown"}`);
  error.cause = lastError;
  throw error;
}

/**
 * Stream a reply through the fallback chain. Fallback only happens before the
 * first token, so a visitor never sees two half answers spliced together.
 */
export async function streamAI(messages, { site, maxTokens, temperature, onToken, signal } = {}) {
  const chain = buildChain(site);
  if (chain.length === 0) throw new Error(missingProviderMessage(site));

  const promptText = messages.map((message) => message.content).join("\n");
  const started = Date.now();
  let lastError = null;

  for (const entry of chain) {
    let full = "";
    let usage = null;
    let emitted = false;
    try {
      const iterator = entry.module.chatCompletionStream({
        baseUrl: entry.baseUrl,
        apiKey: entry.apiKey,
        model: entry.name,
        messages,
        temperature: temperature ?? site?.model?.temperature ?? 0.2,
        maxTokens: maxTokens ?? site?.model?.maxOutputTokens ?? 500,
        signal,
      });

      for await (const event of iterator) {
        if (event.type === "token") {
          emitted = true;
          full += event.text;
          onToken?.(event.text);
        } else if (event.type === "usage") {
          usage = event.usage;
        }
      }

      if (!full) throw new Error("Empty stream");
      const finalUsage = usageFrom(full, promptText, usage);
      return {
        text: full,
        provider: entry.provider,
        model: entry.name,
        usage: finalUsage,
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      lastError = error;
      console.warn(`LLM stream ${entry.provider}/${entry.name} failed: ${error.message}`);
      if (emitted) throw error;
    }
  }

  const error = new Error(`All LLM providers failed. Last error: ${lastError?.message || "unknown"}`);
  error.cause = lastError;
  throw error;
}

async function probeModel(entry, timeoutMs) {
  const started = Date.now();
  try {
    const result = await entry.module.chatCompletion({
      baseUrl: entry.baseUrl,
      apiKey: entry.apiKey,
      model: entry.name,
      messages: [{ role: "user", content: "Reply with the single word: ok" }],
      temperature: 0,
      maxTokens: 64,
      timeoutMs,
    });
    return {
      ok: true,
      provider: entry.provider,
      model: result.model || entry.name,
      latencyMs: Date.now() - started,
      text: String(result.text || "").slice(0, 40),
    };
  } catch (error) {
    return {
      ok: false,
      provider: entry.provider,
      model: entry.name,
      latencyMs: Date.now() - started,
      error: error.message,
    };
  }
}

export async function checkModels(site, { timeoutMs = CHECK_TIMEOUT_MS } = {}) {
  const chain = buildChain(site);
  if (chain.length === 0) {
    return [{ ok: false, error: missingProviderMessage(site), provider: null, model: null }];
  }
  const results = [];
  for (const entry of chain) {
    results.push(await probeModel(entry, timeoutMs));
  }
  return results;
}

/**
 * Startup check: a hardcoded model name is a time bomb, and a provider that
 * retired a model should fail loudly on boot, not on a visitor's first question.
 * Every configured model in each site's chain is checked, fallbacks included.
 */
export async function runStartupCheck({ force = false } = {}) {
  if (startupStatus && !force) return startupStatus;
  const config = loadConfig();
  const checks = [];

  for (const site of config.sites) {
    const results = await checkModels(site);
    for (const result of results) {
      checks.push({ site: site.id, ...result });
      if (result.ok) {
        console.log(
          `OK Model check: ${site.id} -> ${result.provider}/${result.model} responded in ${result.latencyMs}ms`
        );
      } else {
        console.error(
          `FAIL Model check failed for "${site.id}" (${result.provider || "none"}/${result.model || "none"}): ${result.error}`
        );
        if (result.provider) {
          console.error(
            `   Fix: update the site model in Dashboard -> Apps & settings, or check your provider API key. ` +
              `Run "node backend/cli.js doctor" for details.`
          );
        }
      }
    }
  }

  startupStatus = { checkedAt: Date.now(), checks, ok: checks.every((check) => check.ok) };
  return startupStatus;
}

export function getStartupStatus() {
  return startupStatus;
}
