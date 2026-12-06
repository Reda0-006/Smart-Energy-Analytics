// Pure energy simulation + forecasting model for the digital twin.
import { FLOORS, TOTAL_AREA, type FloorSpec, type FloorUsage } from "./building";

export type Metric = "energy" | "temperature" | "occupancy" | "co2";

export interface FloorReading {
  level: number;
  powerKw: number;
  refKw: number;
  load: number; // power / nominal reference
  temperature: number;
  occupancy: number; // 0..1
  people: number;
  co2: number;
  hvac: number;
  lighting: number;
  it: number;
  plugs: number;
  anomaly: AnomalyKind | null;
  sensorsOnline: number;
}

export type AnomalyKind = "hvac" | "lighting" | "it";

export const ANOMALY_LABEL: Record<AnomalyKind, string> = {
  hvac: "Surconsommation CVC",
  lighting: "Éclairage hors horaires",
  it: "Pic de puissance IT",
};

export interface Alert {
  id: number;
  level: number;
  kind: AnomalyKind;
  start: number;
  active: boolean;
}

export interface Snapshot {
  t: number;
  floors: FloorReading[];
  totalKw: number;
  forecastKw: number;
  energyTodayKwh: number;
  forecastNext24Kwh: number;
  co2TodayKg: number;
  costTodayEur: number;
  intensity: number; // kWh/m²/an
  efficiency: number; // 0..100
  mape: number; // %
  breakdown: { hvac: number; lighting: number; it: number; plugs: number };
  alerts: Alert[];
  outdoorTemp: number;
}

export const GRID_CO2_KG_PER_KWH = 0.052;
export const PRICE_EUR_PER_KWH = 0.18;
const ANOMALY_BUCKET_MS = 120_000;
const ANOMALY_FACTOR = 1.55;

// ---------- deterministic noise ----------
function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function smoothNoise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i * 7919 + seed * 104729) * 2 - 1;
  const b = hash((i + 1) * 7919 + seed * 104729) * 2 - 1;
  return a + (b - a) * u;
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, mu: number, s: number) => Math.exp(-((x - mu) ** 2) / (2 * s * s));

