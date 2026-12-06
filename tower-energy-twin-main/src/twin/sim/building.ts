// Pure building model: no React, no three.js.

export type FloorUsage =
  | "lobby"
  | "retail"
  | "conference"
  | "technical"
  | "office"
  | "datacenter"
  | "executive";

export interface FloorSpec {
  level: number;
  name: string;
  usage: FloorUsage;
  w: number;
  d: number;
  area: number;
  y0: number;
  sensors: number;
}

export const FLOOR_H = 3.8;
export const FLOOR_COUNT = 36;
export const BUILDING_NAME = "Tour Orion";

export const SECTIONS = [
  { from: 1, to: 3, w: 54, d: 40 },
  { from: 4, to: 33, w: 34, d: 24 },
  { from: 34, to: 36, w: 30, d: 20 },
] as const;

export const USAGE_LABEL: Record<FloorUsage, string> = {
  lobby: "Hall d'accueil",
  retail: "Commerces",
  conference: "Conférences",
  technical: "Technique",
  office: "Bureaux",
  datacenter: "Salle serveurs",
  executive: "Direction",
};

export function sectionOf(level: number) {
  return SECTIONS.find((s) => level >= s.from && level <= s.to) ?? SECTIONS[1];
}

function usageOf(level: number): { usage: FloorUsage; name: string } {
  if (level === 1) return { usage: "lobby", name: "Hall d'accueil & sécurité" };
  if (level === 2) return { usage: "retail", name: "Commerces & restauration" };
  if (level === 3) return { usage: "conference", name: "Centre de conférences" };
  if (level === 4) return { usage: "technical", name: "Plateau technique CVC" };
  if (level === 18) return { usage: "technical", name: "Étage technique intermédiaire" };
  if (level === 33) return { usage: "datacenter", name: "Salle serveurs Tier III" };
  if (level === 34 || level === 35) return { usage: "executive", name: level === 34 ? "Direction générale" : "Sky lounge & réception" };
  if (level === 36) return { usage: "technical", name: "Toiture technique · groupes froids" };
  return { usage: "office", name: `Bureaux · plateau ${level}` };
}

export const FLOORS: FloorSpec[] = Array.from({ length: FLOOR_COUNT }, (_, i) => {
  const level = i + 1;
  const s = sectionOf(level);
  const { usage, name } = usageOf(level);
  const area = Math.round(s.w * s.d * 0.88);
  return {
    level,
    name,
    usage,
    w: s.w,
    d: s.d,
    area,
    y0: i * FLOOR_H,
    sensors: usage === "datacenter" ? 64 : usage === "technical" ? 48 : Math.round(area / 24),
  };
});

export const TOTAL_AREA = FLOORS.reduce((a, f) => a + f.area, 0);
export const TOTAL_SENSORS = FLOORS.reduce((a, f) => a + f.sensors, 0);
export const ROOF_Y = FLOOR_COUNT * FLOOR_H;
