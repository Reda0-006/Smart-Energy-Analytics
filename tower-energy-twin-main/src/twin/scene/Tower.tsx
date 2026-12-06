import { useEffect, useMemo, useRef } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";
import { FLOORS, FLOOR_H, ROOF_Y, SECTIONS } from "../sim/building";
import { metricValue } from "../sim/energy";
import { heatRgb } from "../colors";
import { fx, getTwin, setTwin } from "../store";
import { makeGlassTexture, makeInteriorTexture } from "./textures";

const N = FLOORS.length;
const SPANDREL = 0.95;
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const tmp = new THREE.Object3D();

function setInstances(mesh: THREE.InstancedMesh | null, items: { p: [number, number, number]; s: [number, number, number] }[]) {
  if (!mesh) return;
  items.forEach((it, i) => {
    tmp.position.set(...it.p);
    tmp.scale.set(...it.s);
    tmp.rotation.set(0, 0, 0);
    tmp.updateMatrix();
    mesh.setMatrixAt(i, tmp.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

const glassY = (y0: number) => y0 + SPANDREL + (FLOOR_H - SPANDREL) / 2;

function finsLayout() {
  const out: { p: [number, number, number]; s: [number, number, number] }[] = [];
  SECTIONS.forEach((s, si) => {
    const yb = (s.from - 1) * FLOOR_H;
    const extra = si === SECTIONS.length - 1 ? 7.5 : 0;
    const h = (s.to - s.from + 1) * FLOOR_H + extra;
    const y = yb + h / 2;
    const step = si === 0 ? 3 : 2.4;
    const depth = 0.38;
    for (let x = -s.w / 2; x <= s.w / 2 + 0.01; x += step) {
      out.push({ p: [x, y, s.d / 2 + depth / 2], s: [0.1, h, depth] });
      out.push({ p: [x, y, -s.d / 2 - depth / 2], s: [0.1, h, depth] });
    }
    for (let z = -s.d / 2 + step; z <= s.d / 2 - step + 0.01; z += step) {
      out.push({ p: [s.w / 2 + depth / 2, y, z], s: [depth, h, 0.1] });
      out.push({ p: [-s.w / 2 - depth / 2, y, z], s: [depth, h, 0.1] });
    }
    for (const [cx, cz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      out.push({ p: [(cx * s.w) / 2, y, (cz * s.d) / 2], s: [0.9, h, 0.9] });
    }
  });
  return out;
}

export function Tower() {
  const slabs = useRef<THREE.InstancedMesh>(null);
  const glass = useRef<THREE.InstancedMesh>(null);
  const interior = useRef<THREE.InstancedMesh>(null);
  const pick = useRef<THREE.InstancedMesh>(null);
  const fins = useRef<THREE.InstancedMesh>(null);
  const glassMat = useRef<THREE.MeshPhysicalMaterial>(null);

  const glassTex = useMemo(() => makeGlassTexture(), []);
  const interiorTex = useMemo(() => makeInteriorTexture(), []);
  const finItems = useMemo(finsLayout, []);
  useEffect(() => () => { glassTex.dispose(); interiorTex.dispose(); }, [glassTex, interiorTex]);

  useEffect(() => {
    setInstances(slabs.current, FLOORS.map((f) => ({ p: [0, f.y0 + SPANDREL / 2, 0], s: [f.w + 0.5, SPANDREL, f.d + 0.5] })));
    setInstances(glass.current, FLOORS.map((f) => ({ p: [0, glassY(f.y0), 0], s: [f.w, FLOOR_H - SPANDREL, f.d] })));
    setInstances(interior.current, FLOORS.map((f) => ({ p: [0, glassY(f.y0), 0], s: [f.w - 1.4, FLOOR_H - SPANDREL - 0.1, f.d - 1.4] })));
    setInstances(pick.current, FLOORS.map((f) => ({ p: [0, f.y0 + FLOOR_H / 2, 0], s: [f.w + 1.2, FLOOR_H, f.d + 1.2] })));
    setInstances(fins.current, finItems);
    const im = interior.current;
    if (im) {
      for (let i = 0; i < N; i++) im.setColorAt(i, new THREE.Color(1, 1, 1));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }, [finItems]);

  const col = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    const im = interior.current;
    if (!im) return;
    const { snapshot, metric, selected, hovered } = getTwin();
    const m = fx.mix;
    const hm = Math.sqrt(m); // heatmap takes over faster than the glass fades
    for (let i = 0; i < N; i++) {
      const r = snapshot.floors[i];
      if (!r) continue;
      const [hr, hg, hb] = heatRgb(metricValue(r, metric));
      // "Réel": warm office light dimmed by occupancy; "Jumeau": heatmap glow
      const lit = 0.18 + 0.32 * r.occupancy;
      const realR = lit * 1.0, realG = lit * 0.93, realB = lit * 0.8;
      let k = 1.0 + 0.9 * m;
      if (selected === i + 1) k *= 1.5;
      else if (hovered === i + 1) k *= 1.25;
      else if (selected !== null) k *= 1 - 0.45 * m;
      col.setRGB(
        (realR + (hr - realR) * hm) * k,
        (realG + (hg - realG) * hm) * k,
        (realB + (hb - realB) * hm) * k,
      );
      im.setColorAt(i, col);
    }
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    if (glassMat.current) {
      glassMat.current.opacity = 0.82 - 0.68 * m;
      glassMat.current.envMapIntensity = 1.6 - 0.9 * m;
    }
  });

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const lvl = e.instanceId + 1;
    if (getTwin().hovered !== lvl) setTwin({ hovered: lvl });
    document.body.style.cursor = "pointer";
  };
  const onOut = () => {
    setTwin({ hovered: null });
    document.body.style.cursor = "";
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.instanceId === undefined) return;
    const lvl = e.instanceId + 1;
    setTwin((s) => ({ selected: s.selected === lvl ? null : lvl, autoRotate: false }));
  };

  return (
    <group>
      <instancedMesh ref={slabs} args={[unitBox, undefined, N]} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#2a3036" metalness={0.75} roughness={0.32} />
      </instancedMesh>
      <instancedMesh ref={interior} args={[unitBox, undefined, N]} raycast={() => null}>
        <meshBasicMaterial map={interiorTex} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={glass} args={[unitBox, undefined, N]} castShadow raycast={() => null} renderOrder={2}>
        <meshPhysicalMaterial
          ref={glassMat}
          map={glassTex}
          color="#7d97ab"
          metalness={0.55}
          roughness={0.06}
          clearcoat={1}
          clearcoatRoughness={0.05}
          transparent
          opacity={0.6}
          depthWrite={false}
          envMapIntensity={1.2}
        />
      </instancedMesh>
      <instancedMesh ref={fins} args={[unitBox, undefined, finItems.length]} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#7f878f" metalness={0.85} roughness={0.32} />
      </instancedMesh>
      <instancedMesh
        ref={pick}
        args={[unitBox, undefined, N]}
        onPointerMove={onMove}
        onPointerOut={onOut}
        onClick={onClick}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>
      <PodiumDetails />
      <Roof />
    </group>
  );
}

function PodiumDetails() {
  const podiumTop = 3 * FLOOR_H;
  const s = SECTIONS[0];
  const t = SECTIONS[1];
  const hedges = useMemo(() => {
    const out: { p: [number, number, number]; s: [number, number, number] }[] = [];
    const y = podiumTop + 0.5;
    out.push({ p: [0, y, s.d / 2 - 2], s: [s.w - 6, 1, 1.6] });
    out.push({ p: [0, y, -s.d / 2 + 2], s: [s.w - 6, 1, 1.6] });
    out.push({ p: [s.w / 2 - 2, y, 0], s: [1.6, 1, s.d - 6] });
    out.push({ p: [-s.w / 2 + 2, y, 0], s: [1.6, 1, s.d - 6] });
    for (let i = -2; i <= 2; i++) out.push({ p: [i * 8, y, t.d / 2 + 5], s: [4, 1.2, 2.4] });
    return out;
  }, [podiumTop, s, t]);
  const hedgeRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => setInstances(hedgeRef.current, hedges), [hedges]);

  return (
    <group>
      {/* podium roof terrace */}
      <mesh position={[0, podiumTop + 0.15, 0]} receiveShadow raycast={() => null}>
        <boxGeometry args={[s.w + 0.6, 0.3, s.d + 0.6]} />
        <meshStandardMaterial color="#8e8a84" roughness={0.85} />
      </mesh>
      <instancedMesh ref={hedgeRef} args={[unitBox, undefined, hedges.length]} castShadow receiveShadow raycast={() => null}>
        <meshStandardMaterial color="#3f5a33" roughness={0.95} />
      </instancedMesh>
      {/* entrance canopy */}
      <mesh position={[0, 5.4, s.d / 2 + 5]} castShadow receiveShadow raycast={() => null}>
        <boxGeometry args={[26, 0.45, 10]} />
        <meshStandardMaterial color="#d6d8da" metalness={0.6} roughness={0.3} />
      </mesh>
      {[-11, 11].map((x) => (
        <mesh key={x} position={[x, 2.7, s.d / 2 + 9]} castShadow raycast={() => null}>
          <cylinderGeometry args={[0.22, 0.22, 5.4, 16]} />
          <meshStandardMaterial color="#c4c7ca" metalness={0.8} roughness={0.25} />
        </mesh>
      ))}
    </group>
  );
}

function Roof() {
  const top = SECTIONS[2];
  const light = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (light.current) {
      const on = Math.sin(clock.elapsedTime * 3) > 0.4;
      light.current.color.setRGB(on ? 6 : 0.4, on ? 0.2 : 0.02, on ? 0.15 : 0.02);
    }
  });
  const chillers = [-9, -4.5, 0, 4.5, 9];
  return (
    <group position={[0, ROOF_Y, 0]}>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow raycast={() => null}>
        <boxGeometry args={[top.w + 0.6, 0.6, top.d + 0.6]} />
        <meshStandardMaterial color="#5d6166" roughness={0.8} />
      </mesh>
      <mesh position={[0, 3.1, -2]} castShadow receiveShadow raycast={() => null}>
        <boxGeometry args={[14, 5, 8]} />
        <meshStandardMaterial color="#9a9c9e" roughness={0.7} />
      </mesh>
      {chillers.map((x) => (
        <group key={x} position={[x, 1.5, 5.5]}>
          <mesh castShadow raycast={() => null}>
            <boxGeometry args={[3.4, 1.8, 2.6]} />
            <meshStandardMaterial color="#c8cbce" metalness={0.4} roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.92, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <circleGeometry args={[0.95, 24]} />
            <meshStandardMaterial color="#25282b" roughness={0.6} />
          </mesh>
        </group>
      ))}
      {/* spire */}
      <mesh position={[0, 5.6 + 13, -2]} castShadow raycast={() => null}>
        <cylinderGeometry args={[0.12, 0.55, 26, 12]} />
        <meshStandardMaterial color="#d0d3d6" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, 5.6 + 26.2, -2]} raycast={() => null}>
        <sphereGeometry args={[0.35, 12, 12]} />
        <meshBasicMaterial ref={light} toneMapped={false} />
      </mesh>
    </group>
  );
}
