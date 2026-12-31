import type { Show, Scene, Reaction } from "../../contracts/scenario";

type Point = [number, number];
export type Room = "office" | "meeting" | "retrospective" | "owner";
export const desks = [
  [-3.14, -1.8, 0.38],
  [0.68, -1.92, 0.32],
  [-1.95, 1.44, 0.28],
  [3.42, 1.47, 0.28],
];
export type Pose = {
  x: number;
  z: number;
  yaw: number;
  walk: number;
  seat: number;
  visible: boolean;
  folder?: boolean;
  task?: string;
  listening?: boolean;
};
export type Frame = {
  room: Room;
  poses: Pose[];
  speaking: boolean;
  note: string;
  fade: number;
  dispatch?: number;
};
const aisle = 0.32;
const exit: Point = [5.7, aisle];
const exits: Point[][] = [
  [
    [-1.38, -2.35],
    [-1.22, aisle],
  ],
  [
    [2.34, -2.38],
    [2.64, aisle],
  ],
  [
    [-0.76, 1.07],
    [-0.52, aisle],
  ],
  [[3.32, aisle]],
];
const visits: Point[] = [
  [-1.76, -2.17],
  [-0.68, -1.63],
  [-0.63, 1.14],
  [1.84, 1.37],
];
export const seats: Point[] = [
  [2.32, 0.4],
  [0.92, -1.04],
  [-1.07, -1.04],
  [-2.32, 0.4],
];
export const roomEntry: Point = [-4.65, 1.93];
export const ownerSeat: Point = [1.2, -0.68];
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const home = (i: number): Point => [desks[i][0], desks[i][1]];
const bearing = ([x, z]: Point, [a, b]: Point) => Math.atan2(a - x, b - z);
const blend = (a: number, b: number, t: number) =>
  a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * smooth(t);
