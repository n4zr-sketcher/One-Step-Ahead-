// Server-side adapters for Gemini and NVIDIA Nemotron. Keys never leave the
// server. Each adapter: generate({ system, user, maxTokens, signal }) → text.

export class AiError extends Error {
  /** code: timeout | provider | blocked | auth | rate_limited | empty */
  constructor(code, detail = "") {
    super(code + (detail ? ": " + detail : ""));
    this.code = code;
    this.detail = String(detail).slice(0, 80);
  }
}

const httpError = (status, reason) => {
  if (status === 401 || status === 403)
    return new AiError("auth", status + " " + reason);
  if (status === 429) return new AiError("rate_limited", "429 " + reason);
  return new AiError("provider", status + " " + reason);
};

async function postJson(fetchImpl, url, headers, body, signal) {
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e?.name === "AbortError" || e?.name === "TimeoutError")
      throw new AiError("timeout");
    throw new AiError("provider", e?.cause?.code || e?.name || "network");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason =
      data?.error?.status ||
      data?.error?.code ||
      data?.error?.type ||
      data?.detail ||
      "";
    throw httpError(res.status, String(reason).slice(0, 40));
  }
  return data;
}

// Some Nemotron models think aloud in <think> tags; only the answer is kept.
export const stripThinking = (text) =>
  String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^[\s\S]*<\/think>/i, "")
    .trim();

export function geminiAdapter(config, fetchImpl = fetch) {
  return {
    id: "gemini",
    label: "Gemini",
    model: config.GEMINI_MODEL,
    async generate({ system, user, maxTokens, signal }) {
      const url =
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        encodeURIComponent(config.GEMINI_MODEL) +
        ":generateContent";
      const data = await postJson(
        fetchImpl,
        url,
        { "x-goog-api-key": config.GEMINI_API_KEY },
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: maxTokens,
            ...(config.GEMINI_THINKING_LEVEL && {
              thinkingConfig: { thinkingLevel: config.GEMINI_THINKING_LEVEL },
            }),
          },
        },
        signal,
      );
      if (data.promptFeedback?.blockReason)
        throw new AiError("blocked", data.promptFeedback.blockReason);
      const candidate = data.candidates?.[0];
      if (candidate?.finishReason === "SAFETY")
        throw new AiError("blocked", "SAFETY");
      const text = (candidate?.content?.parts || [])
        .map((p) => p.text || "")
        .join("");
      if (!text.trim()) throw new AiError("empty");
      return text;
    },
  };
}

export function nvidiaAdapter(config, fetchImpl = fetch) {
  return {
    id: "nvidia",
    label: "NVIDIA Nemotron",
    model: config.NVIDIA_MODEL,
    async generate({ system, user, maxTokens, signal }) {
      const data = await postJson(
        fetchImpl,
        config.NVIDIA_BASE_URL.replace(/\/$/, "") + "/chat/completions",
        { Authorization: "Bearer " + config.NVIDIA_API_KEY },
        {
          model: config.NVIDIA_MODEL,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          temperature: 0.2,
          max_tokens: maxTokens,
        },
        signal,
      );
      const text = stripThinking(data.choices?.[0]?.message?.content);
      if (!text) throw new AiError("empty");
      return text;
    },
  };
}

/** The providers that have both a key and a model configured. */
export function aiProviders(config, fetchImpl = fetch) {
  const out = {};
  if (config.GEMINI_API_KEY && config.GEMINI_MODEL)
    out.gemini = geminiAdapter(config, fetchImpl);
  if (config.NVIDIA_API_KEY && config.NVIDIA_MODEL)
    out.nvidia = nvidiaAdapter(config, fetchImpl);
  return out;
}
