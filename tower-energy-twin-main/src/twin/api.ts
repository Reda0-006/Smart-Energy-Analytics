export const API_BASE = "http://localhost:8000/api";

export interface KpiOverview {
  total_meters: number;
  active_anomalies_count: number;
  total_grid_power_kw: number;
  running_chillers: string;
  running_pumps: string;
  running_cooling_towers: string;
  speed_layer_status: string;
  batch_layer_status: string;
  timestamp: string;
}

export interface MeterMetadata {
  client_id: string;
  client_type: string;
  surface_m2: number;
  contracted_power_kw: number;
  alert_threshold_kw: number;
  region: string;
  installation_date: string;
}

export interface AnomalyItem {
  id: number;
  timestamp: string;
  client_id: string;
  consumption_kw: number;
  alert_threshold_kw: number;
  anomaly_type: string;
  detected_by: string;
  status: string;
}

export interface PredictionItem {
  timestamp: string;
  client_id: string;
  actual_consumption_kw: number;
  predicted_consumption_kw: number;
  error_mae: number;
}

export interface WeatherInfo {
  city: string;
  time?: string;
  temperature_c: number;
  relative_humidity_pct: number;
  precipitation_mm?: number;
  wind_speed_kmh: number;
}

export interface MlMetrics {
  regressor: {
    name: string;
    trees: number;
    max_depth: number;
    mae_kw: number;
    rmse_kw: number;
    r2_score: number;
    artifact_ready: boolean;
  };
  classifier: {
    name: string;
    trees: number;
    max_depth: number;
    precision_pct: number;
    recall_pct: number;
    f1_score_pct: number;
    artifact_ready: boolean;
  };
  features: string[];
  dataset_records: number;
  batch_parquet_ready: boolean;
}

export interface WhatIfRequest {
  client_id: string;
  temperature_c: number;
  humidity_pct: number;
  hour: number;
  occupancy_pct: number;
  is_weekend: boolean;
  is_holiday: boolean;
}

export interface WhatIfResponse {
  client_id: string;
  alert_threshold_kw: number;
  baseline_kw: number;
  projected_kw: number;
  delta_pct: number;
  estimated_daily_kwh: number;
  estimated_daily_cost_eur: number;
  estimated_co2_kg: number;
  risk_level: "NORMAL" | "ÉLEVÉ" | "CRITIQUE";
}

export interface RgpdPolicy {
  status: string;
  max_retention_days: number;
  cutoff_threshold: string;
  purge_rule: string;
  temporal_aggregation: string;
  pseudonymization: string;
}

export interface BenchmarkSummary {
  events_tested: number;
  parallel_meters: number;
  processing_time_s: number;
  throughput_events_sec: number;
  avg_latency_ms: number;
  anomalies_detected: number;
  detection_rate_pct: number;
  architecture: string;
}

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 4000): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export const api = {
  getKpis: () => fetchJson<KpiOverview>(`${API_BASE}/kpis`, undefined, 1500),
  getAnomalies: (statusFilter?: string) => {
    const q = statusFilter && statusFilter !== "ALL" ? `?status_filter=${encodeURIComponent(statusFilter)}` : "";
    return fetchJson<AnomalyItem[]>(`${API_BASE}/anomalies${q}`, undefined, 1500);
  },
  acknowledgeAnomaly: (id: number) =>
    fetchJson<{ status: string; message: string }>(`${API_BASE}/anomalies/${id}/acknowledge`, { method: "POST" }),
  simulateAnomaly: (clientId?: string, anomalyType?: string) =>
    fetchJson<AnomalyItem>(`${API_BASE}/anomalies/simulate`, {
      method: "POST",
      body: JSON.stringify({ client_id: clientId || null, anomaly_type: anomalyType || null }),
    }),
  getMeters: (limit = 370, offset = 0, clientType?: string, region?: string) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (clientType && clientType !== "ALL") params.set("client_type", clientType);
    if (region && region !== "ALL") params.set("region", region);
    return fetchJson<MeterMetadata[]>(`${API_BASE}/meters?${params.toString()}`);
  },
  getPredictions: (clientId: string, limit = 24) =>
    fetchJson<PredictionItem[]>(`${API_BASE}/predictions/${encodeURIComponent(clientId)}?limit=${limit}`),
  getWeather: () => fetchJson<WeatherInfo>(`${API_BASE}/weather/current`, undefined, 1500),
  getMlMetrics: () => fetchJson<MlMetrics>(`${API_BASE}/ml/metrics`),
  runWhatIf: (payload: WhatIfRequest) =>
    fetchJson<WhatIfResponse>(`${API_BASE}/ml/whatif`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  pseudonymize: (clientIds: string[]) =>
    fetchJson<{ algorithm: string; results: { original_id: string; pseudonym: string }[] }>(
      `${API_BASE}/rgpd/pseudonymize`,
      { method: "POST", body: JSON.stringify({ client_ids: clientIds }) },
    ),
  auditPii: (record: Record<string, unknown>) =>
    fetchJson<{ compliant: boolean; violations_count: number; violations: string[] }>(
      `${API_BASE}/rgpd/audit`,
      { method: "POST", body: JSON.stringify({ record }) },
    ),
  getRgpdPolicy: (retentionDays = 730) =>
    fetchJson<RgpdPolicy>(`${API_BASE}/rgpd/policy?retention_days=${retentionDays}`),
  getBenchmarks: () => fetchJson<BenchmarkSummary>(`${API_BASE}/benchmarks/summary`),
};

