export type CharacterProfile = {
  personality: string;
  voice: string;
  gesture: string;
  example: string;
};
export type Actor = { id: string; name: string; profile?: CharacterProfile };
export type Reaction = {
  actor: string;
  motion?:
    | "jump"
    | "cheer"
    | "bow"
    | "nod"
    | "despair"
    | "clap"
    | "point"
    | "think"
    | "fold";
  emotion?: "happy" | "angry" | "sad" | "surprise" | "confused" | "nervous";
  effect?:
    | "bulb"
    | "petals"
    | "cloud"
    | "volcano"
    | "lightning"
    | "flame"
    | "sparkle"
    | "sweat"
    | "spiral"
    | "question"
    | "ghost"
    | "glint";
  at?: number;
  span?: number;
  power?: number;
};
export type Direction = {
  camera?: "wide" | "close" | "pair" | "follow";
  focus?: string;
  pace?: "normal" | "rush" | "sneak" | "trudge" | "slow";
  screen?: "lines" | "fade" | "confetti";
  reactions?: Reaction[];
};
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
  direction?: Direction;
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
