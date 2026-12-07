import { useMemo } from "react";
import { Area, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { computeSeries } from "../sim/energy";
import { fmt } from "../format";

export function EnergyChart({ level, minute, height = 150 }: { level: number | null; minute: number; height?: number }) {
  const now = minute * 60_000;
  const data = useMemo(() => computeSeries(now, level), [now, level]);
  const nowLabel = data.reduce((best, p) => (p.t <= now ? p : best), data[0]!).label;
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id={`fill-${level ?? "b"}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="label" interval={23} tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: "var(--muted-foreground)", fontSize: 10 }} axisLine={false} tickLine={false} width={40} tickFormatter={(v: number) => fmt(v)} />
          <Tooltip
            contentStyle={{ background: "var(--panel-strong)", border: "1px solid var(--panel-border)", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "var(--muted-foreground)" }}
            formatter={(v: unknown, name: string) => {
              if (Array.isArray(v)) return [`${fmt(v[0] as number)} – ${fmt(v[1] as number)} kW`, "Intervalle 95 %"];
              return [`${fmt(v as number, 1)} kW`, name === "actual" ? "Mesuré" : "Prédiction IA"];
            }}
          />
          <Area dataKey="band" stroke="none" fill="var(--twin)" fillOpacity={0.12} isAnimationActive={false} />
          <Area dataKey="actual" stroke="var(--primary)" strokeWidth={1.8} fill={`url(#fill-${level ?? "b"})`} isAnimationActive={false} connectNulls={false} />
          <Line dataKey="forecast" stroke="var(--twin)" strokeWidth={1.4} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          <ReferenceLine x={nowLabel} stroke="var(--foreground)" strokeOpacity={0.35} strokeDasharray="2 2" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend() {
  return (
    <div className="flex items-center gap-4 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded bg-primary" />Mesuré</span>
      <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded border-t border-dashed border-twin" />Prédiction IA</span>
      <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-sm bg-twin/20" />IC 95 %</span>
    </div>
  );
}
