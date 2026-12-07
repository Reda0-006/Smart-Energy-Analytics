import { AlertTriangle, Gauge, Leaf, TrendingUp, Zap } from "lucide-react";
import { ANOMALY_LABEL } from "../sim/energy";
import { setTwin, useTwin } from "../store";
import { fmt, hhmm } from "../format";

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-10" />;
  const min = Math.min(...values), max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${36 - ((v - min) / span) * 32}`).join(" ");
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 w-full">
      <polyline points={pts} fill="none" stroke="var(--primary)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Stat({ label, value, unit, sub }: { label: string; value: string; unit: string; sub?: string }) {
  return (
    <div className="panel p-3">
      <div className="label-caps">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="num text-lg font-semibold">{value}</span>
        <span className="text-[11px] text-muted-foreground">{unit}</span>
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

export function KpiPanel() {
  const s = useTwin((st) => st.snapshot);
  const history = useTwin((st) => st.history);
  const delta = (s.totalKw / s.forecastKw - 1) * 100;
  const b = s.breakdown;
  const bt = b.hvac + b.lighting + b.it + b.plugs;
  const parts = [
    { k: "CVC (chauffage, ventilation, clim.)", v: b.hvac, c: "bg-chart-1" },
    { k: "Informatique & serveurs", v: b.it, c: "bg-chart-2" },
    { k: "Éclairage", v: b.lighting, c: "bg-chart-3" },
    { k: "Prises & équipements", v: b.plugs, c: "bg-chart-4" },
  ];

  return (
    <aside className="pointer-events-auto hidden w-[300px] shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <span className="label-caps flex items-center gap-1.5"><Zap className="h-3 w-3 text-primary" />Puissance instantanée</span>
          <span className={`num text-[11px] ${delta > 2 ? "text-destructive" : "text-success"}`}>
            {delta >= 0 ? "+" : ""}{fmt(delta, 1)} % vs IA
          </span>
        </div>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="num text-4xl font-semibold tracking-tight">{fmt(s.totalKw)}</span>
          <span className="text-sm text-muted-foreground">kW</span>
        </div>
        <div className="text-[11px] text-muted-foreground">Prédiction modèle : <span className="num text-twin">{fmt(s.forecastKw)} kW</span></div>
        <div className="mt-2"><Sparkline values={history} /></div>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <Stat label="Énergie du jour" value={fmt(s.energyTodayKwh / 1000, 2)} unit="MWh" sub={`depuis 00:00`} />
        <Stat label="Prévision 24 h" value={fmt(s.forecastNext24Kwh / 1000, 1)} unit="MWh" sub="modèle IA" />
        <Stat label="Émissions CO₂" value={fmt(s.co2TodayKg)} unit="kg" sub="mix réseau FR" />
        <Stat label="Coût estimé" value={fmt(s.costTodayEur)} unit="€" sub="aujourd'hui" />
      </section>

      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <span className="label-caps flex items-center gap-1.5"><Gauge className="h-3 w-3 text-success" />Performance</span>
          <span className="num text-sm font-semibold text-success">{fmt(s.efficiency)}/100</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-success transition-all duration-700" style={{ width: `${s.efficiency}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-[11px]">
          <div>
            <div className="text-muted-foreground flex items-center gap-1"><Leaf className="h-3 w-3" />Intensité</div>
            <div className="num text-sm text-foreground">{fmt(s.intensity)} <span className="text-muted-foreground">kWh/m²/an</span></div>
          </div>
          <div>
            <div className="text-muted-foreground flex items-center gap-1"><TrendingUp className="h-3 w-3" />Précision IA</div>
            <div className="num text-sm text-foreground">{fmt(100 - s.mape, 1)} % <span className="text-muted-foreground">MAPE {fmt(s.mape, 1)}</span></div>
          </div>
        </div>
      </section>

      <section className="panel p-4">
        <div className="label-caps">Répartition par usage</div>
        <div className="mt-3 flex h-2 overflow-hidden rounded-full">
          {parts.map((p) => <div key={p.k} className={p.c} style={{ width: `${(p.v / bt) * 100}%` }} />)}
        </div>
        <ul className="mt-3 space-y-1.5 text-[12px]">
          {parts.map((p) => (
            <li key={p.k} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-muted-foreground"><span className={`h-2 w-2 rounded-sm ${p.c}`} />{p.k}</span>
              <span className="num text-foreground">{fmt((p.v / bt) * 100, 0)} %</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel p-4">
        <div className="flex items-center justify-between">
          <span className="label-caps flex items-center gap-1.5"><AlertTriangle className="h-3 w-3 text-destructive" />Détection d'anomalies</span>
          <span className="num text-[11px] text-muted-foreground">{s.alerts.length}</span>
        </div>
        <ul className="mt-2 space-y-1">
          {s.alerts.length === 0 && <li className="text-[12px] text-muted-foreground">Aucune anomalie détectée.</li>}
          {s.alerts.map((a) => (
            <li key={a.id}>
              <button
                onClick={() => setTwin({ selected: a.level, autoRotate: false })}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-accent"
              >
                <span className="flex items-center gap-2">
                  <span className={`h-1.5 w-1.5 rounded-full ${a.active ? "bg-destructive" : "bg-muted-foreground"}`} />
                  <span className={a.active ? "text-foreground" : "text-muted-foreground"}>{ANOMALY_LABEL[a.kind]}</span>
                </span>
                <span className="num text-muted-foreground">N{String(a.level).padStart(2, "0")} · {hhmm(a.start)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
