import { useSyncExternalStore } from "react";
import { computeSnapshot, type Metric, type Snapshot, type AnomalyKind } from "./sim/energy";
import { api, type AnomalyItem, type KpiOverview, type WeatherInfo } from "./api";

export type AppTab = "twin" | "ml" | "streaming" | "meters" | "rgpd";

export interface TwinState {
  activeTab: AppTab;
  snapshot: Snapshot;
  history: number[]; // recent total kW samples
  selected: number | null;
  hovered: number | null;
  metric: Metric;
  mix: number; // 0 = réel, 1 = jumeau numérique
  autoRotate: boolean;
  backendConnected: boolean;
  backendKpis: KpiOverview | null;
  backendAnomalies: AnomalyItem[];
  weather: WeatherInfo | null;
}

const first = computeSnapshot(Date.now());
let state: TwinState = {
  activeTab: "twin",
  snapshot: first,
  history: [first.totalKw],
  selected: null,
  hovered: null,
  metric: "energy",
  mix: 0.55,
  autoRotate: true,
  backendConnected: false,
  backendKpis: null,
  backendAnomalies: [],
  weather: null,
};

/** Animated values read every frame by the 3D scene (no React re-render). */
export const fx = { mix: state.mix };

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function getTwin(): TwinState {
  return state;
}

export function setTwin(patch: Partial<TwinState> | ((s: TwinState) => Partial<TwinState>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function useTwin<T>(selector: (s: TwinState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(state),
    () => selector(state),
  );
}

export async function tick() {
  const snap = computeSnapshot(Date.now(), (Math.random() - 0.5) * 0.01);
  let isConnected = false;
  let nextKpis = state.backendKpis;
  let nextAnomalies = state.backendAnomalies;
  let nextWeather = state.weather;

  try {
    const [kpiRes, anomRes, weatherRes] = await Promise.allSettled([
      api.getKpis(),
      api.getAnomalies(),
      api.getWeather(),
    ]);

    if (kpiRes.status === "fulfilled") {
      isConnected = true;
      nextKpis = kpiRes.value;
      if (nextKpis.total_grid_power_kw) {
        snap.totalKw = Math.round(nextKpis.total_grid_power_kw / 10);
      }
    }

    if (weatherRes.status === "fulfilled") {
      nextWeather = weatherRes.value;
      if (typeof nextWeather.temperature_c === "number") {
        snap.outdoorTemp = nextWeather.temperature_c;
      }
    }

    if (anomRes.status === "fulfilled" && Array.isArray(anomRes.value)) {
      isConnected = true;
      nextAnomalies = anomRes.value;
      nextAnomalies
        .filter((a) => a.status === "ACTIVE")
        .forEach((a) => {
          const match = a.client_id ? a.client_id.match(/MT_(\d+)/) : null;
          const floorLvl = match?.[1] ? ((parseInt(match[1], 10) - 1) % 36) + 1 : 6;
          const floorRef = snap.floors[floorLvl - 1];
          if (floorRef) {
            floorRef.anomaly = (a.anomaly_type.includes("BLACKOUT") ? "lighting" : "hvac") as AnomalyKind;
            floorRef.powerKw = a.consumption_kw || floorRef.powerKw * 1.9;
            floorRef.load = 1.8;
          }
        });
    }
  } catch {
    isConnected = false;
  }

  setTwin((s) => ({
    snapshot: snap,
    history: [...s.history, snap.totalKw].slice(-60),
    backendConnected: isConnected,
    backendKpis: nextKpis,
    backendAnomalies: nextAnomalies,
    weather: nextWeather,
  }));
}
