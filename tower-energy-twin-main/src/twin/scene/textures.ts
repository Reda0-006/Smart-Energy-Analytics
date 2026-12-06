import * as THREE from "three";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function finish(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

function speckle(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, r: () => number) {
  for (let i = 0; i < n; i++) {
    const v = Math.floor(r() * 255);
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

/** Ground: 1280 m square, city blocks of 60 m with 20 m streets, central plaza. */
export const GROUND_SIZE = 1280;
export function makeGroundTexture() {
  const S = 2048;
  const [c, ctx] = canvas(S, S);
  const r = rng(42);
  const m = (x: number) => ((x + GROUND_SIZE / 2) / GROUND_SIZE) * S;
  const k = S / GROUND_SIZE;
  ctx.fillStyle = "#34373b";
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, S, S, 60000, 0.18, r);

  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
      const cx = i * 80, cz = j * 80;
      // sidewalk
      ctx.fillStyle = "#8d8a84";
      ctx.fillRect(m(cx - 31), m(cz - 31), 62 * k, 62 * k);
      const grass = r() < 0.22;
      ctx.fillStyle = grass ? "#4f5e3f" : r() < 0.5 ? "#6e6b66" : "#77736c";
      ctx.fillRect(m(cx - 28), m(cz - 28), 56 * k, 56 * k);
    }
  }
  // lane markings
  ctx.strokeStyle = "rgba(235,232,220,0.55)";
  ctx.lineWidth = 0.35 * k;
  ctx.setLineDash([3 * k, 4 * k]);
  for (let i = -8; i <= 8; i++) {
    const p = m(i * 80 + 40);
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, S);
    ctx.moveTo(0, p);
    ctx.lineTo(S, p);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  // central plaza
  const p0 = m(-111), size = 222 * k;
  ctx.fillStyle = "#8f8a82";
  ctx.fillRect(p0, p0, size, size);
  ctx.fillStyle = "#b3aea4";
  ctx.fillRect(m(-108), m(-108), 216 * k, 216 * k);
  ctx.strokeStyle = "rgba(90,86,80,0.35)";
  ctx.lineWidth = 1;
  for (let x = -108; x <= 108; x += 3) {
    ctx.beginPath();
    ctx.moveTo(m(x), m(-108));
    ctx.lineTo(m(x), m(108));
    ctx.moveTo(m(-108), m(x));
    ctx.lineTo(m(108), m(x));
    ctx.stroke();
  }
  // lawns
  ctx.fillStyle = "#56683f";
  for (const [x, z, w, d] of [
    [-100, -100, 34, 60],
    [66, -100, 34, 60],
    [-100, 45, 34, 55],
    [66, 45, 34, 55],
  ] as const) {
    ctx.fillRect(m(x), m(z), w * k, d * k);
  }
  // entrance forecourt
  ctx.fillStyle = "#c4bfb4";
  ctx.fillRect(m(-16), m(20), 32 * k, 88 * k);
  speckle(ctx, S, S, 20000, 0.08, r);
  return finish(c);
}

/** Curtain-wall panels with subtle per-pane tint variation. */
export function makeGlassTexture() {
  const [c, ctx] = canvas(1024, 64);
  const r = rng(7);
  const cols = 22;
  for (let i = 0; i < cols; i++) {
    const v = 200 + Math.floor(r() * 45);
    ctx.fillStyle = `rgb(${v - 8},${v},${v + 10})`;
    ctx.fillRect((i / cols) * 1024, 0, 1024 / cols, 64);
  }
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(0, 0, 1024, 3);
  return finish(c);
}

/** Interior seen through glass: ceiling light strip, desks band, structural columns. */
export function makeInteriorTexture() {
  const [c, ctx] = canvas(512, 128);
  const r = rng(11);
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.14, "#f2f2f2");
  g.addColorStop(0.18, "#9a9a9a");
  g.addColorStop(0.7, "#7c7c7c");
  g.addColorStop(1, "#4a4a4a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(x + 4, 6, 14, 5);
  }
  for (let x = 0; x < 512; x += 10) {
    const h = 20 + r() * 14;
    ctx.fillStyle = `rgba(40,40,40,${0.25 + r() * 0.3})`;
    ctx.fillRect(x, 128 - 30 - h * 0.3, 6 + r() * 4, h * 0.5);
  }
  for (let x = 0; x < 512; x += 128) {
    ctx.fillStyle = "rgba(30,30,30,0.6)";
    ctx.fillRect(x, 0, 8, 128);
  }
  return finish(c);
}

/** City facade: window grid, 8x8 tiles = 32 m x 28 m. */
export const FACADE_TILE = { w: 32, h: 28 };
export function makeFacadeTexture() {
  const [c, ctx] = canvas(512, 512);
  const r = rng(99);
  ctx.fillStyle = "#cfcbc4";
  ctx.fillRect(0, 0, 512, 512);
  speckle(ctx, 512, 512, 6000, 0.15, r);
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const v = 40 + Math.floor(r() * 50);
      const lit = r() < 0.12;
      ctx.fillStyle = lit ? `rgb(${170 + v},${150 + v},${110 + v})` : `rgb(${v * 0.7},${v * 0.8},${v})`;
      ctx.fillRect(i * 64 + 8, j * 64 + 14, 48, 40);
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(i * 64 + 8, j * 64 + 14, 48, 6);
    }
  }
  return finish(c, true, true);
}
