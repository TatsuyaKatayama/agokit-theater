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
export type Entry = Omit<Show, "scenes" | "steps" | "cast">;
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
