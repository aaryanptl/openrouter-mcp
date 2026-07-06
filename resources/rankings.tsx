import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { z } from "zod";

const propsSchema = z.object({
  arena: z.string().nullable(),
  models: z.array(
    z.object({
      rank: z.number(),
      id: z.string(),
      name: z.string(),
      elo: z.number(),
      arenaLabel: z.string().nullable(),
      intelligence: z.number().nullable(),
      inputPerM: z.number(),
      outputPerM: z.number(),
      free: z.boolean(),
    }),
  ),
});

export const widgetMetadata: WidgetMetadata = {
  description: "OpenRouter models ranked by design-arena ELO leaderboard",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

const money = (n: number) => (n === 0 ? "Free" : n < 0.1 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);
const medal = (r: number) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : `${r}`);

export default function Rankings() {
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
  };

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg, fontFamily: "system-ui" }}>Ranking models…</div>
      </McpUseProvider>
    );
  }

  const { arena, models } = props;
  const maxElo = Math.max(...models.map((m) => m.elo), 1);
  const minElo = Math.min(...models.map((m) => m.elo));
  const span = Math.max(maxElo - minElo, 1);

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>🏆 Top models</span>
          <span style={{ fontSize: 12, color: c.dim }}>{arena ? `${arena} arena` : "design-arena"} · by ELO</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {models.map((m) => {
            const top3 = m.rank <= 3;
            const barPct = 20 + ((m.elo - minElo) / span) * 80;
            return (
              <div
                key={m.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: top3 ? c.accentSoft : c.card,
                  border: `1px solid ${top3 ? c.accent + "44" : c.border}`,
                }}
              >
                <span style={{ width: 26, textAlign: "center", fontSize: top3 ? 18 : 13, fontWeight: 800, color: c.dim }}>
                  {medal(m.rank)}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{m.name}</div>
                  <div style={{ fontSize: 11, color: c.dim, display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <code style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{m.id}</code>
                    <span>· {money(m.inputPerM)}/1M in</span>
                    {m.intelligence != null && <span>· intl {m.intelligence}</span>}
                  </div>
                  <div style={{ height: 4, borderRadius: 4, background: c.border, marginTop: 6, overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${barPct}%`, background: c.accent }} />
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: c.accent }}>{m.elo}</div>
                  <div style={{ fontSize: 10, color: c.dim }}>ELO{m.arenaLabel && !arena ? ` · ${m.arenaLabel}` : ""}</div>
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ fontSize: 11, color: c.dim, marginTop: 12, textAlign: "center" }}>
          Ranked by OpenRouter design-arena ELO — real head-to-head model scores.
        </div>
      </div>
    </McpUseProvider>
  );
}