export function hourOf(ts: number): number {
  const d = new Date(ts);
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

export function outdoorTemp(ts: number): number {
  const h = hourOf(ts);
  return 7 + 5 * Math.sin(((h - 9) / 24) * Math.PI * 2) + 1.2 * smoothNoise(ts / 3_600_000, 7);
}

export function occupancyProfile(usage: FloorUsage, h: number): number {
  switch (usage) {
    case "office":
      return clamp(0.04 + 0.84 * smoothstep(7, 9.5, h) * (1 - smoothstep(17, 20, h)) - 0.2 * gauss(h, 12.8, 0.8), 0, 1);
    case "executive":
      return clamp(0.03 + 0.62 * smoothstep(8, 10, h) * (1 - smoothstep(18.5, 21.5, h)), 0, 1);
    case "retail":
      return clamp(0.04 + 0.55 * gauss(h, 12.8, 1.2) + 0.45 * gauss(h, 19.5, 1.5) + 0.15 * smoothstep(9, 10, h) * (1 - smoothstep(21, 22, h)), 0, 1);
    case "lobby":
      return clamp(0.05 + 0.6 * gauss(h, 8.7, 0.9) + 0.3 * gauss(h, 13, 1.2) + 0.55 * gauss(h, 17.8, 1), 0, 1);
    case "conference":
      return clamp(0.03 + 0.7 * smoothstep(8.5, 9.5, h) * (1 - smoothstep(17, 18.5, h)), 0, 1);
    case "datacenter":
      return 0.04;
    case "technical":
      return 0.02;
  }
}

/** Which floor (if any) has an injected anomaly at time ts. */
export function anomalyAt(ts: number): { level: number; kind: AnomalyKind; start: number } | null {
  const bucket = Math.floor(ts / ANOMALY_BUCKET_MS);
  if (hash(bucket + 999) > 0.6) return null;
  const level = 1 + Math.floor(hash(bucket) * FLOORS.length);
  const kinds: AnomalyKind[] = ["hvac", "lighting", "it"];
  const kind = kinds[Math.floor(hash(bucket + 31) * 3)] ?? "hvac";
  return { level, kind, start: bucket * ANOMALY_BUCKET_MS };
}

interface RawReading {
  hvac: number;
  lighting: number;
  it: number;
  plugs: number;
  occupancy: number;
}

/** Baseline physical model of one floor. `noisy` adds realistic sensor variation. */
/** Per-floor tenant density / equipment factor (stable per floor). */
export function tenantFactor(level: number): number {
  return 0.72 + hash(level * 7 + 3) * 0.42;
}

function rawReading(spec: FloorSpec, ts: number, noisy: boolean, nominal = false): RawReading {
  const h = hourOf(ts);
  const tf = nominal ? 1 : tenantFactor(spec.level);
  const occBase = clamp(occupancyProfile(spec.usage, h) * (spec.usage === "office" || spec.usage === "executive" ? tf : 1), 0, 1);
  const occ = noisy ? clamp(occBase + 0.06 * smoothNoise(ts / 600_000, spec.level), 0, 1) : occBase;
  const outT = noisy ? outdoorTemp(ts) : 7 + 5 * Math.sin(((h - 9) / 24) * Math.PI * 2);
  const heating = 1 + 0.045 * Math.max(0, 18 - outT);
  const daylight = clamp(Math.sin(((h - 7.5) / 10) * Math.PI), 0, 1);
  const a = spec.area;
  let hvac = 0, lighting = 0, it = 0, plugs = 0;

  switch (spec.usage) {
    case "office":
    case "executive":
    case "conference": {
      const k = spec.usage === "executive" ? 1.15 : 1;
      lighting = a * 0.009 * (0.12 + 0.88 * occ) * (1 - 0.5 * daylight) * k;
      it = a * 0.006 * (0.25 + 0.75 * occ) * k;
      plugs = a * 0.004 * (0.18 + 0.82 * occ);
      hvac = a * 0.011 * (0.3 + 0.7 * occ) * heating * k;
      break;
    }
    case "retail":
    case "lobby": {
      lighting = a * 0.011 * (0.3 + 0.7 * occ);
      it = a * 0.002 * (0.4 + 0.6 * occ);
      plugs = a * (spec.usage === "retail" ? 0.009 : 0.003) * (0.25 + 0.75 * occ);
      hvac = a * 0.012 * (0.35 + 0.65 * occ) * heating;
      break;
    }
    case "datacenter": {
      it = 140 + (noisy ? 8 * smoothNoise(ts / 300_000, 333) : 0);
      hvac = it * 0.42;
      lighting = 2.5;
      plugs = 3;
      break;
    }
    case "technical": {
      const demand = occupancyProfile("office", h);
      const scale = spec.level === 36 ? 1.45 : 1;
      hvac = (22 + 50 * demand) * heating * scale;
      lighting = 1.8;
      it = 4;
      plugs = 2;
      break;
    }
  }
  if (noisy) {
    const n = 1 + 0.035 * smoothNoise(ts / 45_000, spec.level + 100);
    hvac *= n;
    lighting *= 1 + 0.02 * smoothNoise(ts / 60_000, spec.level + 200);
    it *= 1 + 0.03 * smoothNoise(ts / 30_000, spec.level + 300);
  }
  return { hvac, lighting, it, plugs, occupancy: occ };
}

function nominalKw(spec: FloorSpec): number {
  // Peak of the baseline profile over a day, with a 15% margin.
  let peak = 0;
  const base = new Date(2026, 0, 12).getTime();
  for (let m = 0; m < 24 * 60; m += 30) {
    const r = rawReading(spec, base + m * 60_000, false, true);
    peak = Math.max(peak, r.hvac + r.lighting + r.it + r.plugs);
  }
  return peak * 1.15;
}
const NOMINAL = FLOORS.map(nominalKw);

function applyAnomaly(spec: FloorSpec, raw: RawReading, ts: number): { raw: RawReading; kind: AnomalyKind | null } {
  const an = anomalyAt(ts);
  if (!an || an.level !== spec.level) return { raw, kind: null };
  const r = { ...raw };
  if (an.kind === "hvac") r.hvac = r.hvac * ANOMALY_FACTOR + 6;
  if (an.kind === "lighting") r.lighting = r.lighting * 2.2 + 5;
  if (an.kind === "it") r.it = r.it * ANOMALY_FACTOR + 6;
  return { raw: r, kind: an.kind };
}

export function floorPowerAt(spec: FloorSpec, ts: number, mode: "actual" | "forecast"): number {
  if (mode === "forecast") {
    const r = rawReading(spec, ts, false);
    return (r.hvac + r.lighting + r.it + r.plugs) * 1.008;
  }
  const { raw } = applyAnomaly(spec, rawReading(spec, ts, true), ts);
  return raw.hvac + raw.lighting + raw.it + raw.plugs;
}

export function readFloor(spec: FloorSpec, ts: number): FloorReading {
  const { raw, kind } = applyAnomaly(spec, rawReading(spec, ts, true), ts);
  const powerKw = raw.hvac + raw.lighting + raw.it + raw.plugs;
  const refKw = NOMINAL[spec.level - 1] ?? 1;
  const occ = raw.occupancy;
  const setpoint = spec.usage === "datacenter" ? 24 : spec.usage === "technical" ? 26.5 : 21.5;
  const temperature =
    setpoint + occ * 1.3 + 0.35 * smoothNoise(ts / 240_000, spec.level + 400) + (kind === "hvac" ? -1.8 : 0);
  const co2 =
    spec.usage === "technical" || spec.usage === "datacenter"
      ? 430 + 25 * smoothNoise(ts / 300_000, spec.level + 500)
      : 420 + occ * 680 + 40 * smoothNoise(ts / 300_000, spec.level + 500);
  const offline = hash(Math.floor(ts / 600_000) + spec.level * 13) < 0.25 ? 1 : 0;
  return {
    level: spec.level,
    powerKw,
    refKw,
    load: powerKw / refKw,
    temperature,
    occupancy: occ,
    people: Math.round((occ * spec.area) / 11),
    co2,
    hvac: raw.hvac,
    lighting: raw.lighting,
    it: raw.it,
    plugs: raw.plugs,
    anomaly: kind,
    sensorsOnline: spec.sensors - offline,
  };
}

export function buildingPowerAt(ts: number, mode: "actual" | "forecast"): number {
  let s = 0;
  for (const f of FLOORS) s += floorPowerAt(f, ts, mode);
  return s;
}

export interface SeriesPoint {
  t: number;
  label: string;
  actual?: number | undefined;
  forecast: number;
  band: [number, number];
}

const STEP = 30 * 60_000;

/** 24h of history (actual + model) and 24h of forecast with a widening confidence band. */
export function computeSeries(now: number, level: number | null): SeriesPoint[] {
  const spec = level ? FLOORS[level - 1] : undefined;
  const power = (ts: number, mode: "actual" | "forecast") =>
    spec ? floorPowerAt(spec, ts, mode) : buildingPowerAt(ts, mode);
  const start = Math.floor(now / STEP) * STEP - 24 * 3_600_000;
  const out: SeriesPoint[] = [];
  for (let i = 0; i <= 96; i++) {
    const t = start + i * STEP;
    const fc = power(t, "forecast");
    const horizon = Math.max(0, (t - now) / 3_600_000);
    const spread = 0.035 + horizon * 0.004;
    const d = new Date(t);
    out.push({
      t,
      label: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      actual: t <= now ? power(t, "actual") : undefined,
      forecast: fc,
      band: [fc * (1 - spread), fc * (1 + spread)],
    });
  }
  return out;
}

function integrateKwh(from: number, to: number, mode: "actual" | "forecast"): number {
  const step = 15 * 60_000;
  let kwh = 0;
  for (let t = from; t < to; t += step) {
    const dt = Math.min(step, to - t);
    kwh += buildingPowerAt(t + dt / 2, mode) * (dt / 3_600_000);
  }
  return kwh;
}

function mapeOver(now: number): number {
  let err = 0, n = 0;
  for (let t = now - 24 * 3_600_000; t < now; t += 60 * 60_000) {
    const a = buildingPowerAt(t, "actual");
    const f = buildingPowerAt(t, "forecast");
    err += Math.abs(a - f) / a;
    n++;
  }
  return (err / n) * 100;
}

let cache: { hour: number; mape: number; next24: number } | null = null;

export function computeSnapshot(ts: number, jitter = 0): Snapshot {
  const floors = FLOORS.map((f) => {
    const r = readFloor(f, ts);
    if (jitter) {
      const j = 1 + jitter;
      r.powerKw *= j;
      r.load *= j;
    }
    return r;
  });
  const totalKw = floors.reduce((a, f) => a + f.powerKw, 0);
  const forecastKw = buildingPowerAt(ts, "forecast");
  const midnight = new Date(ts);
  midnight.setHours(0, 0, 0, 0);
  const energyTodayKwh = integrateKwh(midnight.getTime(), ts, "actual");

  const hourKey = Math.floor(ts / 600_000);
  if (!cache || cache.hour !== hourKey) {
    cache = { hour: hourKey, mape: mapeOver(ts), next24: integrateKwh(ts, ts + 24 * 3_600_000, "forecast") };
  }
  const breakdown = floors.reduce(
    (a, f) => ({ hvac: a.hvac + f.hvac, lighting: a.lighting + f.lighting, it: a.it + f.it, plugs: a.plugs + f.plugs }),
    { hvac: 0, lighting: 0, it: 0, plugs: 0 },
  );

  const alerts: Alert[] = [];
  for (let k = 0; k < 12 && alerts.length < 5; k++) {
    const an = anomalyAt(ts - k * ANOMALY_BUCKET_MS);
    if (an) alerts.push({ id: an.start, level: an.level, kind: an.kind, start: an.start, active: k === 0 });
  }

  const dailyAvgKw = cache.next24 / 24;
  const intensity = (dailyAvgKw * 24 * 365) / TOTAL_AREA;
  const deviation = totalKw / forecastKw - 1;
  const efficiency = clamp(96 - Math.max(0, deviation) * 160 - floors.filter((f) => f.anomaly).length * 4, 0, 100);

  return {
    t: ts,
    floors,
    totalKw,
    forecastKw,
    energyTodayKwh,
    forecastNext24Kwh: cache.next24,
    co2TodayKg: energyTodayKwh * GRID_CO2_KG_PER_KWH,
    costTodayEur: energyTodayKwh * PRICE_EUR_PER_KWH,
    intensity,
    efficiency,
    mape: cache.mape,
    breakdown,
    alerts,
    outdoorTemp: outdoorTemp(ts),
  };
}

/** Normalised 0..1 value of a metric for the heatmap. */
export function metricValue(r: FloorReading, metric: Metric): number {
  switch (metric) {
    case "energy":
      return clamp((r.load - 0.3) / 0.85, 0, 1);
    case "temperature":
      return clamp((r.temperature - 18) / 10, 0, 1);
    case "occupancy":
      return clamp(r.occupancy, 0, 1);
    case "co2":
      return clamp((r.co2 - 400) / 1000, 0, 1);
  }
}

export const METRIC_META: Record<Metric, { label: string; unit: string; min: string; max: string }> = {
  energy: { label: "Énergie", unit: "% charge", min: "30 %", max: "115 %" },
  temperature: { label: "Température", unit: "°C", min: "18 °C", max: "28 °C" },
  occupancy: { label: "Occupation", unit: "%", min: "0 %", max: "100 %" },
  co2: { label: "CO₂", unit: "ppm", min: "400", max: "1 400" },
};
