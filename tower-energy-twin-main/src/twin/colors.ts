// Heatmap scale shared by the 3D scene and the UI (data visualisation colors).
const STOPS: [number, [number, number, number]][] = [
  [0, [0.1, 0.55, 0.62]],
  [0.3, [0.25, 0.72, 0.45]],
  [0.55, [0.95, 0.8, 0.25]],
  [0.78, [0.97, 0.48, 0.16]],
  [1, [0.88, 0.16, 0.16]],
];

export function heatRgb(v: number): [number, number, number] {
  const x = Math.min(1, Math.max(0, v));
  for (let i = 1; i < STOPS.length; i++) {
    const [p1, c1] = STOPS[i]!;
    const [p0, c0] = STOPS[i - 1]!;
    if (x <= p1) {
      const t = (x - p0) / (p1 - p0);
      return [c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t];
    }
  }
  return STOPS[STOPS.length - 1]![1];
}

export function heatCss(v: number, alpha = 1): string {
  const [r, g, b] = heatRgb(v);
  return `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${alpha})`;
}

export const HEAT_GRADIENT_CSS = `linear-gradient(90deg, ${[0, 0.3, 0.55, 0.78, 1].map((p) => heatCss(p)).join(", ")})`;
