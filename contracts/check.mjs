import Ajv from "ajv";
import schema from "./scenario.schema.json" with { type: "json" };

const valid = new Ajv().compile(schema);
export function validate(show) {
  if (!valid(show))
    throw new Error(
      "Invalid scenario: " +
        valid.errors[0].instancePath +
        " " +
        valid.errors[0].message,
    );
  const cast = new Set(show.cast.map((a) => a.id));
  if (cast.size !== show.cast.length) throw new Error("Duplicate cast");
  show.steps.forEach(({ actor, parents }, i) => {
    if (
      !cast.has(actor) ||
      parents.some((p) => p >= i) ||
      new Set(parents).size !== parents.length
    )
      throw new Error("Invalid workflow edges or owner");
  });
  const events = new Set();
  show.scenes.forEach(({ at, actor, step, fact }, i) => {
    if (!cast.has(actor) || !show.steps[step])
      throw new Error("Unknown actor or step");
    if (i === 0 ? at !== 0 : at <= show.scenes[i - 1].at)
      throw new Error("Invalid timeline order");
    if (events.has(fact.event)) throw new Error("Duplicate source event");
    events.add(fact.event);
  });
  return show;
}
