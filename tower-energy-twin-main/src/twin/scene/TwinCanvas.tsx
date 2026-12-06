import { memo, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls, Sky } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { FLOORS, FLOOR_H } from "../sim/building";
import { fx, getTwin, useTwin } from "../store";
import { Tower } from "./Tower";
import { City } from "./City";
import { TwinOverlay } from "./TwinOverlay";

const SUN = new THREE.Vector3(-0.55, 0.42, 0.72).normalize();
const DAY_FOG = new THREE.Color("#c4cfd8");
const NIGHT_FOG = new THREE.Color("#0f161d");
const HOME_Y = 78;

function Atmosphere() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const dome = useRef<THREE.MeshBasicMaterial>(null);
  const scene = useThree((s) => s.scene);
  const target = useTwin((s) => s.mix);

  useFrame((_, dt) => {
    const d = Math.min(dt, 0.05);
    fx.mix += (target - fx.mix) * (1 - Math.exp(-6 * d));
    const m = fx.mix;
    if (sun.current) sun.current.intensity = 3.2 - 2.3 * m;
    if (hemi.current) hemi.current.intensity = 0.9 - 0.45 * m;
    if (dome.current) dome.current.opacity = 0.9 * m;
    if (scene.fog instanceof THREE.Fog) scene.fog.color.lerpColors(DAY_FOG, NIGHT_FOG, m);
  });

  return (
    <>
      <fog attach="fog" args={["#c4cfd8", 380, 1500]} />
      <hemisphereLight ref={hemi} args={["#dfe9f3", "#5b5650", 0.9]} />
      <directionalLight
        ref={sun}
        position={SUN.clone().multiplyScalar(320).toArray()}
        intensity={3}
        color="#fff3e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-left={-170}
        shadow-camera-right={170}
        shadow-camera-top={170}
        shadow-camera-bottom={-170}
        shadow-camera-near={10}
        shadow-camera-far={900}
      />
      <Sky distance={4500} sunPosition={SUN.toArray()} turbidity={5} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.85} />
      <mesh renderOrder={-1} raycast={() => null}>
        <sphereGeometry args={[3500, 32, 16]} />
        <meshBasicMaterial ref={dome} color="#0b1117" side={THREE.BackSide} transparent opacity={0} depthWrite={false} fog={false} />
      </mesh>
      <Environment resolution={256} frames={1}>
        <Sky distance={450} sunPosition={SUN.toArray()} turbidity={5} rayleigh={1.2} />
        <Lightformer form="rect" intensity={0.6} color="#6b6d70" position={[0, -40, 0]} rotation-x={Math.PI / 2} scale={[300, 300, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#ffffff" position={[-60, 40, 80]} scale={[60, 30, 1]} />
      </Environment>
    </>
  );
}

function CameraRig() {
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const camera = useThree((s) => s.camera);
  const selected = useTwin((s) => s.selected);
  const focusUntil = useRef(0);
  useEffect(() => {
    focusUntil.current = performance.now() + 1600;
  }, [selected]);

  const offset = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    if (!controls) return;
    const d = Math.min(dt, 0.05);
    const sel = getTwin().selected;
    const f = sel ? FLOORS[sel - 1] : undefined;
    const desiredY = f ? f.y0 + FLOOR_H / 2 : HOME_Y;
    const k = 1 - Math.exp(-3.5 * d);
    const dy = (desiredY - controls.target.y) * k;
    controls.target.y += dy;
    camera.position.y += dy;
    if (performance.now() < focusUntil.current) {
      offset.copy(camera.position).sub(controls.target);
      const len = offset.length();
      const want = f ? 130 : 340;
      offset.setLength(len + (want - len) * k);
      camera.position.copy(controls.target).add(offset);
    }
  });
  return null;
}

function ReadySignal({ onReady }: { onReady: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    frames.current++;
    if (frames.current === 3) onReady();
  });
  return null;
}

function Controls() {
  const autoRotate = useTwin((s) => s.autoRotate);
  return (
    <OrbitControls
      makeDefault
      target={[0, HOME_Y, 0]}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      minDistance={45}
      maxDistance={520}
      minPolarAngle={0.15}
      maxPolarAngle={Math.PI / 2 - 0.04}
      autoRotate={autoRotate}
      autoRotateSpeed={0.35}
    />
  );
}

export const TwinCanvas = memo(function TwinCanvas() {
  const wrap = useRef<HTMLDivElement>(null);
  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ position: [215, 150, 245], fov: 38, near: 1, far: 9000 }}
        gl={{ antialias: false, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.0;
        }}
      >
        <Atmosphere />
        <City />
        <Tower />
        <TwinOverlay />
        <Controls />
        <CameraRig />
        <ReadySignal onReady={() => wrap.current?.setAttribute("data-scene-ready", "true")} />
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.92} luminanceSmoothing={0.15} />
          <Vignette eskil={false} offset={0.25} darkness={0.55} />
        </EffectComposer>
      </Canvas>
    </div>
  );
});
