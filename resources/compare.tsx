import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  models: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      free: z.boolean(),
      vision: z.boolean(),
      tools: z.boolean(),
      reasoning: z.boolean(),
    }),
  ),
  rows: z.array(
    z.object({
      label: z.string(),
      kind: z.enum(["money", "num"]),
      values: z.array(z.number().nullable()),
      winner: z.number(),
    }),
  ),
  overall: z.number(),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Side-by-side comparison of 2–4 OpenRouter models, best value marked per metric",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

const money = (n: number) => (n === 0 ? "Free" : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const num = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : `${n}`;

export default function Compare() {
  const { props, isPending } = useWidget<Props>();
  const dark = useWidgetTheme() === "dark";

  const c = {
    bg: dark ? "#0e1017" : "#ffffff",
    card: dark ? "#171a23" : "#f7f7fb",
    text: dark ? "#e8eaf0" : "#1a1c23",
    dim: dark ? "#9aa0ac" : "#61656e",
    border: dark ? "#282c38" : "#e4e5eb",
    accent: "#6d5efc",
    win: dark ? "#122a1a" : "#e8f9ee",
    winText: "#16a34a",
    winTextDark: "#22c55e",
  };
  const winText = dark ? c.winTextDark : c.winText;

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg, fontFamily: "system-ui" }}>Comparing models…</div>
      </McpUseProvider>
    );
  }

  const { models, rows, overall } = props;
  const cols = models.length;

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
        {/* Column headers */}
        <div style={{ display: "grid", gridTemplateColumns: `110px repeat(${cols}, 1fr)`, gap: 8, marginBottom: 10 }}>
          <div />
          {models.map((m, i) => {
            const isTop = i === overall;
            return (
              <div
                key={m.id}
                style={{
                  textAlign: "center",
                  padding: "10px 8px",
                  borderRadius: 10,
                  background: isTop ? c.win : c.card,
                  border: `1px solid ${isTop ? winText + "66" : c.border}`,
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: isTop ? winText : c.text,
                    wordBreak: "break-word",
                    lineHeight: 1.25,
                  }}
                >
                  {m.name}
                </div>
                <div style={{ fontSize: 10, color: c.dim, marginTop: 3 }}>
                  {[m.vision && "👁", m.tools && "🛠", m.reasoning && "🧠"].filter(Boolean).join(" ") || "text"}
                </div>
                {isTop && <div style={{ fontSize: 10, color: winText, fontWeight: 700, marginTop: 3 }}>🏆 Overall</div>}
              </div>
            );
          })}
        </div>

        {/* Metric rows */}
        <div style={{ border: `1px solid ${c.border}`, borderRadius: 10, overflow: "hidden" }}>
          {rows.map((r, ri) => (
            <div
              key={r.label}
              style={{
                display: "grid",
                gridTemplateColumns: `110px repeat(${cols}, 1fr)`,
                gap: 8,
                alignItems: "center",
                padding: "10px 10px",
                background: ri % 2 ? (dark ? "#12141c" : "#fbfbfe") : "transparent",
                borderTop: ri ? `1px solid ${c.border}` : "none",
              }}
            >
              <div style={{ fontSize: 11, color: c.dim, letterSpacing: 0.2 }}>{r.label}</div>
              {r.values.map((v, ci) => {
                const wins = r.winner === ci;
                return (
                  <div
                    key={ci}
                    style={{
                      textAlign: "center",
                      fontSize: 14,
                      fontWeight: wins ? 800 : 500,
                      color: v == null ? c.dim : wins ? winText : c.text,
                    }}
                  >
                    {v == null ? "—" : r.kind === "money" ? money(v) : num(v)}
                    {wins && <span style={{ marginLeft: 4, fontSize: 11 }}>▲</span>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        <div style={{ fontSize: 11, color: c.dim, marginTop: 10, textAlign: "center" }}>
          ▲ marks the best value per metric · lower wins for price, higher wins for context / ELO / intelligence
        </div>
      </div>
    </McpUseProvider>
  );
}
