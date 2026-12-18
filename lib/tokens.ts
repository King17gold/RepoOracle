/**
 * Token estimation + cost math.
 *
 * Savant's tokenizer is not public, so RepoOracle estimates with a
 * character heuristic calibrated for source code (denser than prose).
 * Estimates are labelled as estimates everywhere in the UI; the API's own
 * usage report is the source of truth for billing.
 *
 * List prices (SubQ, checked Dec 2026 — verify before relying on them):
 *   input $0.10 / 1M · cached input $0.01 / 1M · output $0.50 / 1M
 * Reasoning tokens bill as output. No long-context surcharge.
 */
export const SAVANT_CONTEXT_TOKENS = 4_194_304;
export const PRICE_INPUT_PER_M = 0.1;
export const PRICE_CACHED_INPUT_PER_M = 0.01;
export const PRICE_OUTPUT_PER_M = 0.5;

/** Output shares the 4M window, so packs always leave this much room. */
export const OUTPUT_RESERVE_TOKENS = 64_000;
export const MAX_PACK_TOKENS = SAVANT_CONTEXT_TOKENS - OUTPUT_RESERVE_TOKENS;

const CHARS_PER_TOKEN = 3.5;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export interface CostEstimate {
  inputTokens: number;
  /** First request: full pack at the uncached input rate. */
  firstRequestUsd: number;
  /** Follow-up chat turns reuse the same pack prefix, so they price at
   *  the cached-input rate when SubQ's prefix cache hits. */
  followUpUsd: number;
  /** Assumed answer size used for the output side of the estimate. */
  assumedOutputTokens: number;
  outputUsd: number;
}

export function estimateCost(
  inputTokens: number,
  assumedOutputTokens = 8_000,
): CostEstimate {
  const outputUsd = (assumedOutputTokens / 1_000_000) * PRICE_OUTPUT_PER_M;
  return {
    inputTokens,
    firstRequestUsd: (inputTokens / 1_000_000) * PRICE_INPUT_PER_M + outputUsd,
    followUpUsd:
      (inputTokens / 1_000_000) * PRICE_CACHED_INPUT_PER_M + outputUsd,
    assumedOutputTokens,
    outputUsd,
  };
}

export function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${n}`;
}

export function formatUsd(n: number): string {
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function formatBytes(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} MB`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} KB`;
  return `${n} B`;
}
