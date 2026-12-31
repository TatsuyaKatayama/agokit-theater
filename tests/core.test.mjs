import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import WS from "ws";
import { serve, catalog, scanLibrary } from "../backend/server.mjs";
import { compose, publish } from "../director/publish.mjs";
import { validate } from "../contracts/check.mjs";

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
function batch(event = 1, director = "studio") {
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
async function setup(t) {
  const path = await mkdtemp(join(tmpdir(), "theater-test-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
test("alternate scripts use identical facts", async () => {
  const [a, b, c] = [...(await catalog("samples")).values()];
  assert.equal(a.job, b.job);
  assert.notEqual(a.director, b.director);
  assert.notDeepEqual(a.cast[0].profile, b.cast[0].profile);
  assert.equal(c.cast[0].profile, undefined);
  assert.deepEqual(
    a.scenes.map((s) => s.fact),
    b.scenes.map((s) => s.fact),
  );
  assert.notEqual(a.scenes[0].speech, b.scenes[0].speech);
  assert.notEqual(a.project, c.project);
});
test("a Director owns one immutable sheet per cast role, scoped to the production", () => {
  const first = batch();
  const lead = {
    personality: "慎重",
    voice: "短く",
    gesture: "頷く",
    example: "確認します。",
  };
  first.draft.characters = { lead };
  const a = compose(first);
  assert.deepEqual(a.cast[0].profile, lead);
  assert.deepEqual(compose(batch(2), a).cast, a.cast);
  assert.equal(compose(batch(1, "comedy")).cast[0].profile, undefined);
  assert.throws(() => compose(first, a), /fixed/);
  first.draft.characters = { other: lead };
  assert.throws(() => compose(first), /match cast/);
  first.draft.characters = { lead: { ...lead, voice: " " } };
  assert.throws(() => compose(first), /Invalid scenario/);
});
test("reject unknown actor, duplicate evidence, broken DAG or leaked body", () => {
  const show = compose(batch());
  assert.throws(() =>
    validate({ ...show, cast: [{ id: "diff", name: "another" }] }),
  );
  assert.throws(() =>
    validate({ ...show, scenes: [...show.scenes, ...show.scenes] }),
  );
  assert.throws(() =>
    validate({ ...show, steps: [{ ...show.steps[0], parents: [0] }] }),
  );
  show.scenes[0].fact.body = "private";
  assert.throws(() => validate(show));
});
test("only trusted input supplies facts, times and owner", () => {
  const a = batch();
  Object.assign(a.draft.scenes[0], {
    at: 100,
    step: 12,
    fact: { kind: "fake" },
  });
  const show = compose(a);
  assert.equal(show.scenes[0].fact.kind, "request");
  assert.equal(show.scenes[0].at, 0);
  assert.throws(() => compose(batch(1), show));
  assert.throws(() => compose(batch(2, "foreign"), show));
  a.draft.scenes[0].event = 9;
  assert.throws(() => compose(a));
});
test("waiting time is compressed across revisions while evidence keeps wall time", () => {
  const prior = compose(batch()),
    b = batch(2);
  b.records[0].time = "2026-01-01T00:05:01Z";
  const latest = compose(b, prior);
  assert.equal(latest.scenes[1].gapSeconds, 300);
  assert.equal(latest.scenes[1].at, 18);
  assert.equal(latest.scenes[1].fact.time, b.records[0].time);
  assert.deepEqual(latest.scenes[0], prior.scenes[0]);
});
test("publication preserves director and immutable revisions", async (t) => {
  const path = await setup(t);
  const first = await publish(path, batch());
  await assert.rejects(publish(path, batch()), { code: "EEXIST" });
  const next = await publish(path, { ...batch(3), previous: first });
  const alt = await publish(path, batch(1, "comedy"));
  const lib = await catalog(path);
  assert.equal(lib.size, 3);
  assert.equal(lib.get(first).scenes.length, 1);
  assert.equal(lib.get(next).scenes[1].at, 2);
  assert.equal(lib.get(alt).revision, 1);
});
test(
  "local read-only API announces validated publication",
  { timeout: 9000 },
  async (t) => {
    const path = await setup(t);
    const server = await serve({ port: 0, folder: path });
    const host = "127.0.0.1:" + server.address().port;
    const base = "http://" + host;
    const ws = new WS("ws://" + host + "/updates");
    t.after(() => {
      ws.terminate();
      server.close();
    });
    await once(ws, "message");
    const ready = once(ws, "message");
    const id = await publish(path, batch());
    assert.equal(String((await ready)[0]), "catalog");
    const entries = await (await fetch(base + "/api/shows")).json();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].scenes, undefined);
    assert.equal(
      (await (await fetch(base + "/api/shows/" + id)).json()).scenes.length,
      1,
    );
    assert.equal(
      (await fetch(base + "/api/shows", { method: "POST" })).status,
      403,
    );
    assert.equal(
      (
        await fetch(base + "/api/shows", {
          headers: { Origin: "http://other.invalid" },
        })
      ).status,
      403,
    );
    assert.equal((await fetch(base + "/api/shows/unknown")).status, 404);
    assert.equal((await fetch(base + "/package.json")).status, 404);
  },
);
test("invalid archive fails closed", async (t) => {
  const path = await setup(t);
  await writeFile(join(path, "bad.json"), "{}");
  await assert.rejects(catalog(path));
});
test("catalog reuses unchanged scripts, invalidates replacements and rejects ambiguous revisions", async (t) => {
  const path = await setup(t);
  const id = await publish(path, batch());
  const initial = await scanLibrary(path);
  assert.equal(await scanLibrary(path, initial), initial);
  const alt = await publish(path, batch(1, "comedy"));
  const next = await scanLibrary(path, initial);
  assert.equal(next.shows.get(id), initial.shows.get(id));
  assert.equal(next.entries.get(id).cacheTag, initial.entries.get(id).cacheTag);
  assert.ok(next.shows.has(alt));
  const copy = { ...initial.shows.get(id), id: "copy" };
  await writeFile(join(path, "copy.json"), JSON.stringify(copy));
  await assert.rejects(scanLibrary(path, next), /Duplicate scenario version/);
  assert.equal(next.shows.size, 2);
  await rm(join(path, "copy.json"));
  await rm(join(path, alt + ".json"));
  await writeFile(
    join(path, id + ".json"),
    JSON.stringify({ ...initial.shows.get(id), title: "変更後のサンプル" }),
  );
  const changed = await scanLibrary(path, next);
  assert.equal(changed.shows.size, 1);
  assert.notEqual(
    changed.entries.get(id).cacheTag,
    next.entries.get(id).cacheTag,
  );
  assert.equal(changed.shows.get(id).title, "変更後のサンプル");
});
