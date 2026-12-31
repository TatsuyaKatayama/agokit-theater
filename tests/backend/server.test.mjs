import { test } from "node:test";
import assert from "node:assert/strict";
import { batch, setup } from "../fixtures.mjs";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { once } from "node:events";
import WS from "ws";
import { serve, catalog, scanLibrary } from "../../backend/server.mjs";
import { publish } from "../../director/publish.mjs";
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
