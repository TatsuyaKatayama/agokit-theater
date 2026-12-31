import { test } from "node:test";
import assert from "node:assert/strict";
import { batch } from "../fixtures.mjs";
import { compose } from "../../director/publish.mjs";
import { validate } from "../../contracts/check.mjs";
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