const dist = ([x, z]: Point, [a, b]: Point) => Math.hypot(a - x, b - z);
function pose([x, z]: Point, yaw: number, seat = 0): Pose {
  return { x, z, yaw, walk: 0, seat, visible: true };
}
function routeTo(i: number, j: number): Point[] {
  const [x, z] = visits[j];
  if (i === 0 && j === 1) return [home(i), [-1.77, -2.3], [x, z]];
  if (i === 1 && j === 0) return [home(i), [-0.56, -1.56], [x, z]];
  const via: Point[] = [...exits[i]];
  if (Math.abs(via.at(-1)![0] - x) > 0.2) via.push([x, aisle]);
  return [home(i), ...via, [x, z]];
}
// Distance along a polyline determines both gait and heading, independent of frame rate.
function walk(
  points: Point[],
  progress: number,
  start: Pose,
  finish: Pose,
): Pose {
  if (progress <= 0) return start;
  if (progress >= 1) return finish;
  const lengths = points.slice(1).map((b, i) => dist(points[i], b));
  const length = lengths.reduce((a, b) => a + b, 0);
  const travel = clamp((progress - 0.075) / 0.85);
  let left = travel * length,
    index = 0;
  while (index < lengths.length - 1 && left > lengths[index])
    left -= lengths[index++];
  const a = points[index],
    b = points[index + 1],
    t = left / lengths[index];
  let yaw = bearing(a, b);
  if (index > 0 && t < 0.22)
    yaw = blend(bearing(points[index - 1], a), yaw, 0.5 + t / 0.44);
  if (index + 2 < points.length && t > 0.78)
    yaw = blend(yaw, bearing(b, points[index + 2]), (t - 0.78) / 0.44);
  yaw = blend(start.yaw, yaw, progress / 0.14);
  yaw = blend(yaw, finish.yaw, (progress - 0.86) / 0.14);
  return {
    x: a[0] + (b[0] - a[0]) * t,
    z: a[1] + (b[1] - a[1]) * t,
    yaw,
    seat:
      start.seat * (1 - smooth(progress / 0.1)) +
      finish.seat * smooth((progress - 0.9) / 0.1),
    walk:
      Math.sin(travel * length * 5.85) *
      Math.min(1, travel * 10, (1 - travel) * 10),
    visible: true,
  };
}
export function cueKey(s: Scene) {
  const cue = s.cue;
  if (!cue) return "";
  if (cue.kind === "meeting" || cue.kind === "retrospective")
    return (
      cue.kind + "/" + (s.fact.run ?? "") + "/" + cue.participants.join("/")
    );
  if (cue.kind === "visit")
    return (
      "visit/" + cue.visitor + "/" + cue.target + "/" + (cue.sourceEvent ?? "")
    );
  return cue.kind === "owner" ? "owner" : String(s.fact.event);
}
// Two linked records can be one continuous visit, even across script revisions.
function handoffFrom(report?: Scene, request?: Scene) {
  if (
    report?.cue?.kind === "visit" &&
    request?.cue?.kind === "visit" &&
    report.fact.kind === "response" &&
    request.fact.kind === "request" &&
    request.cue.sourceEvent === report.fact.event &&
    report.cue.visitor === request.cue.visitor &&
    !request.gapSeconds
  )
    return report.cue.target;
}
export function stageAt(
  show: Show,
  idx: number,
  time: number,
  end: number,
  follow = false,
): Frame {
  const scene = show.scenes[idx],
    cue = scene.cue;
  const index = (id: string) => show.cast.findIndex((a) => a.id === id);
  const poses = show.cast.map((_, i) => pose(home(i), desks[i][2], 1));
  const frame: Frame = {
    room: "office",
    poses,
    speaking: true,
    note: "",
    fade: 0,
  };
  let first = idx,
    last = idx;
  if (cue) {
    const key = cueKey(scene);
    while (
      first > 0 &&
      !show.scenes[first].gapSeconds &&
      cueKey(show.scenes[first - 1]) === key
    )
      first--;
    while (
      last + 1 < show.scenes.length &&
      !show.scenes[last + 1].gapSeconds &&
      cueKey(show.scenes[last + 1]) === key
    )
      last++;
  }
  const start = show.scenes[first].at;
  const duration =
    (show.scenes[last + 1]?.at ?? end) -
    start -
    (show.scenes[last + 1]?.gapSeconds ? 3 : 0);
  // LIVE holds on the performance, not on the first frame of the walk.
  const elapsed = follow
    ? duration * (cue?.kind === "owner" ? 0.83 : 0.59)
    : time - start;
  let t = clamp(elapsed / duration);
  const name = (id: string) => show.cast[index(id)].name;
  if (cue?.kind === "distribute") {
    const sender = poses[index(scene.actor)];
    const travel = smooth((t - 0.1) / 0.25);
    frame.dispatch = travel;
    sender.seat = 1 - smooth(Math.min(t, 1 - t) / 0.09);
    for (const a of cue.assignments) {
      const i = index(a.actor),
        recipient = poses[i];
      recipient.yaw = blend(
        recipient.yaw,
        bearing(home(i), home(index(scene.actor))),
        0.7 * smooth(t / 0.12) * smooth((0.5 - t) / 0.15),
      );
      if (travel === 1) recipient.task = a.task;
    }
    frame.note = "並列分担 · " + cue.assignments.length + "名";
    return frame;
  }
  if (cue?.kind === "review") {
    poses[index(scene.actor)].folder = true;
    frame.note =
      scene.fact.branch === "pass"
        ? "監査合格"
        : scene.fact.branch === "revise"
          ? "差戻し"
          : "監査 · 判定未確認";
    return frame;
  }
  if (!cue || cue.kind === "visit") {
    if (!cue && scene.zone === "desk") return frame;
    const i = index(cue ? cue.visitor : scene.actor);
    const j = cue ? index(cue.target) : -1;
    const from = handoffFrom(show.scenes[first - 1], show.scenes[first]);
    const onward = handoffFrom(show.scenes[last], show.scenes[last + 1]);
    const origin = from ? index(from) : -1;
    const movingOn = origin >= 0 && origin !== j;
    const returning = t > 0.5 && !onward;
    const route: Point[] =
      movingOn && !returning
        ? [
            visits[origin],
            [visits[origin][0], aisle],
            [visits[j][0], aisle],
            visits[j],
          ]
        : j >= 0
          ? routeTo(i, j)
          : [
              home(i),
              ...exits[i],
              scene.zone === "board" ? [-0.57, -2.63] : [0.73, 1.68],
            ];
    const point = route.at(-1)!;
    const pace = scene.direction?.pace ?? "normal";
    const seconds = {
      normal: 3.2,
      rush: 1.75,
      sneak: 4.1,
      trudge: 4.6,
      slow: 5.3,
    }[pace];
    const approach = origin >= 0 && origin === j ? duration : elapsed;
    const departureTime = onward ? duration : duration - elapsed;
    const progress =
      Math.min(approach, departureTime) / Math.min(seconds, duration * 0.34);
    const finish = pose(point, j >= 0 ? bearing(point, home(j)) : 0.48);
    const departure =
      movingOn && !returning
        ? pose(visits[origin], bearing(visits[origin], home(origin)))
        : poses[i];
    poses[i] = walk(route, progress, departure, finish);
    if (movingOn && !returning)
      poses[origin].yaw = blend(
        poses[origin].yaw,
        bearing(home(origin), visits[origin]),
        0.77 * (1 - smooth(progress / 0.4)),
      );
    if (returning && progress < 1)
      poses[i].yaw += Math.PI * smooth(Math.min(progress, 1 - progress) * 9);
    if (j >= 0)
      poses[j].yaw = blend(
        poses[j].yaw,
        bearing(home(j), point),
        0.77 * smooth((progress - 0.6) / 0.39),
      );
    frame.speaking = progress >= 1;
    if (j >= 0 && frame.speaking)
      poses[scene.actor === show.cast[i].id ? j : i].listening = true;
    if (cue?.sourceEvent) poses[t < 0.5 ? i : j].folder = true;
    if (onward || scene.fact.branch) poses[i].folder = true;
    if (!frame.speaking)
      frame.note = returning
        ? "自席へ移動中"
        : cue
          ? name(cue.target) + "の席へ"
          : "移動中";
    else if (cue) frame.note = name(cue.visitor) + " → " + name(cue.target);
    return frame;
  }
  const owner = cue.kind === "owner";
  if (!owner && last > first && !follow) {
    // Use the first and last turns for the walk, leaving every speaker seated for their turn.
    const enter = Math.min(9, (show.scenes[first + 1].at - start) * 0.6);
    const leave = Math.min(6, (start + duration - show.scenes[last].at) * 0.45);
    t =
      elapsed < enter
        ? 0.48 * clamp(elapsed / enter)
        : elapsed > duration - leave
          ? 1 - 0.28 * clamp((duration - elapsed) / leave)
          : 0.48 + (0.24 * (elapsed - enter)) / (duration - enter - leave);
  }
  const members = owner ? [index(scene.actor)] : cue.participants.map(index);
  const cut = owner ? 0.42 : 0.26;
  const back = owner ? 2 : 0.855;
  const endOfWalk = owner ? 0.67 : 0.48;
  const timeToLeave = owner ? 2 : 0.72;
  const outside = t >= cut && t < back;
  frame.room = outside ? cue.kind : "office";
  frame.fade =
    1 -
    smooth((Math.min(Math.abs(t - cut), Math.abs(t - back)) * duration) / 0.27);
  frame.speaking = t >= endOfWalk && t < timeToLeave;
  frame.note = owner
    ? frame.speaking
      ? "オーナーに報告"
      : "オーナーのもとへ"
    : t < endOfWalk
      ? "会議室へ移動中"
      : t < timeToLeave
        ? (cue.kind === "retrospective" ? "振り返り" : "会議中") +
          " · " +
          members.length +
          "名"
        : "オフィスへ移動中";
  const queue = [...members].sort((a, b) => [3, 1, 2, 0][a] - [3, 1, 2, 0][b]);
  for (const [i, p] of poses.entries()) {
    const order = members.indexOf(i);
    if (order === -1) {
      p.visible = !outside;
      continue;
    }
    if (!outside) {
      const lane: Point[] = [home(i), ...exits[i], exit];
      const distance = lane
        .slice(1)
        .reduce((n, q, k) => n + dist(q, lane[k]), 0);
      // Shorter routes leave first. Stagger the queue at the doorway, then reverse it on return.
      const rank = queue.indexOf(i);
      const phase = t < cut ? t / cut : (1 - t) / (1 - back);
      const arrival = 1 - 0.145 * (queue.length - rank - 1);
      const span = Math.min(arrival, distance / 12.7);
      const delay = arrival - span;
      const progress = (phase - delay) / span;
      poses[i] = walk(lane, progress, p, pose(exit, Math.PI / 2));
      poses[i].visible = progress < 1;
      if (t >= back) poses[i].yaw += Math.PI * smooth(progress * 9);
    } else {
      const point: Point = owner ? [-1.13, 0.53] : seats[order];
      const lane: Point[] = owner
        ? [roomEntry, [-2.78, 1.93], point]
        : order === 0
          ? [roomEntry, [2.38, 1.93], point]
          : order === 3
            ? [roomEntry, [-2.49, 1.93], point]
            : [roomEntry, [-2.8, 1.93], [-2.8, -1.13], point];
      const phase =
        t < timeToLeave
          ? (t - cut) / (endOfWalk - cut)
          : (back - t) / (back - timeToLeave);
      const delay = order * 0.15;
      const progress = (phase - delay) / (1 - delay);
      poses[i] = walk(
        lane,
        progress,
        pose(roomEntry, Math.PI / 2),
        pose(point, owner ? 1.13 : bearing(point, [0, 0.64]), owner ? 0 : 1),
      );
      poses[i].visible = progress >= 0;
      if (t >= timeToLeave)
        poses[i].yaw += Math.PI * smooth((1 - progress) * 9);
    }
  }
  if (frame.speaking && !owner) {
    const speaker = poses[index(scene.actor)];
    for (const i of members) {
      const p = poses[i];
      if (p === speaker) continue;
      p.listening = true;
      p.yaw = blend(p.yaw, bearing([p.x, p.z], [speaker.x, speaker.z]), 0.56);
    }
  }
  return frame;
}
export function reactionAt(
  reactions: Reaction[] | undefined,
  id: string,
  beat: number,
) {
  const item = reactions?.find(
    (r) =>
      r.actor === id &&
      beat >= (r.at ?? 0) &&
      beat < (r.at ?? 0) + (r.span ?? 1),
  );
  if (!item) return;
  return {
    ...item,
    t: (beat - (item.at ?? 0)) / (item.span ?? 1 - (item.at ?? 0)),
  };
}
export function gapTitle(seconds: number) {
  const [unit, label] =
    seconds >= 86400
      ? [86400, "日"]
      : seconds >= 3600
        ? [3600, "時間"]
        : [60, "分"];
  return "約" + Math.round(seconds / unit) + label + "後";
}
