import { MCPServer, widget, text, error } from "mcp-use/server";
import { z } from "zod";
import {
  getModels,
  normalize,
  findModel,
  OpenRouterError,
  type NormalizedModel,
} from "./src/openrouter";

const server = new MCPServer({
  name: "openrouter-mcp",
  title: "OpenRouter MCP",
  version: "1.0.0",
  description:
    "Reason about OpenRouter's 300+ models — price, context, capabilities, cost and arena rankings — from one public catalog. Model cards, comparisons, cheapest-for-need, an interactive cost estimator and a leaderboard.",
  baseUrl: process.env.MCP_URL || "http://localhost:3000",
});

const READ_ONLY = { readOnlyHint: true, openWorldHint: true } as const;

/** Turn any thrown error into a graceful error() response. */
function fail(err: unknown) {
  if (err instanceof OpenRouterError) return error(err.message);
  return error(`Unexpected error: ${err instanceof Error ? err.message : String(err)}`);
}

const money = (n: number) => (n === 0 ? "$0" : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const caps = (m: NormalizedModel) =>
  [m.vision && "vision", m.audio && "audio", m.tools && "tools", m.reasoning && "reasoning"]
    .filter(Boolean)
    .join(", ") || "text";

// ────────────────────────────────────────────────────────────────────────────
// 1) model-card — price, context, capabilities & arena ELO for one model
// ────────────────────────────────────────────────────────────────────────────
server.tool(
  {
    name: "model-card",
    description:
      "Price, context window, capabilities (vision/tools/reasoning) and arena ELO for a single OpenRouter model.",
    schema: z.object({
      model: z.string().describe('model id or slug, e.g. "claude-opus-4.8" or "anthropic/claude-opus-4.8"'),
    }),
    widget: { name: "card", invoking: "Loading model…", invoked: "Card ready" },
    annotations: READ_ONLY,
  },
  async ({ model }) => {
    try {
      const m = findModel(await getModels(), model);
      if (!m) {
        return widget({
          props: { notFound: model },
          output: text(`No model on OpenRouter matches "${model}". Try a fuller id like "anthropic/claude-opus-4.8".`),
        });
      }
      return widget({
        props: { notFound: null, model: m },
        output: text(
          `${m.id} — ${money(m.inputPerM)}/1M in, ${money(m.outputPerM)}/1M out · ` +
            `${m.context.toLocaleString()} ctx · ${caps(m)}${m.elo ? ` · ELO ${m.elo}` : ""}.`,
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 2) compare-models — 2–4 models side by side, winner marked per metric
// ────────────────────────────────────────────────────────────────────────────
type Metric = { key: keyof NormalizedModel; label: string; higherWins: boolean; kind: "money" | "num" };
const METRICS: Metric[] = [
  { key: "inputPerM", label: "Input $/1M", higherWins: false, kind: "money" },
  { key: "outputPerM", label: "Output $/1M", higherWins: false, kind: "money" },
  { key: "context", label: "Context", higherWins: true, kind: "num" },
  { key: "maxOutput", label: "Max output", higherWins: true, kind: "num" },
  { key: "elo", label: "Arena ELO", higherWins: true, kind: "num" },
  { key: "intelligence", label: "Intelligence", higherWins: true, kind: "num" },
];

server.tool(
  {
    name: "compare-models",
    description:
      "Compare 2–4 OpenRouter models side by side — input/output price, context, max output, arena ELO and intelligence — with the best value marked per metric.",
    schema: z.object({
      models: z
        .array(z.string())
        .min(2)
        .max(4)
        .describe('model ids/slugs, e.g. ["gpt-5", "claude-sonnet-4.6", "deepseek-v4"]'),
    }),
    widget: { name: "compare", invoking: "Comparing models…", invoked: "Comparison ready" },
    annotations: READ_ONLY,
  },
  async ({ models }) => {
    try {
      const raw = await getModels();
      const resolved = models.map((q) => ({ q, m: findModel(raw, q) }));
      const missing = resolved.filter((r) => !r.m).map((r) => r.q);
      if (missing.length) {
        return error(`Couldn't find: ${missing.join(", ")}. Try fuller ids like "anthropic/claude-sonnet-4.6".`);
      }
      const found = resolved.map((r) => r.m as NormalizedModel);

      // Per metric, find the winning column index (only among models that have a value).
      const rows = METRICS.map(({ key, label, higherWins, kind }) => {
        const values = found.map((m) => m[key] as number | null);
        let winner = -1;
        let best: number | null = null;
        values.forEach((v, i) => {
          if (v == null || (key !== "inputPerM" && key !== "outputPerM" && v === 0)) return;
          if (best === null || (higherWins ? v > best : v < best)) {
            best = v;
            winner = i;
          }
        });
        return { label, kind, values, winner };
      });

      // Overall = most per-metric wins.
      const wins = found.map((_, i) => rows.filter((r) => r.winner === i).length);
      const top = Math.max(...wins);
      const overall = wins.filter((w) => w === top).length === 1 ? wins.indexOf(top) : -1;

      return widget({
        props: {
          models: found.map((m) => ({
            id: m.id,
            name: m.name,
            free: m.free,
            vision: m.vision,
            tools: m.tools,
            reasoning: m.reasoning,
          })),
          rows,
          overall,
        },
        output: text(
          `Compared ${found.map((m) => m.id).join(" vs ")}. ` +
            (overall >= 0 ? `Overall edge: ${found[overall].id} (${wins[overall]}/${rows.length} metrics).` : "No clear overall winner."),
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 3) cheapest-for — cheapest models meeting capability + context needs
// ────────────────────────────────────────────────────────────────────────────
server.tool(
  {
    name: "cheapest-for",
    description:
      "The cheapest OpenRouter models that meet a set of needs — vision/tools/audio/reasoning and a minimum context window — sorted by input price.",
    schema: z.object({
      needs: z
        .array(z.enum(["vision", "tools", "audio", "reasoning"]))
        .optional()
        .describe('required capabilities, e.g. ["vision"]'),
      minContext: z.number().int().min(0).optional().describe("minimum context window in tokens, e.g. 200000"),
      includeFree: z
        .boolean()
        .optional()
        .describe("include $0 / free models (default true); set false to only rank paid models"),
      limit: z.number().int().min(1).max(20).optional().describe("how many to return (default 8)"),
    }),
    widget: { name: "cheapest", invoking: "Finding cheapest models…", invoked: "Results ready" },
    annotations: READ_ONLY,
  },
  async ({ needs = [], minContext = 0, includeFree = true, limit = 8 }) => {
    try {
      const all = (await getModels()).map(normalize);
      const filtered = all.filter((m) => {
        // Meta-routers (e.g. openrouter/auto) use negative sentinel prices — skip them.
        if (m.inputPerM < 0 || m.outputPerM < 0) return false;
        if (minContext && m.context < minContext) return false;
        if (needs.includes("vision") && !m.vision) return false;
        if (needs.includes("audio") && !m.audio) return false;
        if (needs.includes("tools") && !m.tools) return false;
        if (needs.includes("reasoning") && !m.reasoning) return false;
        if (!includeFree && m.free) return false;
        return true;
      });

      // Sort by input price ascending, tie-break on output price, then bigger context.
      filtered.sort(
        (a, b) => a.inputPerM - b.inputPerM || a.outputPerM - b.outputPerM || b.context - a.context,
      );
      const top = filtered.slice(0, limit);

      if (top.length === 0) {
        return text(
          `No models match ${needs.length ? needs.join(" + ") : "those needs"}${
            minContext ? ` with ≥${minContext.toLocaleString()} ctx` : ""
          }. Try loosening the requirements.`,
        );
      }

      return widget({
        props: {
          needs,
          minContext,
          total: filtered.length,
          models: top.map((m) => ({
            id: m.id,
            name: m.name,
            inputPerM: m.inputPerM,
            outputPerM: m.outputPerM,
            context: m.context,
            vision: m.vision,
            tools: m.tools,
            reasoning: m.reasoning,
            free: m.free,
          })),
        },
        output: text(
          `Cheapest ${needs.length ? needs.join(" + ") + " " : ""}models: ` +
            top
              .slice(0, 3)
              .map((m) => `${m.id} (${money(m.inputPerM)}/1M in)`)
              .join(", ") +
            ` — ${filtered.length} match in total.`,
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 4) cost-estimator — pricing as props; the WIDGET does the live math
// ────────────────────────────────────────────────────────────────────────────
server.tool(
  {
    name: "cost-estimator",
    description:
      "Estimate the cost of a workload on an OpenRouter model for a given number of input & output tokens. The widget is a live calculator — tweak the token counts and watch the total recompute.",
    schema: z.object({
      model: z.string().describe('model id or slug, e.g. "claude-opus-4.8"'),
      inputTokens: z.number().min(0).default(2_000_000).describe("input tokens for the estimate (default 2,000,000)"),
      outputTokens: z.number().min(0).default(500_000).describe("output tokens for the estimate (default 500,000)"),
    }),
    widget: { name: "cost", invoking: "Pricing workload…", invoked: "Estimator ready" },
    annotations: READ_ONLY,
  },
  async ({ model, inputTokens, outputTokens }) => {
    try {
      const m = findModel(await getModels(), model);
      if (!m) {
        return widget({
          props: { notFound: model },
          output: text(`No model on OpenRouter matches "${model}".`),
        });
      }
      const total = (inputTokens / 1e6) * m.inputPerM + (outputTokens / 1e6) * m.outputPerM;
      return widget({
        props: {
          notFound: null,
          model: {
            id: m.id,
            name: m.name,
            inputPerM: m.inputPerM,
            outputPerM: m.outputPerM,
            cacheReadPerM: m.cacheReadPerM,
            free: m.free,
          },
          inputTokens,
          outputTokens,
        },
        output: text(
          `${m.id}: ${inputTokens.toLocaleString()} in + ${outputTokens.toLocaleString()} out ≈ ${money(total)} ` +
            `(${money(m.inputPerM)}/1M in, ${money(m.outputPerM)}/1M out).`,
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

// ────────────────────────────────────────────────────────────────────────────
// 5) usage-rankings — top models on the design-arena leaderboard
// ────────────────────────────────────────────────────────────────────────────
// OpenRouter exposes no clean public JSON for token-share usage, so we rank by
// the real arena ELO carried in the same cached /models call. Optionally scoped
// to one arena category (e.g. "agents", "coding").
server.tool(
  {
    name: "usage-rankings",
    description:
      "Top OpenRouter models ranked by design-arena ELO — the strongest models right now. Optionally scope to one arena category (e.g. coding, agents).",
    schema: z.object({
      arena: z
        .string()
        .optional()
        .describe('optional arena category to rank within, e.g. "coding" or "agents"'),
      limit: z.number().int().min(1).max(25).optional().describe("how many models to show (default 10)"),
    }),
    widget: { name: "rankings", invoking: "Ranking models…", invoked: "Rankings ready" },
    annotations: READ_ONLY,
  },
  async ({ arena, limit = 10 }) => {
    try {
      const raw = await getModels();
      const wantArena = arena?.trim().toLowerCase();

      const scored = raw
        .map((rm) => {
          const n = normalize(rm);
          // When scoped to an arena, use that arena's ELO specifically; else the model's best.
          let elo = n.elo;
          let arenaLabel = n.arena;
          if (wantArena) {
            const hit = rm.benchmarks?.design_arena?.find((b) => b.arena?.toLowerCase() === wantArena);
            elo = hit?.elo ?? null;
            arenaLabel = hit?.arena ?? null;
          }
          return { n, elo, arenaLabel };
        })
        .filter((s) => s.elo != null)
        .sort((a, b) => (b.elo as number) - (a.elo as number))
        .slice(0, limit);

      if (scored.length === 0) {
        return text(
          wantArena
            ? `No models carry an arena ELO for "${arena}". Try without an arena, or a category like "coding".`
            : "No models with arena scores are available right now.",
        );
      }

      return widget({
        props: {
          arena: wantArena ?? null,
          models: scored.map((s, i) => ({
            rank: i + 1,
            id: s.n.id,
            name: s.n.name,
            elo: s.elo as number,
            arenaLabel: s.arenaLabel,
            intelligence: s.n.intelligence,
            inputPerM: s.n.inputPerM,
            outputPerM: s.n.outputPerM,
            free: s.n.free,
          })),
        },
        output: text(
          `Top ${scored.length} models by ${wantArena ? `"${arena}" ` : ""}arena ELO: ` +
            scored
              .slice(0, 3)
              .map((s) => `${s.n.id} (${s.elo})`)
              .join(", ") +
            "…",
        ),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3000;
console.log(`openrouter-mcp listening on port ${PORT}`);
server.listen(PORT);
