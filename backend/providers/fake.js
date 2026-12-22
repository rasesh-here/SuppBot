/**
 * Deterministic provider for tests, local demos and CI. Enabled with
 * SUPPBOT_FAKE_AI=1. It never makes a network call.
 */
const LAST_USER_RE = /SOURCE \d+[\s\S]*?<source[^>]*>([\s\S]*?)<\/source>/;

export async function chatCompletion({ messages, model = "fake-model" }) {
  const prompt = messages.map((message) => message.content).join("\n");
  const user = [...messages].reverse().find((message) => message.role === "user")?.content || "";
  const source = prompt.match(LAST_USER_RE)?.[1] || prompt.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1] || "";
  const isOutOfScope = /capital of|weather|stock price|recipe/i.test(user);
  const text = isOutOfScope
    ? "I don't have information on that."
    : `Here is what the docs say.\n\n${String(source).replace(/\s+/g, " ").slice(0, 160)}`;

  return { text, usage: { input: Math.ceil(prompt.length / 4), output: Math.ceil(text.length / 4) }, model };
}

export async function* chatCompletionStream(options) {
  const result = await chatCompletion(options);
  for (const word of result.text.split(/(\s+)/)) {
    if (word) yield { type: "token", text: word };
  }
  yield { type: "usage", usage: result.usage };
}
