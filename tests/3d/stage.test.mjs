import { test } from "node:test";
import assert from "node:assert/strict";
import {
  stageAt,
  desks,
  gapTitle,
  reactionAt,
} from "../../frontend/3d/stage.ts";
import { duration, indexAt } from "../../frontend/playback.ts";
import show from "../../samples/checkout-01.json" with { type: "json" };
import { validate } from "../../contracts/check.mjs";
const at = (t, follow = false) =>
  stageAt(show, indexAt(show, t), t, duration(show), follow);
const location = (p) => [p.x, p.z];
test("report to the requester and continue directly to the next desk", () => {
  const visit = (kind, event, target, sourceEvent) => ({
    actor: "architect",
    at: event === 1 ? 0 : 10,
    fact: { kind, event },
    cue: { kind: "visit", visitor: "architect", target, sourceEvent },
  });
  const report = visit("response", 1, "secretary");
  const next = visit("request", 2, "reviewer", 1);
  const run = { ...show, scenes: [report, next] };
  const frame = (t) => stageAt(run, t < 10 ? 0 : 1, t, 20);
  const actor = (t) => frame(t).poses[1];
  assert.equal(frame(5).poses[0].seat, 1);
  assert.equal(frame(5).poses[0].listening, true);
  assert.deepEqual(location(actor(9.99)), location(actor(10)));
  assert.equal(frame(11).speaking, false);
  assert.ok(frame(15).poses[3].listening);
  assert.equal(actor(20).seat, 1);
  for (let t = 5; t <= 15; t += 0.25) assert.equal(actor(t).seat, 0);
  next.cue.target = "secretary";
  assert.equal(frame(10).speaking, true);
  assert.deepEqual(location(actor(5)), location(actor(15)));
  next.gapSeconds = 60;
  assert.equal(actor(10).seat, 1);
  delete next.gapSeconds;
  next.cue.sourceEvent = 99;
  assert.equal(actor(10).seat, 1);
  run.scenes.pop();
  assert.equal(stageAt(run, 0, 10, 10).poses[1].seat, 1);
});
test("each meeting speaker has time in the same room; effects use the replay clock", () => {
  const m = show.scenes.find((s) => s.cue?.kind === "meeting");
  const run = {
    ...show,
    scenes: ["architect", "engineer", "secretary", "architect"].map(
      (actor, i) => ({ ...m, actor, at: i * 14 }),
    ),
  };
  for (let i = 0; i < 4; i++) {
    const f = stageAt(run, i, i * 14 + (i === 0 ? 9 : 6), 56);
    assert.equal(f.room, "meeting");
    assert.ok(f.speaking);
    assert.equal(f.poses.filter((p) => p.listening).length, 2);
  }
  assert.equal(gapTitle(300), "約5分後");
  assert.equal(gapTitle(172800), "約2日後");
  const r = [{ actor: "architect", effect: "bulb", at: 0.25, span: 0.5 }];
  assert.equal(reactionAt(r, "architect", 0.5).t, 0.5);
  assert.equal(reactionAt(r, "architect", 0.9), undefined);
  assert.equal(reactionAt(r, "engineer", 0.5), undefined);
});
const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < 1.9;

test("the visitor arrives before speaking; both face each other", () => {
  for (const [departure, arrival, i, j] of [
    [0, 6, 0, 1],
    [23, 28, 1, 2],
    [65, 72, 1, 2],
    [152, 157, 2, 3],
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
test("handoff, concurrent assignments, evidence and retrospective survive seeking", () => {
  assert.ok(at(157).poses[2].folder);
  assert.ok(at(163).poses[3].folder);
  assert.ok(at(131).dispatch > 0 && at(131).dispatch < 1);
  assert.deepEqual(
    at(137).poses.map((p) => p.task),
    [undefined, "エラー文言の確認", "入力の境界値試験", undefined],
  );
  assert.equal(at(170).note, "監査合格");
  const data = structuredClone(show),
    idx = indexAt(data, 170);
  delete data.scenes[idx].fact.branch;
  data.scenes[idx].fact.status = "completed";
  assert.equal(
    stageAt(data, idx, 170, duration(data)).note,
    "監査 · 判定未確認",
  );
  assert.equal(at(194).room, "retrospective");
  assert.equal(
    at(194).poses.filter((p) => p.visible && p.seat === 1).length,
    4,
  );
  assert.equal(at(168).poses.filter((p) => p.task).length, 0);
});
test("secretary exits before the owner report and stays there", () => {
  const start = show.scenes.at(-1).at;
  assert.equal(at(start + 3).room, "office");
  assert.ok(at(start + 3).poses[0].x > desks[0][0]);
  for (const frame of [at(start + 12), at(duration(show)), at(start, true)]) {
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
    {
      kind: "visit",
      visitor: "secretary",
      target: "engineer",
      sourceEvent: 104,
    },
    { kind: "review", branch: "pass" },
    {
      kind: "distribute",
      assignments: [
        { actor: "engineer", task: "A" },
        { actor: "engineer", task: "B" },
      ],
    },
    {
      kind: "retrospective",
      participants: ["secretary", "unknown"],
      keep: "K",
      problem: "P",
      try: "T",
    },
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
