import { estimateCost } from "../config.js";

const DEFAULT_TIMEOUT_MS = 60_000;

function endpoint(baseUrl, suffix) {
  return `${baseUrl.replace(/\/$/, "")}${suffix}`;
}

async function readError(res) {
  const text = await res.text().catch(() => "");
  try {
    const parsed = JSON.parse(text);
    return parsed?.error?.message || parsed?.message || text.slice(0, 300);
  } catch {
    return text.slice(0, 300) || res.statusText;
  }
}

export async function chatCompletion({
  baseUrl,
  apiKey,
  model,
  messages,
  temperature = 0.2,
  maxTokens = 500,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal: externalSignal = null,
}) {
  if (!baseUrl) throw new Error("Provider base URL is not configured");
  if (!model) throw new Error("Model name is not configured");

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;

  const res = await fetch(endpoint(baseUrl, "/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false,
    }),
    signal,
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await readError(res)}`);

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new Error("Provider returned an empty response");

  return {
    text,
    usage: {
      input: Number(data?.usage?.prompt_tokens || 0),
      output: Number(data?.usage?.completion_tokens || 0),
    },
    model: data?.model || model,
  };
}

/**
 * Stream chat tokens. Yields only the text deltas; the caller keeps the final
 * answer. If the provider fails before the first token, the error is thrown and
 * a fallback provider can be tried without showing the visitor a half answer.
 */
export async function* chatCompletionStream({
  baseUrl,
  apiKey,
  model,
  messages,
  temperature = 0.2,
  maxTokens = 500,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  signal: externalSignal = null,
}) {
  if (!baseUrl) throw new Error("Provider base URL is not configured");
  if (!model) throw new Error("Model name is not configured");

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;

  const res = await fetch(endpoint(baseUrl, "/chat/completions"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: true,
    }),
    signal,
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await readError(res)}`);
  if (!res.body) throw new Error("Provider returned no stream body");

  const decoder = new TextDecoder();
  let buffer = "";
  let usage = { input: 0, output: 0 };
  let emitted = false;

  for await (const raw of res.body) {
    buffer += decoder.decode(raw, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";

    for (const event of events) {
      for (const line of event.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        let parsed;
        try {
          parsed = JSON.parse(payload);
        } catch {
          continue;
        }
        if (parsed?.usage) {
          usage = {
            input: Number(parsed.usage.prompt_tokens || usage.input || 0),
            output: Number(parsed.usage.completion_tokens || usage.output || 0),
          };
        }
        const delta = parsed?.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          emitted = true;
          yield { type: "token", text: delta };
        }
        const finish = parsed?.choices?.[0]?.finish_reason;
        if (finish) yield { type: "finish", reason: finish };
      }
    }
  }

  if (!emitted) throw new Error("Provider stream ended without any content");
  yield { type: "usage", usage };
}

export function extractUsageFromAnswer(text, promptText, usage) {
  const estimatedIn = Math.max(1, Math.ceil(String(promptText).length / 4));
  const estimatedOut = Math.max(1, Math.ceil(String(text).length / 4));
  return {
    input: usage?.input || estimatedIn,
    output: usage?.output || estimatedOut,
  };
}

export function usageCost(model, usage) {
  return estimateCost(model, usage?.input || 0, usage?.output || 0);
}
