import type { ChatMessage } from "./types";

export const SAVANT_BASE_URL = "https://api.subq.ai/v1";
export const SAVANT_MODEL = "subq-savant-latest";

export type ReasoningEffort = "low" | "high" | "max";

/**
 * Stream one Savant request.
 *
 * The browser calls SubQ directly (the API sends CORS `*`), which is a
 * deliberate architectural choice:
 *  - the user's API key never touches a RepoOracle server, and
 *  - a 3–4M-token pack (~12 MB of JSON) never hits serverless request-body
 *    limits (e.g. Vercel's 4.5 MB) that would make this product impossible
 *    behind a conventional proxy.
 *
 * Every chat turn resends the identical pack as the first user message, so
 * follow-ups hit SubQ's prefix cache ($0.01/1M cached input vs $0.10/1M).
 */
export async function streamSavant(opts: {
  apiKey: string;
  systemPrompt: string;
  context: string;
  history: ChatMessage[];
  question: string;
  effort: ReasoningEffort;
  signal: AbortSignal;
  onToken: (chunk: string) => void;
}): Promise<{ finishReason: string | null }> {
  const messages = [
    { role: "system", content: opts.systemPrompt },
    {
      role: "user",
      content:
        "Here is the complete repository pack. Read all of it before answering anything.\n\n" +
        opts.context,
    },
    ...opts.history.flatMap((m) => [{ role: m.role, content: m.content }]),
    { role: "user", content: opts.question },
  ];

  let res: Response;
  try {
    res = await fetch(`${SAVANT_BASE_URL}/chat/completions`, {
      method: "POST",
      signal: opts.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: SAVANT_MODEL,
        messages,
        stream: true,
        reasoning_effort: opts.effort,
        // No max_tokens cap: Savant always reasons and reasoning counts
        // against the cap, so a small cap can return empty content.
      }),
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new Error(
      "Could not reach the SubQ API. Check your connection and try again.",
    );
  }

  if (!res.ok || !res.body) {
    let detail = "";
    try {
      const body = (await res.json()) as {
        error?: { message?: string } | string;
      };
      detail =
        typeof body.error === "string"
          ? body.error
          : (body.error?.message ?? "");
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 401 || res.status === 403)
      throw new Error(
        "SubQ rejected that API key. Check the key in Settings and try again.",
      );
    if (res.status === 429)
      throw new Error(
        "SubQ rate limit reached. A full-context request uses most of the per-minute token budget — wait a moment and retry.",
      );
    if (res.status === 400 && /context|token|length/i.test(detail))
      throw new Error(
        `This pack is too large for one request (${detail}). Lower the token budget and re-pack.`,
      );
    throw new Error(
      `SubQ API error ${res.status}${detail ? `: ${detail}` : ""}`,
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finishReason: string | null = null;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data) as {
          choices?: Array<{
            delta?: { content?: string };
            finish_reason?: string | null;
          }>;
        };
        const choice = parsed.choices?.[0];
        if (choice?.delta?.content) opts.onToken(choice.delta.content);
        if (choice?.finish_reason) finishReason = choice.finish_reason;
      } catch {
        /* keep-alive or partial frame */
      }
    }
  }
  return { finishReason };
}
