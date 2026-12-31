import { test } from "node:test";
import assert from "node:assert/strict";
import { batch, setup } from "../fixtures.mjs";
import { catalog } from "../../backend/server.mjs";
import { compose, publish } from "../../director/publish.mjs";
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
