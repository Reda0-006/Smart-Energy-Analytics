import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fx } from "../store";
import { FACADE_TILE, GROUND_SIZE, makeFacadeTexture, makeGroundTexture } from "./textures";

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

function buildCity() {
  const r = rng(2026);
  const geos: THREE.BufferGeometry[] = [];
  const tints = ["#ece8e1", "#d9d4cc", "#c9ced3", "#e3dccf", "#b8bec4", "#d2cabd"];
  for (let i = -7; i <= 7; i++) {
    for (let j = -7; j <= 7; j++) {
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) continue;
      const cx = i * 80, cz = j * 80;
      const dist = Math.hypot(cx, cz);
      const lots = r() < 0.45 ? 1 : r() < 0.6 ? 2 : 4;
      const sub = lots === 1 ? [[0, 0, 52, 52]] : lots === 2 ? [[-13, 0, 24, 50], [13, 0, 24, 50]] : [[-13, -13, 24, 24], [13, -13, 24, 24], [-13, 13, 24, 24], [13, 13, 24, 24]];
      for (const [ox, oz, bw, bd] of sub as number[][]) {
        if (r() < 0.12) continue;
        const w = bw! * (0.75 + r() * 0.25);
        const d = bd! * (0.75 + r() * 0.25);
        const tall = r() < Math.max(0.05, 0.3 - dist / 2500);
        const h = tall ? 45 + r() * 50 : 12 + r() * 26;
        const g = new THREE.BoxGeometry(w, h, d);
        // UVs in world metres so windows tile correctly
        const uv = g.attributes["uv"] as THREE.BufferAttribute;
        for (let f = 0; f < 6; f++) {
          const span = f < 2 ? d : w;
          for (let v = 0; v < 4; v++) {
            const idx = f * 4 + v;
            if (f === 2 || f === 3) uv.setXY(idx, 0.002, 0.002);
            else uv.setXY(idx, (uv.getX(idx) * span) / FACADE_TILE.w, (uv.getY(idx) * h) / FACADE_TILE.h);
          }
        }
        g.translate(cx + ox!, h / 2, cz + oz!);
        const c = new THREE.Color(tints[Math.floor(r() * tints.length)]!);
        const cols = new Float32Array(g.attributes["position"]!.count * 3);
        for (let k = 0; k < cols.length; k += 3) { cols[k] = c.r; cols[k + 1] = c.g; cols[k + 2] = c.b; }
        g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
        geos.push(g);
      }
    }
  }
  const merged = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  return merged;
}

function buildTrees() {
  const pts: [number, number, number][] = [];
  const r = rng(5);
  for (let x = -100; x <= 100; x += 11) {
    for (const z of [-104, 104]) pts.push([x + r() * 2, z, 0.8 + r() * 0.5]);
  }
  for (let z = -90; z <= 90; z += 11) {
    for (const x of [-104, 104]) pts.push([x, z + r() * 2, 0.8 + r() * 0.5]);
  }
  for (let z = 34; z <= 100; z += 12) for (const x of [-20, 20]) pts.push([x, z, 0.9 + r() * 0.3]);
  return pts;
}

export function City() {
  const groundTex = useMemo(() => makeGroundTexture(), []);
  const facadeTex = useMemo(() => makeFacadeTexture(), []);
  const city = useMemo(buildCity, []);
  const trees = useMemo(buildTrees, []);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const cityMat = useRef<THREE.MeshStandardMaterial>(null);
  const groundMat = useRef<THREE.MeshStandardMaterial>(null);

  useEffect(() => () => { groundTex.dispose(); facadeTex.dispose(); city.dispose(); }, [groundTex, facadeTex, city]);

  useEffect(() => {
    const o = new THREE.Object3D();
    trees.forEach(([x, z, s], i) => {
      o.position.set(x, 1.6 * s, z);
      o.scale.set(s, s, s);
      o.updateMatrix();
      trunks.current?.setMatrixAt(i, o.matrix);
      o.position.set(x, 5.2 * s, z);
      o.scale.set(s * 1.1, s * 1.25, s * 1.1);
      o.updateMatrix();
      crowns.current?.setMatrixAt(i, o.matrix);
    });
    if (trunks.current) trunks.current.instanceMatrix.needsUpdate = true;
    if (crowns.current) crowns.current.instanceMatrix.needsUpdate = true;
  }, [trees]);

  const day = useMemo(() => new THREE.Color("#ffffff"), []);
  const night = useMemo(() => new THREE.Color("#3a4652"), []);
  useFrame(() => {
    const m = fx.mix;
    cityMat.current?.color.lerpColors(day, night, m * 0.85);
    groundMat.current?.color.lerpColors(day, night, m * 0.7);
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow raycast={() => null}>
        <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
        <meshStandardMaterial ref={groundMat} map={groundTex} roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} raycast={() => null}>
        <planeGeometry args={[9000, 9000]} />
        <meshStandardMaterial color="#5a5c5e" roughness={1} />
      </mesh>
      <mesh geometry={city} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial ref={cityMat} map={facadeTex} vertexColors roughness={0.75} metalness={0.05} />
      </mesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, trees.length]} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.18, 0.25, 3.2, 6]} />
        <meshStandardMaterial color="#4b3a2c" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, trees.length]} castShadow raycast={() => null}>
        <icosahedronGeometry args={[2.6, 1]} />
        <meshStandardMaterial color="#3d5530" roughness={0.9} flatShading />
      </instancedMesh>
    </group>
  );
}
