import { FLOORS } from "../sim/building";
import { metricValue } from "../sim/energy";
import { heatCss } from "../colors";
import { setTwin, useTwin } from "../store";

export function FloorStrip() {
  const floors = useTwin((s) => s.snapshot.floors);
  const metric = useTwin((s) => s.metric);
  const selected = useTwin((s) => s.selected);
  const hovered = useTwin((s) => s.hovered);

  return (
    <nav className="pointer-events-auto panel hidden w-[62px] shrink-0 flex-col self-start p-1.5 md:flex" aria-label="Étages">
      <div className="label-caps px-1 pb-1 text-center">Étages</div>
      <div className="flex flex-col-reverse gap-[2px]">
        {FLOORS.map((f) => {
          const r = floors[f.level - 1]!;
          const v = metricValue(r, metric);
          const active = selected === f.level;
          return (
            <button
              key={f.level}
              onClick={() => setTwin((s) => ({ selected: s.selected === f.level ? null : f.level, autoRotate: false }))}
              onMouseEnter={() => setTwin({ hovered: f.level })}
              onMouseLeave={() => setTwin({ hovered: null })}
              title={f.name}
              className={`group flex h-[15px] items-center gap-1 rounded-sm px-1 transition-colors ${active ? "bg-primary/25" : hovered === f.level ? "bg-accent" : ""}`}
            >
              <span className={`num w-4 text-right text-[9px] ${active ? "text-primary" : "text-muted-foreground"}`}>{f.level}</span>
              <span className="h-[9px] flex-1 overflow-hidden rounded-[2px] bg-secondary">
                <span className="block h-full transition-all duration-700" style={{ width: `${20 + v * 80}%`, background: heatCss(v) }} />
              </span>
              {r.anomaly && <span className="h-1 w-1 rounded-full bg-destructive" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
