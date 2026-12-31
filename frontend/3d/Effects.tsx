import { Billboard } from "@react-three/drei";
import type { Reaction } from "../../contracts/scenario";
const tau = Math.PI * 2;
const sun = "#ffbe32",
  gold = "#ffeb72",
  ice = "#ecf8ff",
  sky = "#639edf";
function Dot({
  x = 0,
  y = 0,
  color,
  size = 0.1,
  h = size,
  angle = 0,
}: {
  x?: number;
  y?: number;
  color: string;
  size?: number;
  h?: number;
  angle?: number;
}) {
  return (
    <mesh
      position={[x, y, 0.02]}
      rotation={[0, 0, angle]}
      scale={[size, h, size * 0.6]}
    >
      <sphereGeometry args={[1, 12, 8]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}
const range = (count: number) => Array.from({ length: count }, (_, i) => i);
export function Effects({
  fx,
  t,
  power = 1,
}: {
  fx: NonNullable<Reaction["effect"]>;
  t: number;
  power?: number;
}) {
  const wave = Math.sin(t * 4 * tau);
  const scale = power * Math.min(1, t * 12, (1 - t) * 12);
  const rain = fx === "cloud" || fx === "lightning";
  const burst = fx === "volcano" || fx === "flame";
  return (
    <Billboard position={[0, 1.97, 0]} scale={scale}>
      {fx === "bulb" && (
        <group position={[0.72, 0.46 + 0.04 * wave, 0]}>
          <Dot color={sun} size={0.246} />
          <Dot color={gold} size={0.2} />
          <Dot x={-0.07} y={0.07} color="white" size={0.055} />
          {[-0.23, -0.3].map((y) => (
            <Dot key={y} y={y} color="#526078" size={0.12} h={0.045} />
          ))}
          {range(7).map((i) => {
            const a = i * 0.7 - 0.52;
            return (
              <Dot
                key={i}
                x={Math.cos(a) * 0.4}
                y={Math.sin(a) * 0.4}
                angle={a}
                size={0.09 + 0.02 * wave}
                h={0.028}
                color={sun}
              />
            );
          })}
        </group>
      )}
      {rain && (
        <group position={[-0.66, 0.54, 0]}>
          {range(4).map((i) => (
            <Dot
              key={i}
              x={i * 0.22 - 0.33}
              y={i === 1 ? 0.12 : 0}
              size={i === 1 ? 0.3 : 0.22}
              color={i % 2 ? "#637490" : "#7587a5"}
            />
          ))}
          {range(8).map((i) => (
            <Dot
              key={i}
              x={-0.36 + i * 0.1}
              y={-0.22 - ((t * 6 + i * 0.39) % 1) * 0.7}
              color={sky}
              size={0.021}
              h={0.08}
              angle={-0.18}
            />
          ))}
          {fx === "lightning" && (
            <group position={[0, -0.42, 0.18]}>
              <Dot color={gold} size={0.073} h={0.31} angle={-0.48} />
              <Dot color={gold} size={0.18} h={0.062} y={-0.2} />
              <Dot color={gold} size={0.061} h={0.34} angle={-0.48} y={-0.46} />
            </group>
          )}
        </group>
      )}
      {burst && (
        <group position={fx === "volcano" ? [0.73, 0.5, 0] : [0, -0.42, -0.4]}>
          {fx === "volcano" && (
            <>
              <mesh>
                <cylinderGeometry args={[0.15, 0.48, 0.52, 8]} />
                <meshStandardMaterial color="#80413a" flatShading />
              </mesh>
              <mesh position={[0, 0.28, 0]}>
                <cylinderGeometry args={[0.14, 0.22, 0.15, 8]} />
                <meshBasicMaterial color="#ff5434" />
              </mesh>
            </>
          )}
          {range(22).map((i) => {
            const u = (t * 5 + i * 0.618) % 1;
            const lava = fx === "volcano";
            return (
              <Dot
                key={i}
                color={["#ff5933", sun, "#ff9b24"][i % 3]}
                x={lava ? Math.sin(i * 11) * u * 0.85 : Math.sin(i) * 0.68}
                y={
                  lava
                    ? 0.29 + u * (3.9 + 0.6 * Math.sin(i) - 4.8 * u)
                    : u * 1.32
                }
                size={(1 - u) * (lava ? 0.095 : 0.17)}
                h={(1 - u) * (lava ? 0.135 : 0.43)}
                angle={Math.sin(i) * 0.24}
              />
            );
          })}
        </group>
      )}
      {(fx === "petals" || fx === "sparkle") &&
        range(32).map((i) => {
          const u = (t * 1.9 + i * 0.618) % 1,
            a = i * 2.4 + t * 3;
          const x = Math.sin(a) * (0.55 + (i % 7) * 0.13),
            y = 1.37 - u * 2.65;
          return fx === "petals" ? (
            <mesh
              key={i}
              position={[x, y, Math.cos(a) * 0.62]}
              rotation={[a, u * tau, a * 2]}
              scale={[0.062, 0.12, 0.035]}
            >
              <sphereGeometry args={[1, 8, 6]} />
              <meshBasicMaterial
                color={["#ff7aaf", "#ffc5da", "#eb4279", "#fff2f5"][i % 4]}
              />
            </mesh>
          ) : (
            <group
              key={i}
              position={[x, y, 0]}
              scale={Math.abs(Math.cos(a * 3))}
            >
              <Dot size={0.13} h={0.023} color={sun} />
              <Dot size={0.024} h={0.14} color={gold} />
            </group>
          );
        })}
      {fx === "sweat" &&
        range(4).map((i) => (
          <Dot
            key={i}
            x={0.52 + i * 0.09}
            y={0.33 - ((t * 3 + i * 0.42) % 1) * 0.65}
            size={0.05}
            h={0.116}
            angle={0.32}
            color={sky}
          />
        ))}
      {fx === "glint" && (
        <group position={[0.5, 0.14, 0.56]} rotation={[0, 0, t * 5]}>
          <Dot size={0.38} h={0.04} color={ice} />
          <Dot size={0.036} h={0.31} color={gold} />
        </group>
      )}
      {fx === "spiral" &&
        range(29).map((i) => (
          <Dot
            key={i}
            color="#9166ed"
            x={0.8 + Math.cos(t * 16 + i * 0.42) * i * 0.012}
            y={0.46 + Math.sin(t * 16 + i * 0.42) * i * 0.012}
            size={0.038}
          />
        ))}
      {fx === "question" && (
        <group position={[-0.71, 0.46 + 0.05 * wave, 0]}>
          <mesh rotation={[0, 0, -1.57]}>
            <torusGeometry args={[0.18, 0.05, 8, 24, 4.3]} />
            <meshBasicMaterial color="#476adb" />
          </mesh>
          <Dot y={-0.25} color="#476adb" size={0.055} h={0.11} />
          <Dot y={-0.46} color="#476adb" size={0.064} />
        </group>
      )}
      {fx === "ghost" && (
        <group position={[0.7 + 0.07 * wave, t * 1.3, 0]}>
          <Dot size={0.23} h={0.32} color={ice} />
          {[-0.09, 0.09].map((x) => (
            <Dot key={x} x={x} y={0.06} size={0.028} h={0.06} color="#516083" />
          ))}
          <Dot
            y={-0.29}
            x={0.08}
            size={0.126}
            h={0.2}
            angle={0.46}
            color={ice}
          />
        </group>
      )}
    </Billboard>
  );
}
