// Auto-generated tool registry types - DO NOT EDIT MANUALLY
// This file is regenerated whenever tools are added, removed, or updated during development
// Generated at: 2026-07-06T13:16:54.672Z

declare module "mcp-use/react" {
  interface ToolRegistry {
    "cheapest-for": {
      input: { "needs"?: Array<"vision" | "tools" | "audio" | "reasoning"> | undefined; "minContext"?: number | undefined; "includeFree"?: boolean | undefined; "limit"?: number | undefined };
      output: Record<string, unknown>;
    };
    "compare-models": {
      input: { "models": Array<string> };
      output: Record<string, unknown>;
    };
    "cost-estimator": {
      input: { "model": string; "inputTokens": number; "outputTokens": number };
      output: Record<string, unknown>;
    };
    "model-card": {
      input: { "model": string };
      output: Record<string, unknown>;
    };
    "usage-rankings": {
      input: { "arena"?: string | undefined; "limit"?: number | undefined };
      output: Record<string, unknown>;
    };
  }
}

export {};
