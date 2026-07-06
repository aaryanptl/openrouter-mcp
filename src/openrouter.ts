/**
 * Shared OpenRouter catalog client used by every tool.
 *
 * The whole app is powered by one public, key-less endpoint:
 *
 *   GET https://openrouter.ai/api/v1/models
 *
 * It returns *everything* — id, context length, per-token pricing, modalities,
 * supported params and arena/benchmark scores — for 300+ models. We fetch it
 * once, cache it (6h TTL; the list only refreshes ~daily), and every tool is a
 * pure transform over `normalize()` output. No auth, no pagination.
 */

const MODELS_URL = "https://openrouter.ai/api/v1/models";

/** Only the fields we actually read off the raw `/models` response. */
export type RawModel = {
  id: string;
  name: string;
  description?: string;
  context_length: number | null;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
    tokenizer?: string;
  };
  pricing?: {
    prompt?: string; // per-token, as decimal strings
    completion?: string;
    request?: string;
    image?: string;
    web_search?: string;
    input_cache_read?: string;
    input_cache_write?: string;
  };
  top_provider?: {
    context_length?: number | null;
    max_completion_tokens?: number | null;
    is_moderated?: boolean;
  };
  supported_parameters?: string[];
  benchmarks?: {
    design_arena?: Array<{ arena: string; category?: string; elo: number; win_rate?: number; rank?: number }>;
    artificial_analysis?: {
      intelligence_index?: number;
      coding_index?: number;
      agentic_index?: number;
    };
  };
  reasoning?: { mandatory?: boolean; supported_efforts?: string[]; default_effort?: string | null };
};

export class OpenRouterError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "OpenRouterError";
  }
}

let cache: { at: number; models: RawModel[] } | null = null;
const TTL_MS = 6 * 3_600_000; // 6h

/** Fetch the full model catalog, cached for 6h. */
export async function getModels(): Promise<RawModel[]> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.models;

  let res: Response;
  try {
    res = await fetch(MODELS_URL, {
      headers: { Accept: "application/json", "User-Agent": "openrouter-mcp" },
    });
  } catch (e) {
    throw new OpenRouterError(
      `Could not reach OpenRouter: ${e instanceof Error ? e.message : String(e)}`,
      0,
    );
  }
  if (!res.ok) {
    throw new OpenRouterError(`OpenRouter returned ${res.status} for /models.`, res.status);
  }

  const body = (await res.json()) as { data?: RawModel[] };
  const models = Array.isArray(body.data) ? body.data : [];
  if (models.length === 0) throw new OpenRouterError("OpenRouter /models returned no data.", res.status);

  cache = { at: Date.now(), models };
  return models;
}

/** per-token decimal string -> dollars per 1M tokens. "0" and undefined -> 0. */
const perM = (s?: string): number => {
  const n = Number(s ?? "0");
  return Number.isFinite(n) ? n * 1e6 : 0;
};

export type NormalizedModel = {
  id: string;
  name: string;
  description: string;
  context: number;
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM: number | null;
  imagePerK: number | null; // per 1K images, when priced
  inputModalities: string[];
  outputModalities: string[];
  vision: boolean;
  audio: boolean;
  file: boolean;
  tools: boolean;
  reasoning: boolean;
  structuredOutputs: boolean;
  maxOutput: number | null;
  free: boolean;
  elo: number | null; // best design-arena ELO across categories
  arena: string | null; // which arena that ELO came from
  intelligence: number | null; // Artificial Analysis intelligence index
};

/** Turn OpenRouter's raw shape into clean, guard-railed per-million numbers. */
export function normalize(m: RawModel): NormalizedModel {
  const arch = m.architecture ?? {};
  const input = arch.input_modalities ?? [];
  const params = m.supported_parameters ?? [];

  // design_arena is an array of {arena, elo, ...} across categories — take the highest ELO.
  let elo: number | null = null;
  let arena: string | null = null;
  for (const b of m.benchmarks?.design_arena ?? []) {
    if (typeof b?.elo === "number" && (elo === null || b.elo > elo)) {
      elo = b.elo;
      arena = b.arena ?? null;
    }
  }

  const inputPerM = perM(m.pricing?.prompt);
  const outputPerM = perM(m.pricing?.completion);
  const cacheRead = m.pricing?.input_cache_read;
  const imagePrice = m.pricing?.image;

  return {
    id: m.id,
    name: m.name ?? m.id,
    description: m.description ?? "",
    context: m.context_length ?? m.top_provider?.context_length ?? 0,
    inputPerM,
    outputPerM,
    cacheReadPerM: cacheRead != null && cacheRead !== "" ? perM(cacheRead) : null,
    imagePerK: imagePrice != null && imagePrice !== "" ? Number(imagePrice) * 1000 : null,
    inputModalities: input,
    outputModalities: arch.output_modalities ?? [],
    vision: input.includes("image"),
    audio: input.includes("audio"),
    file: input.includes("file"),
    tools: params.includes("tools"),
    reasoning: params.includes("reasoning") || Boolean(m.reasoning?.supported_efforts?.length),
    structuredOutputs: params.includes("structured_outputs") || params.includes("response_format"),
    maxOutput: m.top_provider?.max_completion_tokens ?? null,
    free: inputPerM === 0 && outputPerM === 0,
    elo,
    arena,
    intelligence: m.benchmarks?.artificial_analysis?.intelligence_index ?? null,
  };
}

/**
 * Resolve a user-typed model reference to one normalized model.
 * Matches (in priority order): exact id, "…/slug" suffix, then a case-insensitive
 * substring on id or name. Returns null when nothing matches.
 */
export function findModel(models: RawModel[], query: string): NormalizedModel | null {
  const q = query.trim().toLowerCase();
  const all = models.map(normalize);

  return (
    all.find((m) => m.id.toLowerCase() === q) ??
    all.find((m) => m.id.toLowerCase().endsWith("/" + q)) ??
    all.find((m) => m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q)) ??
    null
  );
}
