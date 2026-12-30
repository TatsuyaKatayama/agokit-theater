export type Actor = { id: string; name: string };
export type Cue =
  | { kind: "visit"; visitor: string; target: string; sourceEvent?: number }
  | { kind: "review" }
  | { kind: "distribute"; assignments: { actor: string; task: string }[] }
  | {
      kind: "retrospective";
      participants: string[];
      keep: string;
      problem: string;
      try: string;
    }
  | { kind: "meeting"; participants: string[] }
  | { kind: "owner" };
export type Scene = {
  gapSeconds?: number;
  cue?: Cue;
  at: number;
  step: number;
  actor: string;
  speech: string;
  cut?: string;
  state: "idle" | "working" | "talking" | "waiting";
  zone: "desk" | "board" | "table";
  fact: {
    event: number;
    kind: string;
    text: string;
    job: number;
    jobLink?: "run";
    parent?: number;
    run?: string;
    session?: number;
    source?: number;
    agent?: string;
    actor?: string;
    workflow?: string;
    operation?: string;
    stage?: string;
    branch?: "pass" | "revise";
    time?: string;
    status?: string;
    content?: string;
  };
};
export type Show = {
  schema: 1;
  id: string;
  org: string;
  project: string;
  title: string;
  job: number;
  director: string;
  by: string;
  revision: number;
  live: boolean;
  sample: boolean;
  summary: string;
  cast: Actor[];
  steps: { title: string; actor: string; parents: number[] }[];
  scenes: Scene[];
};
export type Entry = Omit<Show, "scenes" | "steps" | "cast"> & {
  cacheTag?: string;
};
export const colors = ["#3974E7", "#8A60CE", "#119585", "#E78A36"];
export const clock = (n: number) =>
  [
    ...(n >= 3600 ? [Math.floor(n / 3600)] : []),
    Math.floor((n % 3600) / 60),
    Math.floor(n % 60),
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
export const indexAt = (show: Show, t: number) =>
  Math.max(
    0,
    show.scenes.findLastIndex((s) => s.at <= t),
  );
export const duration = (show: Show) => {
  const last = show.scenes.at(-1)!;
  return (
    last.at +
    (last.cue?.kind === "meeting" || last.cue?.kind === "retrospective"
      ? 24
      : last.cue?.kind === "owner"
        ? 14
        : 8)
  );
};
export const identity = (s: Entry) => [s.org, s.project, s.job].join("/");
export const series = (s: Entry) => identity(s) + "/" + s.director;

export function indexLibrary(list: Entry[]) {
  const byId = new Map<string, Entry>(),
    latest = new Map<string, Entry>();
  const groups = new Map<string, Entry[]>();
  for (const entry of list) {
    byId.set(entry.id, entry);
    const key = series(entry);
    const versions = groups.get(key) ?? [];
    versions.push(entry);
    groups.set(key, versions);
  }
  const versions = new Map<string, Entry[]>(),
    projects = new Map<string, Entry>();
  for (const [key, items] of groups) {
    items.sort((a, b) => b.revision - a.revision);
    const head = items[0],
      project = identity(head);
    latest.set(key, head);
    const all = versions.get(project) ?? [];
    all.push(...items);
    versions.set(project, all);
    // Revision numbers only have meaning within one director's series.
    const current = projects.get(project);
    if (!current || (head.live && !current.live)) projects.set(project, head);
  }
  return { byId, latest, versions, projects: [...projects.values()] };
}

export function advance(
  show: Show,
  t: number,
  end: number,
  seconds: number,
  speed: number,
  skip: boolean,
) {
  const i = indexAt(show, t),
    current = show.scenes[i],
    next = show.scenes[i + 1]?.at;
  const position = Math.min(end, t + seconds * speed);
  if (
    skip &&
    next !== undefined &&
    !current.cue &&
    next - current.at > 7 &&
    position >= current.at + 3 &&
    next - t > 4
  )
    return Math.max(next, position);
  return position;
}
