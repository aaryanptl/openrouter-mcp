import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  context: z.number(),
  inputPerM: z.number(),
  outputPerM: z.number(),
  cacheReadPerM: z.number().nullable(),
  imagePerK: z.number().nullable(),
  inputModalities: z.array(z.string()),
  outputModalities: z.array(z.string()),
  vision: z.boolean(),
  audio: z.boolean(),
  file: z.boolean(),
  tools: z.boolean(),
  reasoning: z.boolean(),
  structuredOutputs: z.boolean(),
  maxOutput: z.number().nullable(),
  free: z.boolean(),
  elo: z.number().nullable(),
  arena: z.string().nullable(),
  intelligence: z.number().nullable(),
});

const propsSchema = z.object({
  notFound: z.string().nullable(),
  model: modelSchema.optional(),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Single OpenRouter model card: price, context, capabilities and arena ELO",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;
type Model = z.infer<typeof modelSchema>;

const money = (n: number) => (n === 0 ? "Free" : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const ctx = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`;

function usePalette() {
  const dark = useWidgetTheme() === "dark";
  return {
    dark,
    bg: dark ? "#0e1017" : "#ffffff",
    card: dark ? "#171a23" : "#f7f7fb",
    text: dark ? "#e8eaf0" : "#1a1c23",
    dim: dark ? "#9aa0ac" : "#61656e",
    border: dark ? "#282c38" : "#e4e5eb",
    accent: "#6d5efc",
    accentSoft: dark ? "#1d1b3a" : "#eeecff",
    good: "#22c55e",
  };
}

export default function Card() {
  const { props, isPending } = useWidget<Props>();
  const c = usePalette();

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg, fontFamily: "system-ui" }}>Loading model…</div>
      </McpUseProvider>
    );
  }

  if (props.notFound || !props.model) {
    return (
      <McpUseProvider autoSize>
        <div
          style={{
            padding: 24,
            background: c.bg,
            color: c.text,
            borderRadius: 12,
            fontFamily: "system-ui",
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Model not found</div>
          <div style={{ color: c.dim, fontSize: 13 }}>
            No OpenRouter model matches “{props.notFound}”. Try a fuller id like{" "}
            <code>anthropic/claude-opus-4.8</code>.
          </div>
        </div>
      </McpUseProvider>
    );
  }

  const m: Model = props.model;
  const chips = [
    m.vision && "👁 Vision",
    m.audio && "🔊 Audio",
    m.file && "📎 Files",
    m.tools && "🛠 Tools",
    m.reasoning && "🧠 Reasoning",
    m.structuredOutputs && "{ } Structured",
  ].filter(Boolean) as string[];

  const priceCells = [
    { label: "Input / 1M", value: money(m.inputPerM) },
    { label: "Output / 1M", value: money(m.outputPerM) },
    { label: "Context", value: ctx(m.context) },
    { label: "Max output", value: m.maxOutput ? ctx(m.maxOutput) : "—" },
  ];

  return (
    <McpUseProvider autoSize>
      <div
        style={{
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif",
          background: c.bg,
          color: c.text,
          padding: 20,
          borderRadius: 12,
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 16 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, fontSize: 18 }}>{m.name}</span>
              {m.free ? (
                <span style={pill(c.good + "22", c.good)}>FREE</span>
              ) : (
                <span style={pill(c.accentSoft, c.accent)}>PAID</span>
              )}
            </div>
            <code style={{ fontSize: 12, color: c.dim }}>{m.id}</code>
          </div>
          {m.elo != null && (
            <div
              style={{
                textAlign: "center",
                background: c.accentSoft,
                border: `1px solid ${c.accent}44`,
                borderRadius: 12,
                padding: "8px 14px",
                flexShrink: 0,
              }}
            >
              <div style={{ fontSize: 20, fontWeight: 800, color: c.accent }}>{m.elo}</div>
              <div style={{ fontSize: 9, color: c.dim, letterSpacing: 0.5 }}>
                ELO{m.arena ? ` · ${m.arena}` : ""}
              </div>
            </div>
          )}
        </div>

        {m.description && (
          <div
            style={{
              fontSize: 13,
              color: c.dim,
              marginBottom: 16,
              lineHeight: 1.5,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {m.description}
          </div>
        )}

        {/* Price / spec grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 16 }}>
          {priceCells.map((s) => (
            <div
              key={s.label}
              style={{
                background: c.card,
                border: `1px solid ${c.border}`,
                borderRadius: 10,
                padding: "12px 10px",
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 18, fontWeight: 700 }}>{s.value}</div>
              <div style={{ fontSize: 11, color: c.dim, marginTop: 2 }}>{s.label}</div>
            </div>
          ))}
        </div>

        {/* Capability chips */}
        {chips.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: m.cacheReadPerM != null || m.intelligence != null ? 14 : 0 }}>
            {chips.map((label) => (
              <span
                key={label}
                style={{
                  fontSize: 12,
                  padding: "5px 11px",
                  borderRadius: 999,
                  background: c.card,
                  border: `1px solid ${c.border}`,
                  color: c.text,
                }}
              >
                {label}
              </span>
            ))}
          </div>
        )}

        {/* Extras row */}
        {(m.cacheReadPerM != null || m.intelligence != null) && (
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: c.dim }}>
            {m.cacheReadPerM != null && (
              <span>
                Cache read: <b style={{ color: c.text }}>{money(m.cacheReadPerM)}</b> / 1M
              </span>
            )}
            {m.intelligence != null && (
              <span>
                Intelligence index: <b style={{ color: c.text }}>{m.intelligence}</b>
              </span>
            )}
          </div>
        )}
      </div>
    </McpUseProvider>
  );
}

function pill(bg: string, color: string): React.CSSProperties {
  return { fontSize: 10, fontWeight: 800, letterSpacing: 0.5, padding: "2px 8px", borderRadius: 999, background: bg, color };
}
