import {
  memo,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  Component,
  type ReactNode,
} from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as T from "three";
import { avatar, buildRoom, desks } from "./world";
import { colors, type Show } from "./model";

function Camera({ reset, zoom }: { reset: number; zoom: number }) {
  const { camera, size } = useThree();
  const controls = useRef<any>(null);
  useLayoutEffect(() => {
    camera.position.set(8.4, 10.45, 14);
    controls.current?.target.set(0, 1.43, 0);
    camera.lookAt(0, 1.43, 0);
    controls.current?.update();
  }, [reset, camera]);
  useLayoutEffect(() => {
    camera.zoom = Math.min(size.width / 14.2, size.height / 11.25) * zoom;
    camera.updateProjectionMatrix();
  }, [camera, size, zoom, reset]);
  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableZoom={false}
      minPolarAngle={0.56}
      maxPolarAngle={1.26}
      minAzimuthAngle={-0.56}
      maxAzimuthAngle={1.34}
      enableDamping
    />
  );
}
function Room() {
  const room = useMemo(buildRoom, []);
  return <primitive object={room} />;
}
function position(i: number, zone?: string) {
  const [x, z, r] = desks[i];
  return zone === "board"
    ? [-0.57, -2.63, 0.5]
    : zone === "table"
      ? [0.73, 1.71, 0.14]
      : [x, z, r];
}
function Actor({
  portal,
  i,
  name,
  active,
  show,
  idx,
  time,
  labels,
  select,
}: Props & {
  portal: React.RefObject<HTMLDivElement>;
  i: number;
  name: string;
  active: boolean;
}) {
  const { body, head, arms, legs } = useMemo(() => avatar(i), [i]);
  const scene = show.scenes[idx];
  const prior = show.scenes[idx - 1];

  const zone = active ? scene.zone : "desk";
  const [x, z, r] = position(i, zone);
  const [ox, oz] = position(
    i,
    prior?.actor === show.cast[i].id ? prior.zone : "desk",
  );
  const moving = ox !== x || oz !== z;
  const elapsed = time - scene.at;
  const p = moving ? Math.min(1, elapsed / 1.55) : 1;
  const t = p * p * (3 - 2 * p);
  const seated = zone === "desk" && p === 1;
  const talking = active && scene.state === "talking";
  useFrame(({ clock }) => {
    const u = clock.elapsedTime + i * 1.7;
    const stride = p < 1 ? Math.sin(p * 18.85) : 0;
    const wave = talking ? Math.sin(u * 5) : 0;
    body.position.y =
      (seated ? 0.19 : 0) + Math.abs(stride) * 0.072 + 0.009 * Math.sin(u * 2);
    head.rotation.y = 0.145 * Math.sin(u * 0.92) + (talking ? 0.17 : 0);
    head.rotation.x = 0.037 * Math.cos(u * 2.3) + (seated ? 0.036 : 0.006);
    for (let k = 0; k < 2; k++) {
      legs[k].rotation.x = seated ? -1.32 : stride * (k ? -0.52 : 0.52);
      arms[k].rotation.x = seated
        ? -1.04 + 0.074 * Math.sin(u * 6 + k * 2)
        : stride * (k ? 0.5 : -0.5);
      arms[k].rotation.z =
        talking && k === 1 ? 1.98 + wave * 0.3 : (k ? 1 : -1) * 0.15;
    }
  });
  return (
    <group
      position={[ox + (x - ox) * t, 0.08, oz + (z - oz) * t]}
      rotation={[0, r, 0]}
    >
      <primitive
        object={body}
        onClick={(e: any) => {
          e.stopPropagation();
          select(i);
        }}
      />
      {labels && (
        <Html
          portal={portal}
          center
          position={[0, 2.65, 0]}
          zIndexRange={active ? [14, 13] : [9, 3]}
          style={{ pointerEvents: "none" }}
        >
          <div
            className={"actor " + (active ? "active" : "")}
            style={{ "--tone": colors[i] } as React.CSSProperties}
          >
            {active && (
              <div className={"speech bubble" + i}>{scene.speech}</div>
            )}
            <button onClick={() => select(i)}>
              <b />
              {name}
            </button>
          </div>
        </Html>
      )}
    </group>
  );
}
type Props = {
  show: Show;
  idx: number;
  time: number;
  labels: boolean;
  select: (i: number) => void;
  reset: number;
  zoom: number;
};
class Fallback extends Component<
  { children: ReactNode; fallback: ReactNode },
  { fail: boolean }
> {
  state = { fail: false };
  static getDerivedStateFromError() {
    return { fail: true };
  }
  render() {
    return this.state.fail ? this.props.fallback : this.props.children;
  }
}
export const Office = memo(function Office(p: Props) {
  const portal = useRef<HTMLDivElement>(null!);
  const [gpu] = useState(
    () => !!document.createElement("canvas").getContext("webgl2"),
  );
  const scene = p.show.scenes[p.idx];
  const backup = (
    <div className="simple">
      <strong>2D モード · WebGL 2 が無効です</strong>
      {p.show.cast.map((a, i) => (
        <button
          key={a.id}
          onClick={() => p.select(i)}
          style={{ borderColor: colors[i] }}
        >
          {a.name}
          <br />
          {a.id === scene.actor ? scene.speech : "待機"}
        </button>
      ))}
    </div>
  );
  if (!gpu) return backup;
  return (
    <Fallback fallback={backup}>
      <div ref={portal} className="overlay" />
      <Canvas
        orthographic
        camera={{ position: [8.4, 10.45, 14], near: 0.1, far: 80 }}
        shadows="soft"
        gl={{ alpha: true, antialias: true, toneMapping: T.NoToneMapping }}
        dpr={[1, 1.6]}
      >
        <Camera reset={p.reset} zoom={p.zoom} />
        <hemisphereLight args={["#fffefa", "#dae2ff", 1.98]} />
        <directionalLight
          position={[5, 10, 5]}
          intensity={1.38}
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-8}
          shadow-camera-right={8}
          shadow-camera-top={8}
          shadow-camera-bottom={-8}
          shadow-bias={-0.00015}
          shadow-normalBias={0.018}
        />
        <directionalLight
          position={[-4, 4, 5]}
          color="#fff1de"
          intensity={0.55}
        />
        <Room />
        {p.show.cast.map((a, i) => (
          <Actor
            portal={portal}
            key={a.id}
            {...p}
            i={i}
            name={a.name}
            active={a.id === scene.actor}
          />
        ))}
      </Canvas>
    </Fallback>
  );
});
