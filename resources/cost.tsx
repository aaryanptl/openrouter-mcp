import { McpUseProvider, useWidget, useWidgetTheme, type WidgetMetadata } from "mcp-use/react";
import { useState } from "react";
import { z } from "zod";

const modelSchema = z.object({
  id: z.string(),
  name: z.string(),
  inputPerM: z.number(),
  outputPerM: z.number(),
  cacheReadPerM: z.number().nullable(),
  free: z.boolean(),
});

const propsSchema = z.object({
  notFound: z.string().nullable(),
  model: modelSchema.optional(),
  inputTokens: z.number().optional(),
  outputTokens: z.number().optional(),
});

export const widgetMetadata: WidgetMetadata = {
  description: "Interactive cost estimator for an OpenRouter model — tweak token counts, watch the total recompute live",
  props: propsSchema,
  exposeAsTool: false,
};

type Props = z.infer<typeof propsSchema>;

const dollars = (n: number) =>
  n === 0 ? "$0.00" : n < 0.01 ? `$${n.toFixed(4)}` : n < 1000 ? `$${n.toFixed(2)}` : `$${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function Cost() {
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
    out: "#f59e0b",
    good: "#22c55e",
  };

  // Hooks must run unconditionally — seed from props (tokens → millions).
  const seedIn = (props.model && props.inputTokens != null ? props.inputTokens : 2_000_000) / 1e6;
  const seedOut = (props.model && props.outputTokens != null ? props.outputTokens : 500_000) / 1e6;
  const [inM, setInM] = useState(seedIn);
  const [outM, setOutM] = useState(seedOut);

  if (isPending) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, color: c.dim, background: c.bg, fontFamily: "system-ui" }}>Pricing workload…</div>
      </McpUseProvider>
    );
  }

  if (props.notFound || !props.model) {
    return (
      <McpUseProvider autoSize>
        <div style={{ padding: 24, background: c.bg, color: c.text, borderRadius: 12, fontFamily: "system-ui" }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>Model not found</div>
          <div style={{ color: c.dim, fontSize: 13 }}>No OpenRouter model matches “{props.notFound}”.</div>
        </div>
      </McpUseProvider>
    );
  }

  const m = props.model;
  const inputCost = inM * m.inputPerM;
  const outputCost = outM * m.outputPerM;
  const total = inputCost + outputCost;
  const inputShare = total > 0 ? (inputCost / total) * 100 : 50;

  const Field = ({
    label,
    value,
    onChange,
    color,
    rate,
  }: {
    label: string;
    value: number;
    onChange: (v: number) => void;
    color: string;
    rate: number;
  }) => (
    <div style={{ flex: 1 }}>
      <label style={{ fontSize: 11, color: c.dim, display: "block", marginBottom: 5 }}>{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input
          type="number"
          min={0}
          step={0.1}
          value={value}
          onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
          style={{
            width: "100%",
            fontSize: 16,
            fontWeight: 700,
            padding: "8px 10px",
            borderRadius: 8,
            border: `1px solid ${c.border}`,
            background: c.bg,
            color: c.text,
            outline: "none",
          }}
        />
        <span style={{ fontSize: 12, color: c.dim, whiteSpace: "nowrap" }}>M tok</span>
      </div>
      <input
        type="range"
        min={0}
        max={20}
        step={0.1}
        value={Math.min(value, 20)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ width: "100%", marginTop: 8, accentColor: color }}
      />
      <div style={{ fontSize: 11, color: c.dim, marginTop: 2 }}>
        @ {dollars(rate)}/1M = <b style={{ color: c.text }}>{dollars(value * rate)}</b>
      </div>
    </div>
  );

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
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 16 }}>💰 Cost estimator</div>
            <code style={{ fontSize: 12, color: c.dim }}>{m.id}</code>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontSize: 30, fontWeight: 800, color: c.accent, lineHeight: 1 }}>{dollars(total)}</div>
            <div style={{ fontSize: 10, color: c.dim, letterSpacing: 0.5 }}>ESTIMATED TOTAL</div>
          </div>
        </div>

        {/* split bar */}
        <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", background: c.border, marginBottom: 6 }}>
          <div style={{ width: `${inputShare}%`, background: c.accent }} />
          <div style={{ width: `${100 - inputShare}%`, background: c.out }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: c.dim, marginBottom: 18 }}>
          <span>
            <span style={{ color: c.accent }}>●</span> Input {dollars(inputCost)}
          </span>
          <span>
            Output {dollars(outputCost)} <span style={{ color: c.out }}>●</span>
          </span>
        </div>

        {/* inputs */}
        <div style={{ display: "flex", gap: 16 }}>
          <Field label="Input tokens" value={inM} onChange={setInM} color={c.accent} rate={m.inputPerM} />
          <Field label="Output tokens" value={outM} onChange={setOutM} color={c.out} rate={m.outputPerM} />
        </div>

        {/* presets */}
        <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
          {[
            { label: "Reset", i: seedIn, o: seedOut },
            { label: "1M / 0.25M", i: 1, o: 0.25 },
            { label: "10M / 2M", i: 10, o: 2 },
            { label: "100M / 20M", i: 100, o: 20 },
          ].map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setInM(p.i);
                setOutM(p.o);
              }}
              style={{
                fontSize: 12,
                padding: "5px 11px",
                borderRadius: 999,
                border: `1px solid ${c.border}`,
                background: c.card,
                color: c.text,
                cursor: "pointer",
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        {m.cacheReadPerM != null && (
          <div style={{ fontSize: 11, color: c.dim, marginTop: 14 }}>
            Tip: cached input reads cost <b style={{ color: c.good }}>{dollars(m.cacheReadPerM)}/1M</b> — up to{" "}
            {Math.round((1 - m.cacheReadPerM / (m.inputPerM || 1)) * 100)}% off prompt tokens you reuse.
          </div>
        )}
      </div>
    </McpUseProvider>
  );
}
