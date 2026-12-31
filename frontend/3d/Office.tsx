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
import { avatar, buildRoom, sideRoom } from "./world";
import { ownerSeat, reactionAt, type Pose, type Frame } from "./stage";
import { Effects } from "./Effects";
import type { Show } from "../../contracts/scenario";
import { colors } from "../palette";
import "./office.css";

function Camera({
  reset,
  zoom,
  side,
  x,
  z,
  amount,
}: {
  reset: number;
  zoom: number;
  side: boolean;
  x: number;
  z: number;
  amount: number;
}) {
  const { camera, size } = useThree();
  const controls = useRef<any>(null);
  useLayoutEffect(() => {
    const y = 1.43 + amount * 0.39;
    camera.position.set(
      x + (side ? 5.6 : 8.4),
      (side ? 8.9 : 10.45) - amount * 2,
      14 + z,
    );
    controls.current?.target.set(x, y, z);
    camera.lookAt(x, y, z);
    controls.current?.update();
  }, [reset, camera, side, x, z, amount]);
  useLayoutEffect(() => {
    camera.zoom =
      Math.min(
        size.width / (side ? 11.3 : 14.2),
        size.height / (side ? 9.4 : 11.25),
      ) * zoom;
    camera.updateProjectionMatrix();
  }, [camera, size, zoom, reset, side]);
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
function Room({ room }: { room: Frame["room"] }) {
  const rooms = useMemo(
    () => ({
      office: buildRoom(),
      meeting: sideRoom(false),
      retrospective: sideRoom(false, true),
      owner: sideRoom(true),
    }),
    [],
  );
  return <primitive object={rooms[room]} />;
}
function Actor({
  portal,
  i,
  name,
  active,
  show,
  idx,
  frame,
  pose,
  labels,
  beat,
  select,
  selectName,
}: Props & {
  portal: React.RefObject<HTMLDivElement>;
  i: number;
  name: string;
  active: boolean;
  pose: Pose;
}) {
  const secretary = show.cast[i]?.id === "secretary";
  const owner = i === 4;
  const { body, head, arms, legs, knees, folder, smile, brows } = useMemo(
    () => avatar(i, secretary),
    [i, secretary],
  );
  const scene = show.scenes[idx];
  const reaction = reactionAt(
    scene.direction?.reactions,
    show.cast[i]?.id,
    beat,
  );
  const { emotion, motion, t = 0, power = 1 } = reaction ?? {};
  const jump = motion === "jump" ? Math.max(0, 1 - ((t - 0.5) / 0.36) ** 2) : 0;
  const lift =
    motion === "jump" || motion === "cheer"
      ? Math.min(1, t * 8, (1 - t) * 8)
      : 0;
  const seat = pose.seat * (1 - lift),
    stride = pose.walk;
  const nod = pose.listening || motion === "nod";
  const talking =
    active &&
    frame.speaking &&
    (scene.state === "talking" || frame.room === "owner");
  const report = pose.folder || (secretary && scene.cue?.kind === "owner");
  const reviewing =
    active && (scene.cue?.kind === "review" || !!scene.fact.branch);
  const showSpeech = active && frame.speaking;
  useFrame(({ clock }) => {
    if (!pose.visible) return;
    const u = clock.elapsedTime + i * 1.7;
    const wave = talking ? Math.sin(u * 5) : 0;
    const emphasis = Math.sin(Math.PI * t) * power;
    smile.rotation.z =
      emotion === "sad" || emotion === "angry" || emotion === "nervous"
        ? 0.58
        : -2.56;
    smile.scale.setScalar(
      emotion === "happy" ? 1.38 : emotion === "surprise" ? 0.6 : 1,
    );
    brows.forEach((b, k) => {
      b.position.y =
        0.106 +
        (emotion === "surprise" || (emotion === "confused" && k === 1)
          ? 0.078
          : 0);
      b.rotation.z =
        (k ? 1 : -1) *
        (emotion === "angry"
          ? 0.42
          : emotion === "sad" || emotion === "nervous"
            ? -0.42
            : -0.1);
    });
    body.position.y =
      seat * 0.19 +
      Math.abs(stride) * 0.072 +
      0.009 * Math.sin(u * 2) +
      jump * 0.85 * power;
    body.rotation.x =
      (motion === "bow" ? 0.42 * emphasis : 0) +
      (scene.direction?.pace === "rush" ? Math.abs(stride) * 0.18 : 0);
    body.rotation.y = stride * 0.078;
    folder.visible = report;
    head.rotation.y =
      0.145 * Math.sin(u * 0.92) +
      (talking ? 0.17 : 0) +
      (emotion === "nervous" ? 0.12 * Math.sin(t * 52) : 0);
    head.rotation.z =
      emotion === "confused" ? 0.26 : motion === "think" ? -0.16 : 0;
    head.rotation.x =
      (owner && frame.speaking ? 0.1 : 0.037) * Math.cos(u * 2.3) +
      seat * 0.036 +
      (motion === "despair"
        ? 0.52 * emphasis
        : nod
          ? 0.17 * (1 - Math.cos(beat * 26))
          : 0) +
      (scene.direction?.pace === "trudge" ? 0.3 : 0) +
      (reviewing ? 0.19 + 0.065 * Math.sin(u * 4) : 0);
    for (let k = 0; k < 2; k++) {
      legs[k].rotation.x = -1.32 * seat + stride * (k ? -0.52 : 0.52);
      knees[k].rotation.x =
        1.37 * seat + Math.max(0, stride * (k ? 1 : -1)) * 0.56;
      arms[k].rotation.x =
        report && k === 0
          ? -1.04
          : seat * (-1.04 + 0.074 * Math.sin(u * 6 + k * 2)) +
            stride * (k ? 0.5 : -0.5);
      arms[k].rotation.z =
        talking && k === 1 ? 1.18 + wave * 0.3 : (k ? 1 : -1) * 0.15;
      const side = k ? 1 : -1;
      if (lift) {
        arms[k].rotation.x *= 1 - lift;
        arms[k].rotation.z =
          side * lift * (motion === "cheer" && !k ? 0.52 : 2.58);
        knees[k].rotation.x += jump * 0.7;
      } else if (motion === "despair" || (motion === "think" && k === 1)) {
        arms[k].rotation.x = -2.52;
        arms[k].rotation.z = -side * 0.36;
      } else if (motion === "clap" || motion === "fold") {
        arms[k].rotation.x = -1.42;
        arms[k].rotation.z =
          -side * (motion === "clap" ? 0.47 + 0.28 * Math.cos(t * 45) : 0.95);
      } else if (motion === "point" && k === 1) {
        arms[k].rotation.x = -1.57;
        arms[k].rotation.z = 0.44;
      }
    }
  });
  if (!pose.visible) return null;
  return (
    <group position={[pose.x, 0.08, pose.z]} rotation={[0, pose.yaw, 0]}>
      {reaction?.effect && <Effects fx={reaction.effect} t={t} power={power} />}
      <primitive
        object={body}
        onClick={(e: any) => {
          e.stopPropagation();
          if (!owner) select(i);
        }}
      />
      {labels && (
        <Html
          portal={portal}
          center
          position={[0, 2.65 + jump * 0.85 * power, 0]}
          zIndexRange={showSpeech ? [14, 13] : [9, 3]}
          style={{ pointerEvents: "none" }}
        >
          <div
            className={"actor " + (active ? "active" : "")}
            data-role={owner ? "owner" : show.cast[i].id}
            data-effect={reaction?.effect}
            data-motion={motion}
            style={
              { "--tone": owner ? "#354961" : colors[i] } as React.CSSProperties
            }
          >
            {showSpeech && (
              <div
                className={
                  "speech " +
                  (scene.cue &&
                  !reviewing &&
                  !(scene.cue.kind === "visit" && scene.cue.sourceEvent)
                    ? "spoke"
                    : "bubble" + i) +
                  ((frame.room === "meeting" ||
                    frame.room === "retrospective") &&
                  pose.x > 2
                    ? " speaker-right"
                    : "")
                }
              >
                {reviewing && scene.fact.branch && (
                  <strong className={"verdict " + scene.fact.branch}>
                    {scene.fact.branch === "pass" ? "合格" : "差戻し"}
                  </strong>
                )}
                {scene.speech}
              </div>
            )}
            {pose.task && <span className={"task slot" + i}>{pose.task}</span>}
            <button
              disabled={owner}
              onClick={() => selectName(i)}
              title={
                owner
                  ? undefined
                  : name +
                    (show.cast[i].profile
                      ? "のキャラクター設定"
                      : "の履歴を絞り込み")
              }
              aria-haspopup={show.cast[i]?.profile ? "dialog" : undefined}
            >
              <b />
              {name}
            </button>
          </div>
        </Html>
      )}
    </group>
  );
}
function Dispatch({ show, idx, frame }: Props) {
  const scene = show.scenes[idx],
    t = frame.dispatch;
  if (scene.cue?.kind !== "distribute" || t === undefined || t <= 0 || t >= 1)
    return null;
  const from = frame.poses[show.cast.findIndex((a) => a.id === scene.actor)];
  return (
    <>
      {scene.cue.assignments.map(({ actor }) => {
        const i = show.cast.findIndex((a) => a.id === actor),
          to = frame.poses[i];
        return (
          <group
            key={actor}
            position={[
              from.x + (to.x - from.x) * t,
              1.55 + 1.65 * Math.sin(Math.PI * t),
              from.z + (to.z - from.z) * t,
            ]}
            rotation={[-0.68, 0.39, 0.18 * Math.sin(t * 6)]}
          >
            <mesh>
              <boxGeometry args={[0.78, 0.52, 0.06]} />
              <meshStandardMaterial color={colors[i]} />
            </mesh>
            <mesh position={[0, 0, 0.04]}>
              <boxGeometry args={[0.68, 0.41, 0.03]} />
              <meshStandardMaterial color="white" />
            </mesh>
            {[0.08, -0.04].map((y) => (
              <mesh key={y} position={[-0.05, y, 0.06]}>
                <boxGeometry args={[0.42, 0.045, 0.01]} />
                <meshStandardMaterial color={colors[i]} />
              </mesh>
            ))}
          </group>
        );
      })}
    </>
  );
}
type Props = {
  beat: number;
  show: Show;
  idx: number;
  frame: Frame;
  labels: boolean;
  select: (i: number) => void;
  selectName: (i: number) => void;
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
  const mode = scene.direction?.camera;
  const focus =
    p.frame.poses[
      p.show.cast.findIndex(
        (a) => a.id === (scene.direction?.focus ?? scene.actor),
      )
    ];
  const pair =
    mode === "pair" && scene.cue?.kind === "visit" ? scene.cue : undefined;
  const targets = pair
    ? p.frame.poses.filter((_, i) =>
        [pair.visitor, pair.target].includes(p.show.cast[i].id),
      )
    : [focus];
  // Hold the speaking character in view before cutting to someone else's reaction.
  const delay =
    scene.direction?.focus && scene.direction.focus !== scene.actor ? 0.23 : 0;
  const ramp = Math.max(0, Math.min(1, (p.beat - delay) * 6, (1 - p.beat) * 6));
  const amount =
    mode && mode !== "wide" && targets.every((q) => q?.visible)
      ? ramp * ramp * (3 - 2 * ramp)
      : 0;
  const center = (key: "x" | "z") =>
    (amount * targets.reduce((v, q) => v + q[key], 0)) / targets.length;
  const backup = (
    <div className="simple">
      <strong>2D モード · WebGL 2 が無効です</strong>
      {p.show.cast.map(
        (a, i) =>
          p.frame.poses[i].visible && (
            <button
              key={a.id}
              onClick={() => p.selectName(i)}
              aria-haspopup={a.profile ? "dialog" : undefined}
              style={{ borderColor: colors[i] }}
            >
              {a.name}
              <br />
              {a.id === scene.actor
                ? p.frame.speaking
                  ? scene.speech
                  : p.frame.note
                : (p.frame.poses[i].task ?? "待機")}
            </button>
          ),
      )}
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
        <Camera
          reset={p.reset}
          zoom={
            p.zoom *
            (1 +
              amount *
                (mode === "close" ? 1.03 : mode === "pair" ? 0.56 : 0.35))
          }
          x={center("x")}
          z={center("z")}
          amount={amount}
          side={p.frame.room !== "office"}
        />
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
        <Room room={p.frame.room} />
        <Dispatch {...p} />
        {p.show.cast.map((a, i) => (
          <Actor
            portal={portal}
            key={a.id}
            {...p}
            i={i}
            pose={p.frame.poses[i]}
            name={a.name}
            active={a.id === scene.actor}
          />
        ))}
        {p.frame.room === "owner" && (
          <Actor
            {...p}
            portal={portal}
            i={4}
            name="オーナー"
            active={false}
            pose={{
              x: ownerSeat[0],
              z: ownerSeat[1],
              yaw: -0.87,
              walk: 0,
              visible: true,
              seat: 1,
            }}
          />
        )}
      </Canvas>
      {p.frame.fade > 0 && (
        <div className="curtain" style={{ opacity: p.frame.fade }} />
      )}
    </Fallback>
  );
});
