import { Pause, Play } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { METRIC_META, type Metric } from "../sim/energy";
import { HEAT_GRADIENT_CSS } from "../colors";
import { setTwin, useTwin } from "../store";

const MODES = [
  { label: "Réel", value: 0 },
  { label: "Mixte", value: 0.55 },
  { label: "Jumeau numérique", value: 1 },
];

export function ControlDock() {
  const mix = useTwin((s) => s.mix);
  const metric = useTwin((s) => s.metric);
  const autoRotate = useTwin((s) => s.autoRotate);
  const meta = METRIC_META[metric];

  return (
    <div className="pointer-events-auto panel flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="flex rounded-md border border-border bg-secondary/50 p-0.5">
          {MODES.map((m) => {
            const active = Math.abs(mix - m.value) < 0.08;
            return (
              <button
                key={m.label}
                onClick={() => setTwin({ mix: m.value })}
                className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
        <Slider className="w-28" min={0} max={100} step={1} value={[Math.round(mix * 100)]} onValueChange={(v) => setTwin({ mix: (v[0] ?? 0) / 100 })} aria-label="Mélange réel / jumeau numérique" />
      </div>

      <div className="h-6 w-px bg-border" />

      <div className="flex items-center gap-1">
        {(Object.keys(METRIC_META) as Metric[]).map((k) => (
          <button
            key={k}
            onClick={() => setTwin({ metric: k })}
            className={`rounded-md px-2.5 py-1 text-[12px] transition-colors ${metric === k ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {METRIC_META[k].label}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <span className="num text-[10px] text-muted-foreground">{meta.min}</span>
        <div className="h-1.5 w-24 rounded-full" style={{ background: HEAT_GRADIENT_CSS }} />
        <span className="num text-[10px] text-muted-foreground">{meta.max}</span>
      </div>

      <button
        onClick={() => setTwin({ autoRotate: !autoRotate })}
        className="rounded-md border border-border p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        aria-label={autoRotate ? "Arrêter la rotation" : "Lancer la rotation"}
        title={autoRotate ? "Arrêter la rotation" : "Lancer la rotation"}
      >
        {autoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}
