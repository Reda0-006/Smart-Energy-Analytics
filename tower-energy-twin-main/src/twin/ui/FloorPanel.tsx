import { X, Users, Thermometer, Wind, Zap, Radio } from "lucide-react";
import { FLOORS, USAGE_LABEL, BUILDING_NAME } from "../sim/building";
import { ANOMALY_LABEL } from "../sim/energy";
import { setTwin, useTwin } from "../store";
import { fmt } from "../format";
import { ChartLegend, EnergyChart } from "./EnergyChart";

function Metric({ icon: Icon, label, value, unit, sub, tone }: { icon: typeof Zap; label: string; value: string; unit: string; sub: string; tone?: string | undefined }) {
  return (
    <div className="rounded-md border border-border bg-secondary/40 p-3">
      <div className="label-caps flex items-center gap-1.5"><Icon className="h-3 w-3" />{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-xl font-semibold">{value}</span>
        <span className="text-[11px] text-muted-foreground">{unit}</span>
      </div>
      <div className={`text-[11px] ${tone ?? "text-muted-foreground"}`}>{sub}</div>
    </div>
  );
}

export function FloorPanel() {
  const selected = useTwin((s) => s.selected);
  const snapshot = useTwin((s) => s.snapshot);
  const minute = Math.floor(snapshot.t / 60_000);

  if (!selected) {
    const top = [...snapshot.floors].sort((a, b) => b.powerKw - a.powerKw).slice(0, 6);
    return (
      <aside className="pointer-events-auto hidden w-[380px] shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
        <section className="panel p-4">
          <div className="label-caps">Vue bâtiment</div>
          <div className="mt-1 text-lg font-semibold">{BUILDING_NAME} · consommation 48 h</div>
          <div className="mt-1 mb-3"><ChartLegend /></div>
          <EnergyChart level={null} minute={minute} height={180} />
        </section>
        <section className="panel p-4">
          <div className="label-caps">Étages les plus énergivores</div>
          <ul className="mt-2 space-y-1">
            {top.map((r) => {
              const f = FLOORS[r.level - 1]!;
              return (
                <li key={r.level}>
                  <button onClick={() => setTwin({ selected: r.level, autoRotate: false })} className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-accent">
                    <span className="num w-8 text-muted-foreground">N{String(r.level).padStart(2, "0")}</span>
                    <span className="flex-1 truncate">{f.name}</span>
                    <span className="num text-foreground">{fmt(r.powerKw, 1)} kW</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">Cliquez sur un étage de la tour pour ouvrir son jumeau numérique.</p>
        </section>
      </aside>
    );
  }

  const f = FLOORS[selected - 1]!;
  const r = snapshot.floors[selected - 1]!;
  const parts = [
    { k: "CVC", v: r.hvac, c: "bg-chart-1" },
    { k: "Informatique", v: r.it, c: "bg-chart-2" },
    { k: "Éclairage", v: r.lighting, c: "bg-chart-3" },
    { k: "Prises", v: r.plugs, c: "bg-chart-4" },
  ];
  const co2Label = r.co2 < 800 ? "Air excellent" : r.co2 < 1000 ? "Air correct" : "Aération requise";

  return (
    <aside className="pointer-events-auto hidden w-[380px] shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
      <section className="panel p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="num rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground">N{String(f.level).padStart(2, "0")}</span>
              <span className="label-caps">{USAGE_LABEL[f.usage]}</span>
            </div>
            <div className="mt-1.5 text-lg font-semibold leading-tight">{f.name}</div>
            <div className="text-[11px] text-muted-foreground">{fmt(f.area)} m² · {f.sensors} capteurs · {r.sensorsOnline} en ligne</div>
          </div>
          <button onClick={() => setTwin({ selected: null })} className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground" aria-label="Fermer">
            <X className="h-4 w-4" />
          </button>
        </div>
        {r.anomaly && (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
            <Radio className="h-3.5 w-3.5" />Anomalie en cours : {ANOMALY_LABEL[r.anomaly]}
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Metric icon={Zap} label="Puissance" value={fmt(r.powerKw, 1)} unit="kW" sub={`${fmt(r.load * 100)} % de la charge nominale`} tone={r.load > 1 ? "text-destructive" : undefined} />
          <Metric icon={Thermometer} label="Température" value={fmt(r.temperature, 1)} unit="°C" sub="consigne régulée" />
          <Metric icon={Users} label="Occupation" value={fmt(r.occupancy * 100)} unit="%" sub={`≈ ${fmt(r.people)} personnes`} />
          <Metric icon={Wind} label="CO₂" value={fmt(r.co2)} unit="ppm" sub={co2Label} tone={r.co2 >= 1000 ? "text-destructive" : "text-success"} />
        </div>
      </section>

      <section className="panel p-4">
        <div className="label-caps">Sous-comptage</div>
        <ul className="mt-2 space-y-2">
          {parts.map((p) => (
            <li key={p.k} className="text-[12px]">
              <div className="flex justify-between"><span className="text-muted-foreground">{p.k}</span><span className="num">{fmt(p.v, 1)} kW</span></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className={`h-full rounded-full ${p.c} transition-all duration-700`} style={{ width: `${(p.v / r.powerKw) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <span className="label-caps">Mesure & prédiction 48 h</span>
        </div>
        <div className="mt-1 mb-3"><ChartLegend /></div>
        <EnergyChart level={selected} minute={minute} height={160} />
      </section>
    </aside>
  );
}
