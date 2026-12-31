import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import schema from "../../contracts/scenario.schema.json" with { type: "json" };
import { validate } from "../../contracts/check.mjs";
import sample from "../../samples/checkout-01.json" with { type: "json" };

test("catalog options match the player types and pass scenario validation", async () => {
  const source = ts.createSourceFile(
    "scenario.ts",
    await readFile("contracts/scenario.ts", "utf8"),
    ts.ScriptTarget.Latest,
  );
  const direction =
    schema.properties.scenes.items.properties.direction.properties;
  const fields = { ...direction, ...direction.reactions.items.properties };
  for (const [name, spec] of Object.entries(fields)) {
    if (!spec.$ref) continue;
    const file = new URL(
      spec.$ref,
      new URL("../../contracts/scenario.schema.json", import.meta.url),
    );
    const { oneOf } = JSON.parse(await readFile(file, "utf8"));
    const inReaction = name in direction.reactions.items.properties;
    const type = source.statements.find(
      (item) =>
        ts.isTypeAliasDeclaration(item) &&
        item.name.text === (inReaction ? "Reaction" : "Direction"),
    );
    const field = type.type.members.find((m) => m.name.text === name);
    const supported = field.type.types.map((t) => t.literal.text);
    assert.deepEqual(
      oneOf.map((option) => option.const).sort(),
      supported.sort(),
      name,
    );
    for (const option of oneOf) {
      assert.ok(option.title.trim());
      const show = structuredClone(sample);
      const value = { [name]: option.const };
      show.scenes[0].direction = inReaction
        ? { reactions: [{ actor: show.cast[0].id, ...value }] }
        : value;
      validate(show);
    }
  }
});
