import type { ModelConfig } from "../config";

async function post(url: string, headers: Record<string, string>, body: unknown, attempts = 3): Promise<any> {
  let last = "";
  for (let i = 0; i < attempts; i++) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(180_000),
    });
    if (res.ok) return res.json();
    last = `${res.status} ${(await res.text()).slice(0, 300)}`;
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
  }
  throw new Error(`model API error: ${last}`);
}

/** One completion from an Anthropic Messages API or any OpenAI-compatible chat completions endpoint. */
export async function complete(cfg: ModelConfig, system: string, user: string): Promise<string> {
  if (!cfg.apiKey) throw new Error("no API key for this model");
  if (cfg.provider === "anthropic") {
    const res = await post(
      `${cfg.baseUrl}/messages`,
      { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01" },
      { model: cfg.model, max_tokens: 6000, system, messages: [{ role: "user", content: user }] },
    );
    return (res.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  }
  if (cfg.provider === "openai") {
    const official = cfg.baseUrl.includes("api.openai.com");
    const body = (jsonMode: boolean) => ({
      model: cfg.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
      // reasoning models spend part of this budget thinking, so leave room for the answer
      ...(official ? { max_completion_tokens: 16000 } : { max_tokens: 6000 }),
    });
    const url = `${cfg.baseUrl}/chat/completions`;
    const headers = { authorization: `Bearer ${cfg.apiKey}` };
    let res;
    try {
      res = await post(url, headers, body(true));
    } catch (e) {
      // Some gateways route to backends without JSON mode. The prompt still demands strict JSON and the reply is
      // validated against the schema either way, so retry once without the flag rather than abstain.
      if (!/response_format/i.test(String((e as Error).message))) throw e;
      res = await post(url, headers, body(false));
    }
    return res.choices?.[0]?.message?.content ?? "";
  }
  throw new Error(`provider "${cfg.provider}" cannot complete`);
}
