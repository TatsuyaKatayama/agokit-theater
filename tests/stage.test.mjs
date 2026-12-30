import { test } from "node:test";
import assert from "node:assert/strict";
import { stageAt, desks } from "../frontend/stage.ts";
import { duration, indexAt } from "../frontend/model.ts";
import show from "../samples/checkout-01.json" with { type: "json" };
import { validate } from "../contracts/check.mjs";
const at = (t, follow = false) =>
  stageAt(show, indexAt(show, t), t, duration(show), follow);
const location = (p) => [p.x, p.z];
const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.9;

test("the visitor arrives before speaking; both face each other", () => {
  for (const [departure, arrival, i, j] of [
    [0, 6, 0, 1],
    [23, 28, 1, 2],
    [65, 72, 0, 2],
    [96, 100, 2, 1],
  ]) {
    assert.equal(at(departure).speaking, false);
    const frame = at(arrival);
    assert.ok(frame.speaking);
    const a = frame.poses[i],
      b = frame.poses[j];
    assert.ok(near(a, b));
    assert.equal(a.seat, 0);
    assert.equal(b.seat, 1);
    assert.ok(
      (b.x - a.x) * Math.sin(a.yaw) + (b.z - a.z) * Math.cos(a.yaw) > 0,
    );
    assert.ok(
      (a.x - b.x) * Math.sin(b.yaw) + (a.z - b.z) * Math.cos(b.yaw) > 0,
    );
  }
  assert.deepEqual(location(at(103).poses[2]), location(at(112).poses[2]));
  assert.equal(at(128).poses[2].seat, 1);
});
test("only attendees exit; nonparticipant remains at the desk", () => {
  const times = [0, 1, 2].map((i) => {
    for (let t = 35; t < 41; t += 0.02) {
      const frame = at(t);
      assert.deepEqual(location(frame.poses[3]), desks[3].slice(0, 2));
      if (frame.poses[i].x >= 4.9) return t;
    }
    throw Error("did not reach doorway");
  });
  assert.equal(new Set(times).size, 3);
  const meeting = at(47);
  assert.equal(meeting.room, "meeting");
  assert.deepEqual(
    meeting.poses.map((p) => p.visible),
    [true, true, true, false],
  );
  assert.ok(meeting.speaking);
  assert.equal(at(56).room, "office");
  assert.ok(at(56).poses.every((p) => p.visible && p.seat === 1));
});
test("secretary exits before the owner report and stays there", () => {
  assert.equal(at(175).room, "office");
  assert.ok(at(175).poses[0].x > desks[0][0]);
  for (const frame of [at(184), at(duration(show)), at(172, true)]) {
    assert.equal(frame.room, "owner");
    assert.deepEqual(
      frame.poses.map((p) => p.visible),
      [true, false, false, false],
    );
    assert.equal(frame.speaking, true);
  }
  assert.deepEqual(at(47), at(47, true));
});
test("only valid cast members can be selected", () => {
  for (const cue of [
    { kind: "visit", visitor: "secretary", target: "secretary" },
    { kind: "visit", visitor: "secretary", target: "other" },
    { kind: "meeting", participants: ["architect", "engineer"] },
    { kind: "meeting", participants: ["secretary", "secretary"] },
  ]) {
    const data = structuredClone(show);
    data.scenes[0].cue = cue;
    assert.throws(() => validate(data));
  }
  const data = structuredClone(show);
  data.scenes.at(-1).actor = "engineer";
  assert.throws(() => validate(data));
});
test("finite poses during playback and rewinding", () => {
  for (let t = duration(show); t >= 0; t -= 0.05) {
    const { poses, fade } = at(t);
    assert.ok(fade >= 0 && fade <= 1);
    for (const p of poses)
      assert.ok([p.x, p.z, p.yaw, p.seat, p.walk].every(Number.isFinite));
  }
});
