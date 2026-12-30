import * as T from "three";
import { desks, seats, ownerSeat } from "./stage";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const paint = new Map<string, T.MeshStandardMaterial>();
const floor = "#edc89a",
  oak = "#cb8c59",
  ivory = "#fff8ea",
  ink = "#273755",
  steel = "#637597",
  blue = "#4072e6",
  leaf = "#53aa73";
function group(parent: T.Group, x = 0, y = 0, z = 0, r = 0) {
  const g = new T.Group();
  g.position.set(x, y, z);
  g.rotation.y = r;
  parent.add(g);
  return g;
}
function add(
  g: T.Group,
  geo: T.BufferGeometry,
  c: string,
  x: number,
  y: number,
  z: number,
) {
  if (!paint.has(c))
    paint.set(c, new T.MeshStandardMaterial({ color: c, roughness: 0.84 }));
  const mesh = new T.Mesh(geo, paint.get(c));
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function box(
  g: T.Group,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r = 0,
) {
  return add(
    g,
    r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d),
    c,
    x,
    y,
    z,
  );
}
function oval(
  g: T.Group,
  c: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h = w,
  d = w,
) {
  const s = add(g, new T.SphereGeometry(1, 16, 12), c, x, y, z);
  s.scale.set(w, h, d);
  return s;
}
function tube(
  g: T.Group,
  c: string,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  b = r,
) {
  return add(g, new T.CylinderGeometry(r, b, h, 20), c, x, y, z);
}
// Batch static pieces sharing a material. Actors keep their own articulated groups.
function batch(root: T.Group) {
  const byMaterial = new Map<T.Material, T.BufferGeometry[]>();
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    geo.applyMatrix4(inverse.clone().multiply(o.matrixWorld));
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
    byMaterial.get(o.material)!.push(geo);
  });
  root.clear();
  byMaterial.forEach((list, m) => {
    const obj = new T.Mesh(mergeGeometries(list), m);
    obj.castShadow = obj.receiveShadow = true;
    root.add(obj);
  });
}
function plant(g: T.Group, x: number, y: number, z: number, s = 1) {
  const a = group(g, x, y, z);
  a.scale.setScalar(s);
  tube(a, ivory, 0, 0.24, 0, 0.34, 0.48, 0.26);
  tube(a, "#9c7752", 0, 0.49, 0, 0.29, 0.02);
  for (let i = 0; i < 9; i++) {
    const b = group(a, 0, 0.46, 0, i * 2.4);
    const h = 0.55 + (i % 3) * 0.18;
    const c = ["#298767", leaf, "#81bc5d"][i % 3];
    oval(b, c, 0.16, h * 0.64, 0, 0.115, h * 0.7, 0.16).rotation.z = -(
      0.26 +
      (i % 3) * 0.18
    );
    oval(b, c, 0.36, h * 0.8, 0.02, 0.21, 0.32, 0.11).rotation.z = -0.9;
  }
}
const books = [blue, "#e69a51", "#408f94", "#d57060", "#829eca", ivory];
function library(g: T.Group, x: number, y: number, z: number, n = 6) {
  for (let i = 0; i < n; i++) {
    const h = 0.32 + 0.055 * (i % 4);
    box(g, books[i % 6], x + i * 0.126, y + h / 2, z, 0.11, h, 0.24, 0.012);
    box(g, ivory, x + i * 0.126, y + 0.11, z + 0.121, 0.078, 0.025, 0.012);
  }
}
function windowWall(g: T.Group) {
  const a = group(g, -5.16, 0, 0, Math.PI / 2);
  box(a, "#c5d9ed", 0, 1.74, 0, 7.58, 3.5, 0.23, 0.06);
  for (const x of [-2.12, 0, 2.12]) {
    box(a, ivory, x, 2.03, 0.13, 2.06, 2.53, 0.12, 0.045);
    box(a, "#9ddaff", x, 2.02, 0.2, 1.87, 2.32, 0.045);
    oval(a, "#e5f6ff", x - 0.3, 2.69, 0.23, 0.44, 0.11, 0.022);
    oval(a, "#e5f6ff", x - 0.18, 2.77, 0.23, 0.22, 0.13, 0.021);
    for (let i = 0; i < 5; i++) {
      const h = 0.4 + ((i * 3 + Math.round(x + 3)) % 5) * 0.16;
      box(
        a,
        ["#7eadd9", "#aec7eb", "#8bb9de"][i % 3],
        x - 0.75 + i * 0.37,
        0.88 + h / 2,
        0.24,
        0.36,
        h,
        0.03,
      );
    }
    box(a, ivory, x, 2, 0.267, 0.06, 2.31, 0.055);
    box(a, ivory, x, 2.3, 0.27, 1.88, 0.065, 0.05);
    for (let j = 0; j < 3; j++)
      box(a, "#f6fcff", x, 3.18 - 0.092 * j, 0.27, 1.97, 0.065, 0.14);
  }
  box(a, ivory, 0, 0.82, 0.28, 6.62, 0.12, 0.5, 0.035);
  box(a, "#97afc9", 0, 0.12, 0.11, 7.52, 0.23, 0.1);
  box(a, "#dceaff", 0, 3.49, 0, 7.61, 0.1, 0.29, 0.036);
  plant(a, -2.72, 0.9, 0.32, 0.36);
  plant(a, 1.3, 0.9, 0.32, 0.32);
}
function backWall(g: T.Group) {
  box(g, "#dce9f6", 0, 1.74, -3.68, 10.5, 3.5, 0.23, 0.06);
  box(g, "#edf5ff", 0, 3.49, -3.68, 10.55, 0.1, 0.29, 0.03);
  box(g, "#a1b7ca", 0, 0.1, -3.54, 10.36, 0.2, 0.08);
  const shelf = group(g, -3.79, 0, -3.19);
  box(shelf, oak, 0, 0.59, 0, 1.94, 1.18, 0.66, 0.06);
  for (const i of [-1, 1]) {
    box(shelf, ivory, i * 0.46, 0.58, 0.335, 0.89, 1.03, 0.065, 0.03);
    box(shelf, steel, i * 0.14, 0.83, 0.375, 0.06, 0.06, 0.03);
  }
  plant(shelf, -0.58, 1.2, 0, 0.55);
  library(shelf, -0.13, 1.2, 0.07);
  box(shelf, floor, 0, 2.29, 0, 1.94, 0.105, 0.5, 0.02);
  library(shelf, -0.83, 2.35, 0, 7);
  plant(shelf, 0.57, 2.35, 0.03, 0.46);
  // Project board with a drawn flow and colored notes.
  const board = group(g, -0.72, 2.04, -3.49);
  box(board, steel, 0, 0, 0, 3.37, 1.92, 0.17, 0.055);
  box(board, "#fbfffe", 0, 0, 0.083, 3.25, 1.8, 0.064, 0.03);
  box(board, blue, -0.87, 0.59, 0.128, 1.04, 0.085, 0.02);
  for (let i = 0; i < 3; i++) {
    const y = i === 1 ? -0.31 : 0.08;
    box(
      board,
      ["#8cbeff", "#9dd9cd", "#bda8f2"][i],
      i * 0.84 - 0.89,
      y,
      0.13,
      0.59,
      0.36,
      0.03,
      0.025,
    );
    if (i < 2)
      box(
        board,
        steel,
        -0.47 + i * 0.84,
        -0.12,
        0.129,
        0.48,
        0.036,
        0.024,
      ).rotation.z = i ? 0.55 : -0.55;
  }
  for (let j = 0; j < 3; j++)
    box(
      board,
      ["#f4bd5c", "#f18d7c", "#ffda68"][j],
      1.19,
      0.55 - 0.37 * j,
      0.139,
      0.25,
      0.27,
      0.03,
    ).rotation.z = (j - 1) * 0.13;
  box(board, steel, 0, -0.94, 0.16, 2.99, 0.075, 0.23);
  box(board, blue, 0.6, -0.85, 0.21, 0.36, 0.05, 0.045);
  // Wall clock
  const clock = group(g, 1.59, 2.72, -3.48);
  for (const [r, z, c] of [
    [0.416, 0, ink],
    [0.36, 0.08, "#fffaf1"],
  ] as const)
    tube(clock, c, 0, 0, z, r, 0.11).rotation.x = Math.PI / 2;
  box(clock, ink, 0, 0.123, 0.15, 0.035, 0.26, 0.02);
  box(clock, ink, 0.075, -0.056, 0.15, 0.22, 0.037, 0.025).rotation.z = -0.63;
  const rack = group(g, 3.59, 0, -3.17);
  box(rack, "#cc9865", 0, 0.88, 0, 2.28, 1.76, 0.68, 0.04);
  box(rack, "#966845", 0, 0.94, 0.32, 2.1, 1.41, 0.03);
  for (const y of [0.24, 0.94, 1.68])
    box(rack, floor, 0, y, 0.36, 2.12, 0.09, 0.16);
  for (const x of [-0.4, 0.37])
    box(rack, floor, x, 0.94, 0.32, 0.08, 1.46, 0.18);
  library(rack, -0.26, 1, 0.48, 5);
  library(rack, -0.96, 0.3, 0.48, 4);
  library(rack, 0.49, 0.3, 0.48, 4);
  for (const [x, y] of [
    [-0.72, 1.22],
    [0.02, 0.49],
    [0.74, 1.22],
  ]) {
    box(rack, ivory, x, y, 0.44, 0.5, 0.38, 0.39, 0.035);
    box(rack, steel, x, y + 0.046, 0.64, 0.17, 0.05, 0.025);
  }
  plant(rack, -0.83, 1.79, 0.07, 0.56);
  const art = group(rack, 0.24, 2.39, -0.17);
  box(art, ivory, 0, 0, 0, 1.35, 1.19, 0.11, 0.03);
  box(art, blue, 0, 0, 0.064, 1.18, 1.02, 0.04);
  oval(art, "#ffda79", 0.23, 0.19, 0.092, 0.19, 0.19, 0.03);
  for (let i = 0; i < 3; i++)
    box(
      art,
      "#a5d8ff",
      -0.4 + 0.3 * i,
      -0.22,
      0.1,
      0.24,
      0.48 - i * 0.12,
      0.03,
    ).rotation.z = -0.28;
}
export const tones = [blue, "#9569df", "#279e8b", "#f29c44", "#354961"];
function desk(g: T.Group, i: number) {
  const [x, z, r] = desks[i],
    a = group(g, x, 0, z, r);
  const b = group(a, 0, 0, 0.87);
  for (const x of [-1.04, 1.04]) {
    for (const z of [-0.39, 0.39])
      box(b, "#edf2f7", x, 0.45, z, 0.107, 0.91, 0.105, 0.024);
    box(b, steel, x, 0.08, 0, 0.145, 0.075, 0.95, 0.024);
  }
  box(b, oak, 0, 0.87, 0, 2.42, 0.12, 1.09, 0.049);
  box(b, "#ffda9d", 0, 0.935, 0, 2.45, 0.117, 1.13, 0.049);
  box(b, "#4f6788", 0, 1, -0.075, 1.39, 0.03, 0.61, 0.019);
  box(b, ivory, -0.03, 1.026, -0.21, 0.69, 0.043, 0.22, 0.021);
  oval(b, ivory, 0.48, 1.05, -0.23, 0.084, 0.043, 0.112);
  box(b, ink, 0, 1.205, 0.216, 0.116, 0.41, 0.12, 0.02);
  box(b, ink, 0, 1.04, 0.21, 0.52, 0.055, 0.24, 0.025);
  const mon = group(b, 0, 1.37, 0.25);
  mon.rotation.x = -0.08;
  mon.scale.y = 0.84;
  box(mon, "#293956", 0, 0, 0, 1.13, 0.69, 0.107, 0.046);
  box(mon, "#556984", 0, 0, 0.042, 1.09, 0.665, 0.078, 0.043);
  box(mon, "#a5c2db", 0, 0.03, 0.087, 0.132, 0.106, 0.017, 0.008);
  box(mon, "#79c5fc", 0, 0, -0.056, 1.024, 0.59, 0.018);
  if (i % 2 === 0) plant(b, -0.918, 1, 0, 0.34);
  else
    for (let j = 0; j < 3; j++)
      box(
        b,
        books[(i + j) % 5],
        -0.905,
        1.035 + j * 0.067,
        0.06,
        0.35,
        0.063,
        0.48,
        0.015,
      );
  tube(b, tones[i], 0.87, 1.13, -0.108, 0.112, 0.25);
  tube(b, "#773c21", 0.87, 1.257, -0.108, 0.088, 0.008);
  box(b, tones[i], 0.999, 1.14, -0.108, 0.105, 0.135, 0.05, 0.022);
  const chair = group(a, 0, 0, -0.066);
  tube(chair, ink, 0, 0.34, 0, 0.069, 0.5);
  for (let j = 0; j < 5; j++) {
    const base = group(chair, 0, 0, 0, j * 1.256);
    box(base, ink, 0, 0.146, 0.207, 0.086, 0.07, 0.44, 0.02);
    oval(base, ink, 0, 0.088, 0.397, 0.059, 0.085, 0.079);
  }
  box(chair, tones[i], 0, 0.68, 0, 0.82, 0.155, 0.74, 0.07);
  box(chair, tones[i], 0, 1.01, -0.34, 0.83, 0.81, 0.17, 0.08);
}
export function buildRoom() {
  const g = new T.Group();
  box(g, "#94aac7", 0, -0.32, 0, 10.65, 0.38, 7.83, 0.14);
  box(g, "#f3f6fd", 0, -0.173, 0, 10.7, 0.31, 7.88, 0.115);
  box(g, "#ca9464", 0, -0.05, 0, 10.56, 0.14, 7.75, 0.04);
  for (let i = 0; i < 16; i++) {
    const z = -3.6 + i * 0.48;
    box(
      g,
      ["#f4cf9b", "#f4c795", "#f7d1a3", "#f7d4a9"][i % 4],
      0,
      0.018,
      z,
      10.54,
      0.06,
      0.469,
      0.008,
    );
    for (let j = 0; j < 3; j++)
      box(
        g,
        "#dfae7c",
        -4.85 + ((i * 1.43) % 2.7) + j * 3.51,
        0.049,
        z,
        0.013,
        0.002,
        0.46,
      );
  }
  windowWall(g);
  backWall(g);
  doorway(g, 5.13, 0.31, blue);
  box(g, "#809dc5", -0.035, 0.059, 0.3, 4.71, 0.038, 4.64, 0.018);
  box(g, "#a4bcda", -0.035, 0.08, 0.3, 4.58, 0.012, 4.51);
  for (let j = 0; j < 4; j++) desk(g, j);
  plant(g, 4.49, 0.055, -1.86, 1.17);
  plant(g, -4.43, 0.055, 2.85, 1.2);
  plant(g, 4.74, 0.055, 3.29, 0.68);
  const bench = group(g, -4.56, 0, 0.54, Math.PI / 2);
  box(bench, "#4f87ba", 0, 0.43, 0, 2.47, 0.69, 1, 0.13);
  box(bench, "#6ba2ce", 0, 0.57, -0.41, 2.5, 0.99, 0.28, 0.11);
  for (const i of [-1, 1]) {
    box(bench, "#8abbe4", i * 0.54, 0.77, 0.07, 1.03, 0.227, 0.835, 0.084);
    box(bench, "#699dcf", i * 1.184, 0.6, 0, 0.24, 0.76, 1.02, 0.092);
  }
  box(bench, "#ffb44f", -0.69, 1.07, -0.06, 0.63, 0.6, 0.19, 0.08).rotation.z =
    0.28;
  const t = group(g, 1.27, 0, 2.81);
  tube(t, ivory, 0, 0.43, 0, 0.116, 0.78);
  tube(t, ivory, 0, 0.11, 0, 0.462, 0.08);
  tube(t, floor, 0, 0.81, 0, 0.86, 0.106);
  tube(t, ivory, 0, 0.864, 0, 0.86, 0.044);
  plant(t, 0.29, 0.89, 0.056, 0.32);
  box(t, blue, -0.27, 0.93, 0.03, 0.45, 0.068, 0.57, 0.035).rotation.y = 0.25;
  for (const x of [-1.1, 1.09]) {
    tube(t, "#3d5374", x, 0.29, 0, 0.23, 0.426, 0.265);
    tube(t, "#eca447", x, 0.51, 0, 0.375, 0.17);
  }
  batch(g);
  return g;
}
function doorway(g: T.Group, x: number, z: number, c: string) {
  const frame = group(g, x, 0, z);
  for (const side of [-1, 1]) {
    box(frame, ivory, 0, 1.31, 0.87 * side, 0.19, 2.54, 0.095, 0.025);
    box(frame, c, 0.107, 1.34, 0.87 * side, 0.034, 2.57, 0.07);
  }
  box(frame, c, 0, 2.66, 0, 0.25, 0.18, 1.84, 0.03);
  box(frame, ivory, 0, 0.075, 0, 0.33, 0.064, 1.8);
  const sign = group(frame, 0.15, 2.66, 0, Math.PI / 2);
  box(sign, "#12947f", 0, 0, 0, 0.87, 0.37, 0.08, 0.035);
  box(sign, ivory, 0, 0, 0.052, 0.46, 0.05, 0.027);
  for (const s of [-1, 1])
    box(sign, ivory, 0.152, s * 0.057, 0.053, 0.177, 0.047, 0.027).rotation.z =
      -s * 0.71;
}
function seat(g: T.Group, x: number, z: number, yaw: number, c: string) {
  const chair = group(g, x, 0, z, yaw);
  tube(chair, ink, 0, 0.42, 0, 0.065, 0.59);
  tube(chair, steel, 0, 0.113, 0, 0.37, 0.085);
  box(chair, c, 0, 0.706, 0, 0.89, 0.185, 0.76, 0.073);
  box(chair, c, 0, 1.01, -0.37, 0.89, 0.8, 0.165, 0.079);
}
export function sideRoom(owner: boolean, retro = false) {
  const room = new T.Group();
  const wall = owner ? "#425876" : retro ? "#aec6ed" : "#a4d5cd";
  box(room, "#9bb4c9", 0, -0.27, 0, 8.9, 0.39, 5.99, 0.14);
  box(room, ivory, 0, -0.108, 0, 8.94, 0.21, 6.03, 0.085);
  for (let i = 0; i < 12; i++)
    box(
      room,
      i % 2 ? floor : "#f8d2a0",
      0,
      0,
      i * 0.49 - 2.69,
      8.78,
      0.1,
      0.48,
      0.01,
    );
  box(room, wall, 0, 1.82, -2.86, 8.84, 3.64, 0.19, 0.044);
  box(room, ivory, 0, 3.64, -2.86, 8.85, 0.07, 0.23);
  box(room, wall, -4.32, 1.81, -0.96, 0.19, 3.62, 3.8, 0.045);
  doorway(room, -4.28, 1.92, owner ? ink : "#277b83");
  const win = group(room, -4.19, 2.05, -0.97, Math.PI / 2);
  box(win, ivory, 0, 0, 0, 3.32, 2.54, 0.2);
  box(win, owner ? "#ffc98a" : "#99d7ff", 0, 0, 0.09, 3.14, 2.35, 0.04);
  oval(win, ivory, -0.59, 0.57, 0.14, 0.34, 0.34, 0.01);
  for (let n = 0; n < 7; n++) {
    const h = 0.47 + ((0.25 * n) % 0.84);
    box(
      win,
      owner ? "#d48c72" : "#7daddb",
      -1.33 + n * 0.44,
      h / 2 - 1.15,
      0.14,
      0.43,
      h,
      0.04,
    );
  }
  for (const x of [-0.52, 0.52]) box(win, ivory, x, 0, 0.2, 0.062, 2.37, 0.07);
  const accent = owner ? "#955632" : "#207a77";
  box(room, owner ? "#7590ad" : "#62a9a8", 0, 0.062, 0.15, 6.21, 0.035, 4.35);
  box(room, owner ? "#93abc4" : "#83c4bc", 0, 0.083, 0.15, 6.04, 0.011, 4.16);
  plant(room, 3.65, 0.055, 2.28, 1);
  plant(room, -3.48, 0.06, -1.99, 1.22);
  const shelf = group(room, 3.41, 0, -2.27);
  box(shelf, oak, 0, 0.58, 0, 1.55, 1.13, 0.69, 0.045);
  for (const k of [-1, 1])
    box(shelf, ivory, k * 0.36, 0.59, 0.361, 0.67, 0.96, 0.054, 0.023);
  plant(shelf, 0.36, 1.16, 0, 0.6);
  library(shelf, -0.67, 1.16, 0, 5);
  if (owner) {
    for (let i = 0; i < 3; i++) {
      const art = group(room, (i - 1) * 1.14 - 0.42, 2.23, -2.72);
      box(art, "#f8cc86", 0, 0, 0, 1.04, 1.52, 0.086, 0.025);
      box(
        art,
        ["#e48969", "#eab160", "#69889e"][i],
        0,
        0,
        0.058,
        0.94,
        1.42,
        0.04,
      );
      oval(art, ivory, 0.04, 0.16, 0.08, 0.32, 0.32, 0.02);
      box(art, ink, -0.09, -0.32, 0.106, 0.45, 0.45, 0.02).rotation.z = 0.78;
    }
    const desk = group(room, 1.37, 0, 0.27);
    box(desk, accent, 0, 0.6, 0.49, 2.94, 0.98, 0.23, 0.06);
    box(desk, oak, 0, 1.08, 0, 3.24, 0.17, 1.43, 0.065);
    box(desk, ink, 0.37, 1.18, 0.012, 1.39, 0.028, 0.85, 0.01);
    box(desk, ivory, 0.39, 1.213, 0.01, 0.58, 0.032, 0.61);
    tube(desk, ivory, 1.23, 1.3, -0.18, 0.119, 0.27);
    plant(desk, -1.22, 1.16, 0.21, 0.34);
    seat(room, ownerSeat[0], ownerSeat[1], -0.48, ink);
    const lamp = group(room, -3.2, 0, 0.32);
    tube(lamp, ink, 0, 0.134, 0, 0.29, 0.11);
    tube(lamp, ink, 0, 1.29, 0, 0.04, 2.3);
    tube(lamp, "#ffdd96", 0, 2.36, 0, 0.34, 0.65, 0.55);
  } else {
    const screen = group(room, 0, 2.43, -2.68);
    box(screen, ink, 0, 0, 0, 3.64, 1.98, 0.14, 0.065);
    box(screen, "#effaff", 0, 0, 0.09, 3.42, 1.75, 0.037);
    if (retro) {
      ["#67dfc0", "#ffaf7a", "#8baafa"].forEach((tone, i) => {
        const x = (i - 1) * 1.06;
        box(screen, tone, x, 0.66, 0.14, 0.91, 0.11, 0.03);
        for (let j = 0; j < 4; j++) {
          const card = group(
            screen,
            x + (j % 2 ? 0.24 : -0.24),
            j < 2 ? 0.25 : -0.32,
            0.14,
          );
          card.rotation.z = 0.08 * Math.sin(i + j * 3);
          box(card, tone, 0, 0, 0, 0.41, 0.43, 0.025);
          for (const y of [0.08, -0.01])
            box(card, ink, -0.02, y, 0.018, y ? 0.25 : 0.16, 0.024, 0.01);
        }
      });
    } else {
      for (let i = 0; i < 5; i++) {
        const h = 0.2 + 0.142 * i;
        box(
          screen,
          i === 4 ? accent : "#75b7e7",
          0.095 + i * 0.32,
          h * 0.5 - 0.57,
          0.14,
          0.213,
          h,
          0.035,
        );
      }
      box(screen, ink, -0.78, 0.56, 0.135, 1.31, 0.106, 0.025);
      for (let i = 0; i < 3; i++)
        box(
          screen,
          steel,
          -0.94,
          0.24 - i * 0.22,
          0.14,
          1 - i * 0.13,
          0.061,
          0.025,
        );
    }
    for (const x of [-1.35, 1.35]) tube(room, ink, x, 0.52, 0.44, 0.112, 0.91);
    box(room, ivory, 0, 0.991, 0.44, 3.4, 0.21, 1.65, 0.101);
    for (const [x, z] of seats) {
      seat(room, x, z, Math.atan2(-x, 0.64 - z), accent);
      const px = x * 0.56;
      box(
        room,
        "#bbd6ec",
        px,
        1.111,
        z < 0 ? -0.04 : 0.53,
        0.44,
        0.03,
        0.43,
        0.012,
      );
      tube(room, accent, px + 0.2, 1.2, z < 0 ? 0.28 : 0.92, 0.087, 0.21);
    }
    tube(room, steel, 0, 1.136, 0.53, 0.206, 0.069);
    tube(room, "#39cdab", 0, 1.177, 0.53, 0.136, 0.017);
  }
  batch(room);
  return room;
}
export function avatar(i: number, secretary = false) {
  const body = new T.Group(),
    head = group(body, 0, 1.48, 0.008);
  const skin = ["#ffcd9c", "#ffdbbd", "#ca885d", "#ffce97", "#ffd5ad"][i],
    hair = ["#373248", "#6a3825", "#282b39", "#ab5128", "#5e6474"][i];
  const color = tones[i];
  box(body, color, 0, 0.958, 0, 0.706, 0.75, 0.543, 0.207);
  box(body, ivory, 0, 1.206, 0.247, 0.25, 0.14, 0.064, 0.03);
  box(head, skin, 0, 0, 0, 0.965, 0.862, 0.835, 0.315);
  box(head, hair, 0, 0.153, -0.095, 1.034, 0.819, 0.881, 0.298);
  if (secretary) {
    box(head, hair, 0, -0.124, -0.25, 1.05, 0.88, 0.67, 0.23);
    oval(head, hair, -0.35, 0.41, -0.38, 0.29, 0.31, 0.32);
    oval(head, hair, -0.55, 0.18, -0.38, 0.2, 0.36, 0.23);
    for (const side of [-1, 1]) {
      oval(head, hair, side * 0.43, 0.01, 0.156, 0.115, 0.405, 0.18);
      oval(head, "#ffd393", side * 0.51, -0.169, 0.21, 0.052);
      oval(
        head,
        "#f47a8a",
        -0.33 + side * 0.104,
        0.53,
        -0.145,
        0.127,
        0.087,
        0.087,
      ).rotation.z = 0.34 * side;
      box(
        body,
        ivory,
        side * 0.115,
        1.18,
        0.263,
        0.185,
        0.18,
        0.056,
        0.021,
      ).rotation.z = 0.69;
      oval(
        body,
        "#ff6577",
        side * 0.096,
        1.096,
        0.31,
        0.119,
        0.075,
        0.051,
      ).rotation.z = 0.28 * side;
    }
    oval(body, "#fa9aaa", 0, 1.1, 0.36, 0.052);
    tube(body, ink, 0, 0.753, 0, 0.311, 0.353, 0.414);
  }
  for (const side of [-1, 1]) {
    oval(head, skin, side * 0.46, -0.043, 0.032, 0.105, 0.123, 0.103);
    oval(
      head,
      side > 0 ? "#ef9583" : "#ee9780",
      side * 0.283,
      -0.129,
      0.392,
      0.065,
      0.031,
      0.019,
    );
    oval(head, "#211e32", side * 0.192, -0.024, 0.414, 0.043, 0.078, 0.026);
    oval(head, "#fff", side * 0.192 - 0.01, -0.004, 0.439, 0.012);
    box(
      head,
      hair,
      side * 0.193,
      0.106,
      0.42,
      0.124,
      0.03,
      0.022,
      0.009,
    ).rotation.z = -side * 0.1;
    if (i === 0 || i === 3 || i === 4) {
      const glasses = add(
        head,
        new T.TorusGeometry(0.139, 0.018, 6, 24),
        ink,
        side * 0.187,
        -0.026,
        0.44,
      );
      glasses.scale.set(1.09, 0.904, 1);
      box(head, ink, 0, 0, 0.44, 0.088, 0.03, 0.02);
    }
    if (i === 1)
      box(head, hair, side * 0.436, -0.065, -0.036, 0.165, 0.77, 0.59, 0.079);
  }
  const smile = add(
    head,
    new T.TorusGeometry(0.076, 0.014, 6, 16, 1.99),
    hair,
    0,
    -0.132,
    0.421,
  );
  smile.rotation.z = -2.56;
  for (let j = 0; j < 5; j++) {
    const h = oval(
      head,
      hair,
      -0.36 + 0.178 * j,
      0.308 + Math.sin(j * 2 + i) * 0.042,
      0.261,
      0.161,
      0.188,
      0.182,
    );
    h.rotation.z = 0.3;
  }
  if (i === 1) oval(head, hair, 0.203, 0.544, -0.188, 0.266, 0.252, 0.264);
  if (i === 2)
    for (let j = 0; j < 7; j++)
      oval(head, hair, Math.sin(j) * 0.36, 0.437, Math.cos(j) * 0.25, 0.199);
  if (i === 3) oval(head, hair, -0.23, 0.44, 0.155, 0.355, 0.229, 0.22);
  const knees: T.Group[] = [];
  const arms = [],
    legs = [];
  for (const side of [-1, 1]) {
    const arm = group(body, side * 0.343, 1.118, 0);
    oval(arm, color, 0, -0.192, 0, 0.132, 0.274, 0.132);
    oval(arm, skin, 0, -0.45, 0.054, 0.119, 0.126, 0.127);
    const leg = group(body, side * 0.194, 0.696, 0);
    const shin = group(leg, 0, -0.294, 0);
    knees.push(shin);
    box(leg, ink, 0, -0.17, 0, 0.269, 0.41, 0.282, 0.103);
    box(shin, ink, 0, -0.102, 0, 0.268, 0.37, 0.281, 0.102);
    box(shin, ivory, 0, -0.266, 0.069, 0.28, 0.239, 0.439, 0.083);
    legs.push(leg);
    arms.push(arm);
  }
  batch(head);
  const folder = group(body, -0.23, 0.952, 0.397, 0.16);
  box(folder, ink, 0, 0, 0, 0.49, 0.56, 0.077, 0.026);
  box(folder, ivory, 0, 0, 0.046, 0.42, 0.485, 0.02);
  for (let j = 0; j < 3; j++)
    box(folder, blue, 0, 0.14 - j * 0.085, 0.06, 0.32, 0.035, 0.01);
  folder.visible = false;
  return { body, head, arms, legs, knees, folder };
}
