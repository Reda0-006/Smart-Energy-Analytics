import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { FLOORS, FLOOR_H, ROOF_Y } from "../sim/building";
import { fx, getTwin, useTwin } from "../store";
import { metricValue } from "../sim/energy";
import { heatCss } from "../colors";

const TWIN = new THREE.Color("#5fd3e6");
const AMBER = new THREE.Color("#ffb648");

function boxEdges(w: number, h: number, d: number, y: number, out: number[]) {
  const x = w / 2, z = d / 2, y0 = y, y1 = y + h;
  const c = [
    [-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z],
    [-x, y1, -z], [x, y1, -z], [x, y1, z], [-x, y1, z],
  ];
  const e = [0, 1, 1, 2, 2, 3, 3, 0, 4, 5, 5, 6, 6, 7, 7, 4, 0, 4, 1, 5, 2, 6, 3, 7];
  for (const i of e) out.push(...(c[i] as number[]));
}

export function TwinOverlay() {
  const edgesGeo = useMemo(() => {
    const pts: number[] = [];
    FLOORS.forEach((f) => boxEdges(f.w + 0.9, FLOOR_H, f.d + 0.9, f.y0, pts));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  const edgesMat = useRef<THREE.LineBasicMaterial>(null);
  const scan = useRef<THREE.Group>(null);
  const scanMat = useRef<THREE.MeshBasicMaterial>(null);
  const scanLine = useRef<THREE.LineBasicMaterial>(null);
  const riser = useRef<THREE.LineDashedMaterial>(null);

  const riserGeo = useMemo(() => {
    const g = new THREE.BufferGeometry().setFromPoints(
      [[-3, 3], [3, 3], [-3, -3], [3, -3]].flatMap(([x, z]) => [new THREE.Vector3(x, 0, z), new THREE.Vector3(x, ROOF_Y, z)]),
    );
    return g;
  }, []);

  useFrame(({ clock }) => {
    const m = fx.mix;
    if (edgesMat.current) edgesMat.current.opacity = 0.08 + 0.5 * m;
    const t = clock.elapsedTime;
    if (scan.current) {
      const y = ((Math.sin(t * 0.35) + 1) / 2) * ROOF_Y;
      scan.current.position.y = y;
      const f = FLOORS[Math.min(FLOORS.length - 1, Math.floor(y / FLOOR_H))]!;
      scan.current.scale.set(f.w + 4, 1, f.d + 4);
      scan.current.visible = m > 0.05;
    }
    if (scanMat.current) scanMat.current.opacity = 0.18 * m;
    if (scanLine.current) scanLine.current.opacity = 0.9 * m;
    if (riser.current) {
      riser.current.opacity = (0.45 + 0.35 * Math.sin(t * 2.4)) * m;
    }
  });

  const ringGeo = useMemo(() => {
    const pts: number[] = [];
    boxEdges(1, 0, 1, 0, pts);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts.slice(0, 24), 3));
    return g;
  }, []);

  return (
    <group>
      <lineSegments geometry={edgesGeo} raycast={() => null} renderOrder={3}>
        <lineBasicMaterial ref={edgesMat} color={TWIN} transparent depthWrite={false} />
      </lineSegments>
      <group ref={scan}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={4}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial ref={scanMat} color={TWIN} transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={ringGeo} raycast={() => null}>
          <lineBasicMaterial ref={scanLine} color={TWIN} transparent depthWrite={false} toneMapped={false} />
        </lineSegments>
      </group>
      <lineSegments
        geometry={riserGeo}
        raycast={() => null}
        onUpdate={(l: THREE.LineSegments) => l.computeLineDistances()}
      >
        <lineDashedMaterial ref={riser} color={AMBER} dashSize={2.5} gapSize={3} transparent depthWrite={false} toneMapped={false} />
      </lineSegments>
      <FloorHighlight />
    </group>
  );
}

function FloorHighlight() {
  const selected = useTwin((s) => s.selected);
  const hovered = useTwin((s) => s.hovered);
  const reading = useTwin((s) => (s.selected ? s.snapshot.floors[s.selected - 1] : undefined));
  const metric = useTwin((s) => s.metric);
  const sensors = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!sensors.current) return;
    sensors.current.children.forEach((c, i) => {
      const s = 1 + 0.35 * Math.sin(clock.elapsedTime * 3 + i);
      c.scale.setScalar(s);
    });
  });

  const hov = hovered && hovered !== selected ? FLOORS[hovered - 1] : undefined;
  const sel = selected ? FLOORS[selected - 1] : undefined;

  const sensorPts = useMemo(() => {
    if (!sel) return [];
    const out: [number, number, number][] = [];
    const nx = 4, nz = 3;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++)
        out.push([(-0.5 + (i + 0.5) / nx) * (sel.w - 4), sel.y0 + FLOOR_H - 0.5, (-0.5 + (j + 0.5) / nz) * (sel.d - 4)]);
    return out;
  }, [sel]);

  return (
    <group>
      {hov && (
        <mesh position={[0, hov.y0 + FLOOR_H / 2, 0]} raycast={() => null} renderOrder={5}>
          <boxGeometry args={[hov.w + 1.4, FLOOR_H, hov.d + 1.4]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.08} depthWrite={false} />
        </mesh>
      )}
      {sel && (
        <group>
          <mesh position={[0, sel.y0 + FLOOR_H / 2, 0]} raycast={() => null} renderOrder={5}>
            <boxGeometry args={[sel.w + 1.6, FLOOR_H + 0.2, sel.d + 1.6]} />
            <meshBasicMaterial color={AMBER} transparent opacity={0.16} depthWrite={false} />
          </mesh>
          <lineSegments raycast={() => null} renderOrder={6}>
            <edgesGeometry args={[new THREE.BoxGeometry(sel.w + 1.7, FLOOR_H + 0.3, sel.d + 1.7)]} />
            <lineBasicMaterial color={AMBER} toneMapped={false} />
          </lineSegments>
          <group ref={sensors}>
            {sensorPts.map((p, i) => (
              <mesh key={i} position={p} raycast={() => null}>
                <sphereGeometry args={[0.35, 12, 12]} />
                <meshBasicMaterial color={i === 5 && reading?.anomaly ? "#ff4a3a" : "#7ff0ff"} toneMapped={false} />
              </mesh>
            ))}
          </group>
          {reading && (
            <Html position={[sel.w / 2 + 2, sel.y0 + FLOOR_H / 2, sel.d / 2 + 2]} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
              <div className="twin-tag">
                <span className="twin-tag-dot" style={{ background: heatCss(metricValue(reading, metric)) }} />
                <span className="font-mono text-[11px] text-muted-foreground">N{String(sel.level).padStart(2, "0")}</span>
                <span className="font-mono text-sm font-semibold text-foreground">{reading.powerKw.toFixed(1)} kW</span>
                {reading.anomaly && <span className="text-[10px] font-semibold uppercase tracking-wider text-destructive">Alerte</span>}
              </div>
            </Html>
          )}
        </group>
      )}
    </group>
  );
}
