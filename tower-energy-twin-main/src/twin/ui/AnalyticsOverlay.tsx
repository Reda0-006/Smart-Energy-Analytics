import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Brain,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  Gauge,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  api,
  type BenchmarkSummary,
  type MeterMetadata,
  type MlMetrics,
  type PredictionItem,
  type RgpdPolicy,
  type WhatIfResponse,
} from "../api";
import { setTwin, tick, useTwin } from "../store";
import { fmt } from "../format";

// =============================================================================
// 1. VUE ML & WHAT-IF (SPARK MLLIB)
// =============================================================================
function MlWhatIfView() {
  const [clientId, setClientId] = useState("MT_001");
  const [predictions, setPredictions] = useState<PredictionItem[]>([]);
  const [metrics, setMetrics] = useState<MlMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  // Paramètres What-If
  const [temp, setTemp] = useState(26);
  const [humidity, setHumidity] = useState(60);
  const [hour, setHour] = useState(14);
  const [occupancy, setOccupancy] = useState(85);
  const [isWeekend, setIsWeekend] = useState(false);
  const [isHoliday, setIsHoliday] = useState(false);
  const [whatIf, setWhatIf] = useState<WhatIfResponse | null>(null);

  useEffect(() => {
    api.getMlMetrics().then(setMetrics).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getPredictions(clientId, 24)
      .then(setPredictions)
      .catch(() => setPredictions([]))
      .finally(() => setLoading(false));
  }, [clientId]);

  useEffect(() => {
    api
      .runWhatIf({
        client_id: clientId,
        temperature_c: temp,
        humidity_pct: humidity,
        hour,
        occupancy_pct: occupancy,
        is_weekend: isWeekend,
        is_holiday: isHoliday,
      })
      .then(setWhatIf)
      .catch(() => {});
  }, [clientId, temp, humidity, hour, occupancy, isWeekend, isHoliday]);

  const chartData = useMemo(
    () =>
      predictions.map((p, idx) => ({
        label: p.timestamp.slice(11, 16) || `H+${idx}`,
        reel: p.actual_consumption_kw,
        predit: p.predicted_consumption_kw,
        mae: p.error_mae,
      })),
    [predictions],
  );

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Cartes de métriques Spark MLlib */}
      <div className="grid grid-cols-2 gap-3 xl:col-span-12 lg:grid-cols-4">
        <div className="panel p-4">
          <div className="label-caps flex items-center gap-1.5">
            <Brain className="h-3.5 w-3.5 text-primary" /> Régresseur Random Forest
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="num text-2xl font-semibold">{metrics ? fmt(metrics.regressor.mae_kw, 2) : "34.96"}</span>
            <span className="text-xs text-muted-foreground">kW MAE</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            RMSE : <span className="num text-foreground">{metrics ? fmt(metrics.regressor.rmse_kw, 2) : "46.44"} kW</span> · 25 arbres
          </div>
        </div>

        <div className="panel p-4">
          <div className="label-caps flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-success" /> Classifieur Anomalies
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="num text-2xl font-semibold text-success">
              {metrics ? fmt(metrics.classifier.f1_score_pct, 2) : "97.98"}%
            </span>
            <span className="text-xs text-muted-foreground">F1-Score</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Précision {metrics ? fmt(metrics.classifier.precision_pct, 2) : "98.21"}% · Rappel {metrics ? fmt(metrics.classifier.recall_pct, 2) : "98.41"}%
          </div>
        </div>

        <div className="panel p-4">
          <div className="label-caps flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-twin" /> Dataset Supervisé
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="num text-2xl font-semibold">{fmt(metrics?.dataset_records ?? 262080)}</span>
            <span className="text-xs text-muted-foreground">lignes</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">UCI + Météo Lisbonne + Jours fériés</div>
        </div>

        <div className="panel p-4">
          <div className="label-caps flex items-center gap-1.5">
            <Cpu className="h-3.5 w-3.5 text-primary" /> Artefacts Spark MLlib
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-success" />
            <span className="text-sm font-semibold">
              {metrics?.regressor.artifact_ready ? "Modèles prêts (Parquet)" : "Mode Serving actif"}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">7 features normalisées (StandardScaler)</div>
        </div>
      </div>

      {/* Graphique Prédictions vs Réel */}
      <section className="panel p-5 xl:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="label-caps">Batch Layer · Spark MLlib</div>
            <h2 className="mt-0.5 text-lg font-semibold">Consommation Réelle vs Prédite (24h)</h2>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground">Compteur :</label>
            <select
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs text-foreground"
            >
              {["MT_001", "MT_002", "MT_003", "MT_004", "MT_005", "MT_010", "MT_025", "MT_050"].map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 h-[300px] w-full">
          {loading ? (
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
              Chargement des prédictions Spark MLlib...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradReel" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradPredit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis tick={{ fill: "#94a3b8", fontSize: 11 }} unit=" kW" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(15, 23, 42, 0.92)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Area type="monotone" dataKey="reel" name="Réel (kW)" stroke="#f59e0b" fill="url(#gradReel)" strokeWidth={2} />
                <Area type="monotone" dataKey="predit" name="Prédit IA (kW)" stroke="#38bdf8" fill="url(#gradPredit)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Simulateur What-If */}
      <section className="panel p-5 xl:col-span-5">
        <div className="label-caps flex items-center gap-1.5">
          <Sliders className="h-3.5 w-3.5 text-primary" /> Simulateur Décisionnel What-If
        </div>
        <h2 className="mt-0.5 text-lg font-semibold">Projection d'impact ({clientId})</h2>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Température extérieure</span>
              <span className="num font-semibold">{temp} °C</span>
            </div>
            <input type="range" min={-5} max={42} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className="mt-1 w-full accent-primary" />
          </div>

          <div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Humidité relative</span>
              <span className="num font-semibold">{humidity} %</span>
            </div>
            <input type="range" min={15} max={95} value={humidity} onChange={(e) => setHumidity(Number(e.target.value))} className="mt-1 w-full accent-primary" />
          </div>

          <div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Heure de la journée</span>
              <span className="num font-semibold">{String(hour).padStart(2, "0")}:00</span>
            </div>
            <input type="range" min={0} max={23} value={hour} onChange={(e) => setHour(Number(e.target.value))} className="mt-1 w-full accent-primary" />
          </div>

          <div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Taux d'occupation bâtiment</span>
              <span className="num font-semibold">{occupancy} %</span>
            </div>
            <input type="range" min={0} max={100} value={occupancy} onChange={(e) => setOccupancy(Number(e.target.value))} className="mt-1 w-full accent-primary" />
          </div>

          <div className="flex items-center gap-4 pt-1">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={isWeekend} onChange={(e) => setIsWeekend(e.target.checked)} className="accent-primary" />
              <span>Week-end</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={isHoliday} onChange={(e) => setIsHoliday(e.target.checked)} className="accent-primary" />
              <span>Jour férié</span>
            </label>
          </div>
        </div>

        {whatIf && (
          <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-border pt-4">
            <div className="rounded-md border border-border bg-secondary/40 p-3">
              <div className="label-caps">Puissance projetée</div>
              <div className="mt-1 flex items-baseline gap-1">
                <span className="num text-2xl font-semibold">{fmt(whatIf.projected_kw, 1)}</span>
                <span className="text-xs text-muted-foreground">kW</span>
              </div>
              <div className={`text-[11px] ${whatIf.delta_pct > 10 ? "text-destructive" : "text-success"}`}>
                {whatIf.delta_pct >= 0 ? "+" : ""}
                {whatIf.delta_pct}% vs baseline
              </div>
            </div>

            <div className="rounded-md border border-border bg-secondary/40 p-3">
              <div className="label-caps">Risque seuil ({fmt(whatIf.alert_threshold_kw, 0)} kW)</div>
              <div
                className={`mt-1 text-lg font-semibold ${
                  whatIf.risk_level === "CRITIQUE"
                    ? "text-destructive"
                    : whatIf.risk_level === "ÉLEVÉ"
                      ? "text-primary"
                      : "text-success"
                }`}
              >
                {whatIf.risk_level}
              </div>
              <div className="text-[11px] text-muted-foreground">
                ~{fmt(whatIf.estimated_daily_cost_eur, 0)} €/j · {fmt(whatIf.estimated_co2_kg, 0)} kg CO₂
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// =============================================================================
// 2. VUE STREAMING & ALERTES (SPEED LAYER)
// =============================================================================
function StreamingView() {
  const anomalies = useTwin((s) => s.backendAnomalies);
  const kpis = useTwin((s) => s.backendKpis);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "ACKNOWLEDGED">("ALL");
  const [busy, setBusy] = useState(false);

  const filtered = useMemo(
    () => anomalies.filter((a) => statusFilter === "ALL" || a.status === statusFilter),
    [anomalies, statusFilter],
  );

  const handleAck = async (id: number) => {
    setBusy(true);
    try {
      await api.acknowledgeAnomaly(id);
      await tick();
    } finally {
      setBusy(false);
    }
  };

  const handleSimulate = async () => {
    setBusy(true);
    try {
      await api.simulateAnomaly();
      await tick();
    } finally {
      setBusy(false);
    }
  };

  const focusIn3D = (clientId: string) => {
    const match = clientId.match(/MT_(\d+)/);
    const floorLvl = match?.[1] ? ((parseInt(match[1], 10) - 1) % 36) + 1 : 1;
    setTwin({ activeTab: "twin", selected: floorLvl, autoRotate: false });
  };

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <div className="label-caps flex items-center gap-1.5 text-success">
            <Activity className="h-3.5 w-3.5" /> Speed Layer · Apache Kafka & Spark Structured Streaming
          </div>
          <h2 className="mt-1 text-lg font-semibold">Journal des Alertes & Anomalies Temps Réel</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Topic Kafka <code className="rounded bg-secondary px-1.5 py-0.5 text-foreground">smartmeter-events</code> · Statut :{" "}
            <span className="text-foreground">{kpis?.speed_layer_status ?? "ONLINE"}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-border bg-secondary/50 p-0.5 text-xs">
            {(["ALL", "ACTIVE", "ACKNOWLEDGED"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded px-2.5 py-1 transition-colors ${
                  statusFilter === st ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {st === "ALL" ? "Toutes" : st === "ACTIVE" ? "Actives" : "Acquittées"}
              </button>
            ))}
          </div>

          <button
            disabled={busy}
            onClick={handleSimulate}
            className="inline-flex items-center gap-1.5 rounded-md bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" /> Simuler anomalie IoT
          </button>

          <button
            disabled={busy}
            onClick={() => tick()}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs hover:bg-accent"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? "animate-spin" : ""}`} /> Actualiser
          </button>
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-secondary/40 text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Horodatage</th>
                <th className="px-4 py-3">Compteur</th>
                <th className="px-4 py-3">Type d'anomalie</th>
                <th className="px-4 py-3 text-right">Mesure</th>
                <th className="px-4 py-3 text-right">Seuil</th>
                <th className="px-4 py-3">Statut</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                    Aucune anomalie pour ce filtre. Cliquez sur « Simuler anomalie IoT » pour injecter un événement.
                  </td>
                </tr>
              ) : (
                filtered.map((a) => (
                  <tr key={a.id} className="hover:bg-secondary/30">
                    <td className="num px-4 py-3 text-muted-foreground">#{a.id}</td>
                    <td className="num px-4 py-3">{a.timestamp}</td>
                    <td className="num px-4 py-3 font-semibold text-primary">{a.client_id}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
                        <AlertTriangle className="h-3 w-3" /> {a.anomaly_type}
                      </span>
                    </td>
                    <td className="num px-4 py-3 text-right font-semibold">{fmt(a.consumption_kw, 2)} kW</td>
                    <td className="num px-4 py-3 text-right text-muted-foreground">{fmt(a.alert_threshold_kw, 1)} kW</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          a.status === "ACTIVE"
                            ? "bg-destructive/20 text-destructive"
                            : "bg-success/20 text-success"
                        }`}
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => focusIn3D(a.client_id)}
                          className="inline-flex items-center gap-1 rounded border border-border bg-secondary/60 px-2 py-1 text-[11px] hover:bg-accent"
                        >
                          <Eye className="h-3 w-3" /> Voir en 3D
                        </button>
                        {a.status === "ACTIVE" && (
                          <button
                            disabled={busy}
                            onClick={() => handleAck(a.id)}
                            className="inline-flex items-center gap-1 rounded bg-success/20 px-2 py-1 text-[11px] font-medium text-success hover:bg-success/30"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Acquitter
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. VUE COMPTEURS (370 SMART METERS)
// =============================================================================
function MetersView() {
  const [meters, setMeters] = useState<MeterMetadata[]>([]);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [regionFilter, setRegionFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .getMeters(370, 0)
      .then(setMeters)
      .catch(() => setMeters([]))
      .finally(() => setLoading(false));
  }, []);

  const types = useMemo(() => ["ALL", ...Array.from(new Set(meters.map((m) => m.client_type))).sort()], [meters]);
  const regions = useMemo(() => ["ALL", ...Array.from(new Set(meters.map((m) => m.region))).sort()], [meters]);

  const filtered = useMemo(
    () =>
      meters.filter((m) => {
        if (typeFilter !== "ALL" && m.client_type !== typeFilter) return false;
        if (regionFilter !== "ALL" && m.region !== regionFilter) return false;
        if (search && !m.client_id.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      }),
    [meters, search, typeFilter, regionFilter],
  );

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <div className="label-caps flex items-center gap-1.5">
            <Zap className="h-3.5 w-3.5 text-primary" /> Parc IoT · Serving Layer
          </div>
          <h2 className="mt-0.5 text-lg font-semibold">
            Référentiel des {meters.length} Compteurs Intelligents
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Rechercher MT_001..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-md border border-border bg-secondary pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs text-foreground"
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === "ALL" ? "Tous les types" : t}
              </option>
            ))}
          </select>

          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="rounded-md border border-border bg-secondary px-2.5 py-1.5 text-xs text-foreground"
          >
            {regions.map((r) => (
              <option key={r} value={r}>
                {r === "ALL" ? "Toutes les régions" : r}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="panel overflow-hidden">
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 border-b border-border bg-card text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Compteur</th>
                <th className="px-4 py-3">Type de bâtiment</th>
                <th className="px-4 py-3">Région</th>
                <th className="px-4 py-3 text-right">Surface</th>
                <th className="px-4 py-3 text-right">Puissance souscrite</th>
                <th className="px-4 py-3 text-right">Seuil d'alerte</th>
                <th className="px-4 py-3">Installation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    Chargement des 370 compteurs depuis FastAPI...
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 120).map((m) => (
                  <tr key={m.client_id} className="hover:bg-secondary/30">
                    <td className="num px-4 py-2.5 font-semibold text-primary">{m.client_id}</td>
                    <td className="px-4 py-2.5">{m.client_type}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{m.region}</td>
                    <td className="num px-4 py-2.5 text-right">{fmt(m.surface_m2)} m²</td>
                    <td className="num px-4 py-2.5 text-right">{fmt(m.contracted_power_kw, 1)} kW</td>
                    <td className="num px-4 py-2.5 text-right font-medium text-destructive">
                      {fmt(m.alert_threshold_kw, 1)} kW
                    </td>
                    <td className="num px-4 py-2.5 text-muted-foreground">{m.installation_date}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          Affichage de {Math.min(filtered.length, 120)} sur {filtered.length} compteurs filtrés (total : {meters.length})
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 4. VUE RGPD & BENCHMARKS SPARK
// =============================================================================
function RgpdBenchmarksView() {
  const [idsInput, setIdsInput] = useState("MT_001, MT_002, MT_006, MT_370");
  const [pseudoRows, setPseudoRows] = useState<{ original_id: string; pseudonym: string }[]>([]);
  const [auditJson, setAuditJson] = useState(
    '{\n  "client_id": "MT_001",\n  "power_kw": 24.5,\n  "user_email": "client@example.com"\n}',
  );
  const [auditRes, setAuditRes] = useState<{ compliant: boolean; violations_count: number; violations: string[] } | null>(null);
  const [policy, setPolicy] = useState<RgpdPolicy | null>(null);
  const [bench, setBench] = useState<BenchmarkSummary | null>(null);

  useEffect(() => {
    api.getRgpdPolicy(730).then(setPolicy).catch(() => {});
    api.getBenchmarks().then(setBench).catch(() => {});
    api
      .pseudonymize(["MT_001", "MT_002", "MT_006", "MT_370"])
      .then((r) => setPseudoRows(r.results))
      .catch(() => {});
  }, []);

  const runPseudonymize = async () => {
    const list = idsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!list.length) return;
    const res = await api.pseudonymize(list);
    setPseudoRows(res.results);
  };

  const runAudit = async () => {
    try {
      const parsed = JSON.parse(auditJson) as Record<string, unknown>;
      const res = await api.auditPii(parsed);
      setAuditRes(res);
    } catch {
      setAuditRes({
        compliant: false,
        violations_count: 1,
        violations: ["JSON invalide : vérifiez la syntaxe de l'enregistrement."],
      });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
      {/* Benchmarks Spark */}
      <section className="panel p-5 xl:col-span-12">
        <div className="label-caps flex items-center gap-1.5">
          <Gauge className="h-3.5 w-3.5 text-primary" /> Performances & Scalabilité Apache Spark
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-md border border-border bg-secondary/40 p-3">
            <div className="label-caps">Débit Effectif</div>
            <div className="num mt-1 text-2xl font-semibold text-success">
              {fmt(bench?.throughput_events_sec ?? 8872)} <span className="text-xs font-normal text-muted-foreground">msg/s</span>
            </div>
          </div>
          <div className="rounded-md border border-border bg-secondary/40 p-3">
            <div className="label-caps">Latence Moyenne</div>
            <div className="num mt-1 text-2xl font-semibold">
              {bench ? bench.avg_latency_ms : 0.1127} <span className="text-xs font-normal text-muted-foreground">ms</span>
            </div>
          </div>
          <div className="rounded-md border border-border bg-secondary/40 p-3">
            <div className="label-caps">Volume Testé</div>
            <div className="num mt-1 text-2xl font-semibold">
              {fmt(bench?.events_tested ?? 50000)} <span className="text-xs font-normal text-muted-foreground">événements</span>
            </div>
          </div>
          <div className="rounded-md border border-border bg-secondary/40 p-3">
            <div className="label-caps">Taux Détection</div>
            <div className="num mt-1 text-2xl font-semibold text-success">
              {bench?.detection_rate_pct ?? 100}%
            </div>
          </div>
        </div>
      </section>

      {/* Pseudonymisation HMAC-SHA256 */}
      <section className="panel p-5 xl:col-span-6">
        <div className="label-caps flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-success" /> Pseudonymisation RGPD (HMAC-SHA256)
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Hachage cryptographique irréversible avec sel (`rgpd/anonymizer.py`).
        </p>

        <div className="mt-3 flex gap-2">
          <input
            value={idsInput}
            onChange={(e) => setIdsInput(e.target.value)}
            className="flex-1 rounded-md border border-border bg-secondary px-3 py-1.5 text-xs text-foreground"
          />
          <button
            onClick={runPseudonymize}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          >
            Hacher
          </button>
        </div>

        <ul className="mt-3 space-y-1.5 text-xs">
          {pseudoRows.map((r) => (
            <li key={r.original_id} className="flex items-center justify-between rounded-md border border-border bg-secondary/40 px-3 py-2">
              <span className="num font-semibold">{r.original_id}</span>
              <span className="text-muted-foreground">→</span>
              <span className="num text-twin">{r.pseudonym}</span>
            </li>
          ))}
        </ul>

        {policy && (
          <div className="mt-4 rounded-md border border-border bg-secondary/30 p-3 text-[11px] text-muted-foreground">
            <div className="font-semibold text-foreground">Politique de rétention (TTL) : {policy.max_retention_days} jours</div>
            <div className="mt-1">K-anonymat : {policy.temporal_aggregation}</div>
            <code className="mt-1.5 block overflow-x-auto rounded bg-background/60 p-2 text-[10px] text-twin">
              {policy.purge_rule}
            </code>
          </div>
        )}
      </section>

      {/* Audit PII */}
      <section className="panel p-5 xl:col-span-6">
        <div className="label-caps flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-primary" /> Audit Automatique des Données Personnelles (PII)
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Vérifie qu'aucun message IoT ne contient d'email, nom, IBAN, téléphone ou adresse IP.
        </p>

        <textarea
          rows={6}
          value={auditJson}
          onChange={(e) => setAuditJson(e.target.value)}
          className="num mt-3 w-full rounded-md border border-border bg-secondary p-3 text-xs text-foreground"
        />

        <button
          onClick={runAudit}
          className="mt-2 rounded-md bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
        >
          Lancer l'audit PII
        </button>

        {auditRes && (
          <div
            className={`mt-3 rounded-md border p-3 text-xs ${
              auditRes.compliant
                ? "border-success/40 bg-success/10 text-success"
                : "border-destructive/40 bg-destructive/10 text-destructive"
            }`}
          >
            <div className="font-semibold">
              {auditRes.compliant
                ? "✓ Enregistrement conforme RGPD (0 infraction)"
                : `⚠ ${auditRes.violations_count} non-conformité(s) détectée(s)`}
            </div>
            {auditRes.violations.length > 0 && (
              <ul className="mt-1.5 list-disc pl-4 text-[11px]">
                {auditRes.violations.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// =============================================================================
// CONTENEUR PRINCIPAL DES VUES ANALYTIQUES
// =============================================================================
export function AnalyticsOverlay() {
  const activeTab = useTwin((s) => s.activeTab);
  if (activeTab === "twin") return null;

  return (
    <div className="pointer-events-auto flex-1 overflow-y-auto bg-background/85 px-5 pb-6 pt-2 backdrop-blur-md">
      <div className="mx-auto max-w-[1440px]">
        {activeTab === "ml" && <MlWhatIfView />}
        {activeTab === "streaming" && <StreamingView />}
        {activeTab === "meters" && <MetersView />}
        {activeTab === "rgpd" && <RgpdBenchmarksView />}
      </div>
    </div>
  );
}

