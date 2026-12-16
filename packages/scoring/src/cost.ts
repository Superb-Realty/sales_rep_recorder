export interface Usage { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }
/** USD per million tokens. */
export interface Prices { input: number; output: number; cacheRead: number; cacheWrite: number }

// From Anthropic's published pricing for claude-opus-5-5 (verify before relying on it for billing).
export const PRICES: Record<string, Prices> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

export function costUsd(model: string, u: Usage, prices: Record<string, Prices> = PRICES): number | null {
  const p = prices[model];
  if (!p) return null;
  return Number(((u.inputTokens * p.input + u.outputTokens * p.output + u.cacheReadTokens * p.cacheRead + u.cacheWriteTokens * p.cacheWrite) / 1_000_000).toFixed(6));
}
