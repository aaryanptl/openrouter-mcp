import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  needs: z.array(z.string()),
  minContext: z.number(),
  total: z.number(),
  models: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      inputPerM: z.number(),
      outputPerM: z.number(),
      context: z.number(),
      vision: z.boolean(),
      tools: z.boolean(),
      reasoning: z.boolean(),
      free: z.boolean(),
    }),
  ),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Cheapest OpenRouter models meeting capability + context needs, ranked by input price",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

const money = (n: number) => (n === 0 ? "Free" : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const ctx = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`;

export default function Cheapest() {
  const { props, isPending } = useWidget<Props>();
  const dark = useWidgetTheme() === "dark";

  const c = {
    bg: dark ? "#0e1017" : "#ffffff",
    card: dark ? "#171a23" : "#f7f7fb",
    text: dark ? "#e8eaf0" : "#1a1c23",
    dim: dark ? "#9aa0ac" : "#61656e",
    border: dark ? "#282c38" : "#e4e5eb",
    accent: "#6d5efc",
    accentSoft: dark ? "#1d1b3a" : "#eeecff",
    good: "#22c55e",
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg, fontFamily: "system-ui" }}>Finding cheapest models…</div>
      </McpUseProvider>
    );
  }

  const { needs, minContext, total, models } = props;
  const maxIn = Math.max(...models.map((m) => m.inputPerM), 0.0001);

  const filterLabel =
    [needs.join(" + "), minContext ? `≥${ctx(minContext)} ctx` : ""].filter(Boolean).join(" · ") || "all models";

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>💸 Cheapest for you</span>
          <span style={{ fontSize: 12, color: c.dim }}>
            {models.length} of {total} matches
          </span>
        </div>
        <div style={{ fontSize: 12, color: c.dim, marginBottom: 14 }}>Filter: {filterLabel} · sorted by input price</div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {models.map((m, i) => (
            <div
              key={m.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 12px",
                borderRadius: 10,
                background: i === 0 ? c.accentSoft : c.card,
                border: `1px solid ${i === 0 ? c.accent + "55" : c.border}`,
              }}
            >
              <span style={{ width: 18, textAlign: "center", fontSize: 13, fontWeight: 800, color: c.dim }}>{i + 1}</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{m.name}</span>
                  {m.free && (
                    <span style={{ fontSize: 9, fontWeight: 800, color: c.good, background: c.good + "22", borderRadius: 999, padding: "1px 7px" }}>
                      FREE
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11, color: c.dim, display: "flex", gap: 8, marginTop: 2, flexWrap: "wrap" }}>
                  <code style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{m.id}</code>
                  <span>· {ctx(m.context)} ctx</span>
                  {[m.vision && "👁", m.tools && "🛠", m.reasoning && "🧠"].filter(Boolean).length > 0 && (
                    <span>· {[m.vision && "👁", m.tools && "🛠", m.reasoning && "🧠"].filter(Boolean).join(" ")}</span>
                  )}
                </div>
                {/* price bar */}
                <div style={{ height: 4, borderRadius: 4, background: c.border, marginTop: 6, overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.max(3, (m.inputPerM / maxIn) * 100)}%`,
                      background: c.accent,
                    }}
                  />
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: m.free ? c.good : c.text }}>{money(m.inputPerM)}</div>
                <div style={{ fontSize: 10, color: c.dim }}>in / 1M</div>
                <div style={{ fontSize: 11, color: c.dim, marginTop: 2 }}>{money(m.outputPerM)} out</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </McpUseProvider>
  );
}
