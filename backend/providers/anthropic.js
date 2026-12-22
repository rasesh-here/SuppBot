const DEFAULT_TIMEOUT_MS = 60_000;
const ANTHROPIC_VERSION = "2023-06-01";

function splitMessages(messages) {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => message.content)
    .join("\n\n");
  const rest = messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .map((message) => ({ role: message.role, content: message.content }));
  return { system, rest };
}

function endpoint(baseUrl) {
  return `${baseUrl.replace(/\/$/, "")}/v1/messages`;
}

async function readError(res) {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text)?.error?.message || text.slice(0, 300);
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
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set");
  const { system, rest } = splitMessages(messages);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;

  const res = await fetch(endpoint(baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model,
      system,
      messages: rest,
      temperature,
      max_tokens: maxTokens,
    }),
    signal,
  });

  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await readError(res)}`);
  const data = await res.json();
  const text = (data?.content || [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
  if (!text) throw new Error("Anthropic returned an empty response");

  return {
    text,
    usage: {
      input: Number(data?.usage?.input_tokens || 0),
      output: Number(data?.usage?.output_tokens || 0),
    },
    model: data?.model || model,
  };
}

export async function* chatCompletionStream(options) {
  // v2.0 keeps Anthropic non-streaming: the visitor still sees one answer, and
  // the OpenAI-compatible providers cover the streaming path. This avoids a
  // second SSE parser until the bridge work needs it.
  const result = await chatCompletion(options);
  yield { type: "token", text: result.text };
  yield { type: "usage", usage: result.usage };
}
