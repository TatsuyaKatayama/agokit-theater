import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const meta = {
  org: "example",
  project: "case",
  job: 1,
  director: "studio",
  by: "標準",
  title: "仕様相談",
  live: true,
  cast: [{ id: "lead", name: "設計" }],
  steps: [{ title: "設計", actor: "lead", parents: [] }],
};
export function batch(event = 1, director = "studio") {
  const record = {
    event,
    job: 1,
    kind: "request",
    time: "2026-01-01T00:00:0" + event + "Z",
    step: 0,
    content: "missing",
    text: "request",
  };
  const script = {
    actor: "lead",
    speech: "方針を決めましょう",
    event,
    state: "talking",
    zone: "desk",
  };
  return {
    meta: { ...meta, director },
    records: [record],
    draft: { summary: "設計中", scenes: [script] },
  };
}
export async function setup(t) {
  const path = await mkdtemp(join(tmpdir(), "theater-test-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
