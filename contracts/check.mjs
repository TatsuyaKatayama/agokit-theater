import Ajv from "ajv";
import { readFileSync } from "node:fs";
import schema from "./scenario.schema.json" with { type: "json" };

const ajv = new Ajv();
const fields = schema.properties.scenes.items.properties.direction.properties;
for (const spec of Object.values({
  ...fields,
  ...fields.reactions.items.properties,
})) {
  if (!spec.$ref) continue;
  const file = new URL(
    spec.$ref,
    new URL("./scenario.schema.json", import.meta.url),
  );
  ajv.addSchema(JSON.parse(readFileSync(file, "utf8")), spec.$ref);
}
const valid = ajv.compile(schema);
export function validate(show) {
  if (!valid(show)) {
    const { instancePath: path, message, params } = valid.errors[0];
    const keys = path.split("/").slice(1);
    const value = keys.reduce((v, k) => v?.[k], show);
    const event =
      keys[0] === "scenes" ? show.scenes[keys[1]]?.fact?.event : undefined;
    // Keep script text and conversation content out of diagnostics.
    const actual =
      typeof value === "number"
        ? value
        : Array.isArray(value)
          ? value.length
          : typeof value;
    throw Object.assign(
      new Error("Invalid scenario: " + path + " " + message),
      {
        detail: {
          reason: "Invalid scenario",
          event,
          path,
          actual,
          expected: message,
          limit: params.limit,
        },
      },
    );
  }
  const cast = new Set(show.cast.map((a) => a.id));
  if (cast.size !== show.cast.length) throw new Error("Duplicate cast");
  if (show.cast.some((a) => a.profile) && show.cast.some((a) => !a.profile))
    throw Error("Incomplete character sheets");
  show.steps.forEach(({ actor, parents }, i) => {
    if (
      !cast.has(actor) ||
      parents.some((p) => p >= i) ||
      new Set(parents).size !== parents.length
    )
      throw new Error("Invalid workflow edges or owner");
  });
  const events = new Map();
  show.scenes.forEach(
    ({ at, actor, step, fact, cue, direction, gapSeconds }, i) => {
      if (
        (direction?.focus !== undefined && !cast.has(direction.focus)) ||
        direction?.reactions?.some((r) => !cast.has(r.actor))
      )
        throw Error("Unknown direction target");
      if (gapSeconds !== undefined && (!i || at - show.scenes[i - 1].at <= 3))
        throw Error("Invalid intertitle");
      if (!cast.has(actor) || !show.steps[step])
        throw new Error("Unknown actor or step");
      if (
        cue?.kind === "visit" &&
        (cue.visitor === cue.target ||
          !cast.has(cue.visitor) ||
          !cast.has(cue.target) ||
          ![cue.visitor, cue.target].includes(actor))
      )
        throw new Error("Invalid visit participants");
      if (
        (cue?.kind === "meeting" || cue?.kind === "retrospective") &&
        (!cue.participants.includes(actor) ||
          cue.participants.some((id) => !cast.has(id)))
      )
        throw new Error("Invalid meeting participants");
      if (cue?.kind === "distribute") {
        const ids = cue.assignments.map((a) => a.actor);
        if (
          new Set(ids).size !== ids.length ||
          ids.some((id) => !cast.has(id) || id === actor)
        )
          throw new Error("Invalid assignments");
      }
      if (cue?.sourceEvent !== undefined) {
        const giver = events.get(cue.sourceEvent);
        if (!giver || giver !== cue.visitor) throw new Error("Invalid handoff");
      }
      if (cue?.kind === "owner" && actor !== "secretary")
        throw new Error("Only the secretary delivers to the owner");
      if (i === 0 ? at !== 0 : at <= show.scenes[i - 1].at)
        throw new Error("Invalid timeline order");
      if (events.has(fact.event)) throw new Error("Duplicate source event");
      events.set(fact.event, cast.has(fact.agent) ? fact.agent : actor);
    },
  );
  return show;
}
