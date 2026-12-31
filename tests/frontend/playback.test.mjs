import { test } from "node:test";
import assert from "node:assert/strict";
import {
  indexLibrary,
  identity,
  series,
  advance,
  duration,
} from "../../frontend/playback.ts";
import show from "../../samples/checkout-01.json" with { type: "json" };

test("only the newest revision of each production determines project status", () => {
  const old = { ...show, id: "old", live: true, revision: 9 };
  const current = { ...old, id: "current", live: false, revision: 10 };
  const other = { ...old, id: "alt", director: "other", revision: 1 };
  const library = indexLibrary([old, current]);
  assert.deepEqual(library.projects, [current]);
  assert.equal(library.latest.get(series(old)), current);
  assert.deepEqual(library.versions.get(identity(old)), [current, old]);
  assert.equal(library.byId.get("old"), old);
  assert.deepEqual(indexLibrary([current, old, other]).projects, [other]);
});
test("equal titles and job numbers from separate projects stay distinct", () => {
  const list = [
    show,
    { ...show, id: "a", org: "demo2" },
    { ...show, id: "b", project: "x" },
    { ...show, id: "c", job: 302 },
  ];
  assert.deepEqual(indexLibrary(list).projects, list);
  assert.deepEqual(indexLibrary([]).projects, []);
});
test("playback clock respects speed, skips only unchoreographed gaps and stops at the end", () => {
  const end = duration(show);
  for (const speed of [1, 2, 5, 10, 30, 60]) {
    assert.equal(advance(show, 2, end, 0.5, speed, false), 2 + 0.5 * speed);
    assert.equal(advance(show, end - 0.1, end, 0.5, speed, false), end);
  }
  assert.equal(advance(show, 79, end, 3, 1, true), 96);
  assert.equal(advance(show, 79, end, 3, 1, false), 82);
  assert.equal(advance(show, 96, end, 4, 1, true), 100);
});
