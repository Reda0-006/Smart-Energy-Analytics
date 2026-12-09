import { useEffect, useState } from "react";
import { Activity, Brain, Building2, Cpu, Database, ShieldCheck, Thermometer } from "lucide-react";
import { TOTAL_SENSORS } from "../sim/building";
import { setTwin, useTwin, type AppTab } from "../store";
import { fmt } from "../format";

const NAV_TABS: { id: AppTab; label: string; icon: typeof Building2 }[] = [
  { id: "twin", label: "Jumeau 3D", icon: Building2 },
  { id: "ml", label: "ML & What-If", icon: Brain },
  { id: "streaming", label: "Streaming", icon: Activity },
  { id: "meters", label: "Compteurs", icon: Database },
  { id: "rgpd", label: "RGPD & Perf", icon: ShieldCheck },
];

export function TopBar() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const activeTab = useTwin((s) => s.activeTab);
  const outdoor = useTwin((s) => s.snapshot.outdoorTemp);
  const online = useTwin((s) => s.snapshot.floors.reduce((a, f) => a + f.sensorsOnline, 0));
  const backendConnected = useTwin((s) => s.backendConnected);
  const activeAnomalies = useTwin((s) => s.backendAnomalies.filter((a) => a.status === "ACTIVE").length);

  return (
    <header className="top-fade pointer-events-auto flex flex-wrap items-center justify-between gap-4 px-5 py-3">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setTwin({ activeTab: "twin" })}
          className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground"
          title="Retour au Jumeau 3D"
        >
          <Building2 className="h-5 w-5" strokeWidth={2.2} />
        </button>
        <div className="leading-tight">
          <div className="text-[15px] font-semibold tracking-tight">Smart Energy Analytics</div>
          <div className="text-[11px] text-muted-foreground">Plateforme Big Data · Jumeau 3D, Streaming & IA</div>
        </div>
      </div>

      {/* Navigation unifiée (remplace Streamlit :8501) */}
      <nav className="flex items-center gap-1 rounded-lg border border-border bg-secondary/60 p-1 backdrop-blur-md">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setTwin({ activeTab: tab.id })}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.id === "streaming" && activeAnomalies > 0 && (
                <span
                  className={`num ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                    active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-destructive text-destructive-foreground"
                  }`}
                >
                  {activeAnomalies}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-4 text-xs">
        <div className="hidden items-center gap-1.5 2xl:flex text-muted-foreground">
          <Cpu className="h-3.5 w-3.5" />
          <span className="num text-foreground">{fmt(online)}</span>/{fmt(TOTAL_SENSORS)} capteurs
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-400">
          <span className={`h-1.5 w-1.5 rounded-full ${backendConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
          {backendConnected ? "FastAPI :8000" : "Mode Local"}
        </div>
        <div className="hidden items-center gap-1.5 sm:flex text-muted-foreground">
          <Thermometer className="h-3.5 w-3.5" />
          <span className="num text-foreground">{fmt(outdoor, 1)} °C</span>
        </div>
        <div className="num rounded-md border border-border bg-secondary/60 px-2.5 py-1 text-sm text-foreground">
          {now ? now.toLocaleTimeString("fr-FR") : "--:--:--"}
        </div>
      </div>
    </header>
  );
}
