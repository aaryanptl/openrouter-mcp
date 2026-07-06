# plan-openrouter.md — `openrouter-mcp`: a 5-tool MCP App on Manufact

Build an MCP App that lets Claude/ChatGPT reason about OpenRouter's 300+ models — price, context, capabilities, cost, and what's trending — each tool a **tool + React widget in one file** with [mcp-use](https://github.com/mcp-use/mcp-use), deployed on [Manufact](https://manufact.com). Target: **half a day.** It's faster than the GitHub build because one call feeds most of it.

> **The key simplification:** `GET https://openrouter.ai/api/v1/models` is public (no key) and returns *everything* — id, context, per-token pricing, modalities, supported params, and arena ELO. Fetch it once, cache it, and tools 1–4 are pure transforms over that array. No auth, no pagination.

---

## 0. Scope

| Tool | Chat prompt | Source | Compute | Widget |
|---|---|---|---|---|
| `model-card` | "what's claude-opus-4.8?" | `/models` (1 id) | normalize pricing | card |
| `compare-models` | "gpt-5 vs sonnet vs deepseek?" | `/models` (N ids) | best-per-metric | compare |
| `cheapest-for` | "cheapest vision model, 200K+ ctx?" | `/models` | filter + sort | cheapest |
| `cost-estimator` | "cost for 2M in / 0.5M out?" | `/models` (price only) | **local math** | cost (interactive) |
| `usage-rankings` | "most-used models this week?" | rankings page | scrape/snapshot | rankings |

Tools 1–4 share one cached `/models` call. Tool 5 is the only one needing a second source — build it last (or skip for v1).

---

## 1. Prerequisites

- **Node.js 20+.**
- **No GitHub-style token needed.** `/api/v1/models` is public. (An `OPENROUTER_API_KEY` is only required if you later add live inference/routing — not needed for this catalog app.)
- **A Manufact account** with the GitHub App connected (for deploy).
- The mockup `openrouter-mcp-demo.html` as the visual spec for the five widgets.

---

## 2. Scaffold

```bash
npx create-mcp-use-app openrouter-mcp
cd openrouter-mcp
npm run dev          # server on :3000 + Inspector
```

---

## 3. Project structure

```
openrouter-mcp/
├── src/
│   ├── index.ts            # MCPServer + 5 server.tool(...) defs
│   └── openrouter.ts       # getModels() cache + normalize()
├── resources/
│   ├── card/widget.tsx
│   ├── compare/widget.tsx
│   ├── cheapest/widget.tsx
│   ├── cost/widget.tsx     # interactive: token inputs + live recompute
│   └── rankings/widget.tsx
└── package.json
```

---

## 4. Shared infra — `src/openrouter.ts`

One cached fetch + a normalizer that turns OpenRouter's raw shape into clean per-million numbers. Every tool consumes `normalize()` output.

```ts
type RawModel = {
  id: string; name: string; context_length: number;
  architecture: { modality: string; input_modalities: string[]; output_modalities: string[] };
  pricing: { prompt: string; completion: string };            // per-token, as strings
  top_provider: { max_completion_tokens: number | null };
  supported_parameters: string[];
  benchmarks?: { design_arena?: { arena: string; elo: number; rank: number }[] };
};

let cache: { at: number; models: RawModel[] } | null = null;

export async function getModels(): Promise<RawModel[]> {
  if (cache && Date.now() - cache.at < 6 * 3600_000) return cache.models;   // 6h TTL
  const res = await fetch("https://openrouter.ai/api/v1/models");
  if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
  const { data } = await res.json();
  cache = { at: Date.now(), models: data };
  return data;
}

const perM = (s: string) => Number(s) * 1e6;                 // per-token string -> $/1M

export function normalize(m: RawModel) {
  const arena = m.benchmarks?.design_arena?.find(b => b.arena === "models");
  return {
    id: m.id, name: m.name,
    context: m.context_length,
    inputPerM: perM(m.pricing.prompt),
    outputPerM: perM(m.pricing.completion),
    inputModalities: m.architecture.input_modalities,        // e.g. ["text","image"]
    vision: m.architecture.input_modalities.includes("image"),
    tools: m.supported_parameters.includes("tools"),
    maxOutput: m.top_provider.max_completion_tokens,
    elo: arena?.elo ?? null,
  };
}
```

The `/models` list changes ~daily, so a 6h cache is plenty and keeps you polite.

---

## 5. The tools — `src/index.ts`

```ts
import { MCPServer, widget } from "mcp-use/server";
import { z } from "zod";
import { getModels, normalize } from "./openrouter";

const server = new MCPServer({ name: "openrouter-mcp", version: "1.0.0" });
const find = (models: any[], id: string) =>
  models.map(normalize).find(m => m.id === id || m.id.endsWith("/" + id));

// 1) model-card
server.tool(
  {
    name: "model-card",
    description: "Price, context, capabilities & arena ELO for one OpenRouter model.",
    schema: z.object({ model: z.string().describe('model id, e.g. "claude-opus-4.8"') }),
    widget: { name: "card", invoking: "Loading model…", invoked: "Card ready" },
  },
  async ({ model }) => {
    const m = find(await getModels(), model);
    if (!m) return widget({ props: { notFound: model }, message: `No model ${model}` });
    return widget({ props: m, message: `${m.id}: $${m.inputPerM}/$${m.outputPerM} per 1M` });
  }
);

// 2–5: same shape, different transform
await server.listen(3000);
```

Per-tool notes:

- **compare-models** — `schema: z.object({ models: z.array(z.string()).min(2).max(4) })`. Map each to `normalize()`, then per metric (input/output = lower wins, context/ELO/speed = higher wins) compute the winner index. Pass the array + winners to the widget.
- **cheapest-for** — `schema: z.object({ needs: z.array(z.enum(["vision","tools","audio"])).optional(), minContext: z.number().optional() })`. Filter the normalized list by `vision`/`tools`/`context`, sort by `inputPerM` ascending, return top ~8.
- **cost-estimator** — `schema: z.object({ model: z.string(), inputTokens: z.number(), outputTokens: z.number() })`. Returns the model's pricing as props; the **widget does the live math** (see §6). No extra fetch — pricing comes from the cached list. This is the tool that proves MCP tools can be logic, not only network calls.
- **usage-rankings** — no clean public JSON for token share. Options: (a) fetch + parse `https://openrouter.ai/rankings`, (b) snapshot the model list daily and rank by your own deltas, (c) ship v1 without it. Cache hard (~1h). **Mark optional** — the other four already make the tweet.

---

## 6. Widgets — `resources/<name>/widget.tsx`

Port each block from the mockup, swapping hard-coded values for `props`. Four are static renders. The cost one is interactive:

```tsx
import { useWidget } from "mcp-use/react";
import { useState } from "react";

export default function Cost() {
  const { props } = useWidget<{ id: string; inputPerM: number; outputPerM: number }>();
  const [inM, setInM] = useState(2), [outM, setOutM] = useState(0.5);
  const total = inM * props.inputPerM + outM * props.outputPerM;
  return (/* token inputs -> onChange setInM/setOutM; render $total + input/output split bar */);
}
```

That's the "$22.50 → tweak → $1.09 on DeepSeek" moment from the mockup — real React state inside the chat. Reuse `theme` from `useWidget` so it matches the host's light/dark.

---

## 7. Test locally

`npm run dev`, then in the Inspector call each tool: `{ "model": "claude-opus-4.8" }`, `{ "models": ["gpt-5","claude-sonnet-4.6","deepseek-v4"] }`, `{ "needs": ["vision"], "minContext": 200000 }`, etc. Confirm `normalize()` matches real prices against openrouter.ai model pages.

---

## 8. Deploy on Manufact

1. Push `openrouter-mcp` to a GitHub repo.
2. Connect it on manufact.com via the Manufact GitHub App.
3. No env vars needed for v1 (public API). Add `OPENROUTER_API_KEY` only if you later add rankings-via-API or live routing.
4. Every push auto-deploys with a preview URL, SSL, logs, and metrics.

---

## 9. Publish

Publish from Manufact to **Claude Connectors** and the **ChatGPT Apps Store** — same codebase, no host-specific code. A connector URL is enough to record the demo.

---

## 10. Record for the tweets

Live in Claude, run the five prompts:

- **Tweet A video (~20s):** card → compare → cheapest → **cost estimator (type new numbers live)** → rankings. The estimator is the hook — a working calculator inside the chat.
- **Tweet B still:** the cost widget or compare table, then the same in ChatGPT for the "write once, render everywhere" frame.
- Log every mcp-use / Manufact / OpenRouter-schema rough edge → teardown doc.

---

## 11. Half-day checklist

- [ ] Scaffold + `npm run dev`
- [ ] `openrouter.ts`: `getModels()` cache + `normalize()`
- [ ] `model-card` (proves the loop)
- [ ] `compare-models` (winner logic)
- [ ] `cheapest-for` (filter + sort)
- [ ] `cost-estimator` + interactive widget
- [ ] Port all five widgets from the mockup
- [ ] `usage-rankings` (optional / stretch)
- [ ] Push → connect on Manufact → auto-deploy
- [ ] Add to Claude, verify all render
- [ ] Record video + stills

**Protect-Noah rule:** if the day gets squeezed, ship `model-card` + `cost-estimator` only — one fetch, one calculator, enough for a strong tweet.

---

### `/api/v1/models` cheat-sheet

```
GET https://openrouter.ai/api/v1/models        # public, no key

data[].id                         "anthropic/claude-opus-4.8"
data[].context_length             1000000
data[].pricing.prompt             "0.000005"   -> ×1e6 = $5.00 /1M in
data[].pricing.completion         "0.000025"   -> ×1e6 = $25.00 /1M out
data[].architecture.input_modalities   ["text","image"]
data[].supported_parameters       ["tools","response_format", ...]
data[].top_provider.max_completion_tokens
data[].benchmarks.design_arena[]  { arena, elo, win_rate, rank }   # when present
```

### Gotchas
- Pricing is a **per-token decimal string** — `Number(x) * 1e6` for $/1M. Don't forget the string→number cast.
- Not every model has `benchmarks` (ELO) — guard for `null` in the widgets.
- `input_modalities` (not `modality`) is the reliable vision/audio signal.
- Rankings/token-share has no clean public JSON — treat `usage-rankings` as the one scrape-or-snapshot tool, and optional for v1.
- Cache `/models` (~6h); it only refreshes ~daily.
