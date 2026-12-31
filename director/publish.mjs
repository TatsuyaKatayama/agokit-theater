import { validate } from "../contracts/check.mjs";
import {
  readFile,
  mkdir,
  lstat,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export function compose({ meta, records, draft }, previous) {
  const { org, project, job, director, by, title, live, steps, cast } = meta;
  const key = JSON.stringify([org, project, job, director]);
  const roles = cast.map(({ id, name }) => ({ id, name }));
  let actors = roles;
  if (previous) {
    validate(previous);
    const p = previous;
    if (
      JSON.stringify([p.org, p.project, p.job, p.director]) !== key ||
      !isDeepStrictEqual(
        roles,
        p.cast.map(({ id, name }) => ({ id, name })),
      ) ||
      !isDeepStrictEqual(steps, p.steps)
    )
      throw Error("Source, cast or workflow changed");
    if (draft.characters !== undefined)
      throw Error("Character sheets are fixed for this production");
    actors = p.cast;
  } else if (draft.characters !== undefined) {
    const sheets = draft.characters;
    if (
      !sheets ||
      Array.isArray(sheets) ||
      typeof sheets !== "object" ||
      Object.keys(sheets).length !== roles.length ||
      roles.some((a) => !Object.hasOwn(sheets, a.id))
    )
      throw Error("Character sheets must match cast");
    actors = roles.map((a) => ({ ...a, profile: sheets[a.id] }));
  }
  const revision = (previous?.revision ?? 0) + 1;
  const id =
    "play-" +
    createHash("sha256").update(key).digest("hex").slice(0, 24) +
    "-" +
    revision;
  if (!Array.isArray(draft.scenes) || !draft.scenes.length)
    throw Error("No scenes");
  const scenes = [...(previous?.scenes ?? [])];
  const facts = new Map(records.map((row) => [row.event, row]));
  for (const {
    event,
    actor,
    state,
    zone,
    speech,
    cut,
    cue,
    direction,
  } of draft.scenes) {
    const source = facts.get(event);
    const last = scenes.at(-1);
    if (!source || event <= (last?.fact.event ?? 0))
      throw Error("Unexpected or repeated event");
    const { step, ...fact } = source;
    if (!Number.isFinite(Date.parse(fact.time)))
      throw Error("Missing timestamp");
    const elapsed = last
      ? Math.round((Date.parse(fact.time) - Date.parse(last.fact.time)) / 1000)
      : 0;
    const gapSeconds = elapsed >= 60 ? elapsed : 0;
    const floor =
      last?.cue?.kind === "meeting" || last?.cue?.kind === "retrospective"
        ? 24
        : last?.cue?.kind === "owner"
          ? 14
          : last?.cue
            ? 9
            : 1;
    const at = last
      ? last.at + Math.max(floor, Math.min(15, elapsed)) + (gapSeconds ? 3 : 0)
      : 0;
    scenes.push({
      actor,
      state,
      zone,
      speech,
      ...(cut === undefined ? {} : { cut }),
      ...(cue === undefined ? {} : { cue }),
      ...(direction === undefined ? {} : { direction }),
      ...(gapSeconds ? { gapSeconds } : {}),
      step,
      fact,
      at,
    });
  }
  return validate({
    schema: 1,
    id,
    org,
    project,
    title,
    job,
    director,
    by,
    revision,
    live,
    sample: false,
    summary: draft.summary,
    cast: actors,
    steps,
    scenes,
  });
}

async function prepare(folder, payload) {
  const name = payload.previous;
  if (name && !/^play-[a-f0-9]{24}-[1-9][0-9]*$/.test(name))
    throw Error("Invalid previous id");
  const previous = name
    ? JSON.parse(await readFile(join(folder, name + ".json"), "utf8"))
    : undefined;
  return compose(payload, previous);
}

export async function publish(folder, payload) {
  await mkdir(folder, { recursive: true });
  const show = await prepare(folder, payload);
  const tmp = join(folder, randomUUID() + ".tmp");
  const file = join(folder, show.id + ".json");
  const lock = file + ".lock";
  await writeFile(lock, "", { flag: "wx" });
  try {
    const existing = await lstat(file).catch((err) => {
      if (err.code !== "ENOENT") throw err;
    });
    if (existing)
      throw Object.assign(Error("Version already published"), {
        code: "EEXIST",
      });
    await writeFile(tmp, JSON.stringify(show), { flag: "wx" });
    await rename(tmp, file);
  } finally {
    await unlink(lock);
  }
  return show.id;
}
if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;
  try {
    const folder = process.argv[2];
    const payload = JSON.parse(input);
    if (process.argv[3] === "--check") {
      console.log((await prepare(folder, payload)).id);
    } else {
      console.log(await publish(folder, payload));
    }
  } catch (error) {
    const reason =
      error.code ??
      (error instanceof SyntaxError ? "Invalid JSON" : error.message);
    console.error(JSON.stringify(error.detail ?? { reason }));
    process.exitCode = 1;
  }
}
