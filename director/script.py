"""Local KAS writer. Read the script on stdin, write only the assigned file."""

import json
import math
from pathlib import Path
import sys

# ECMAScript whitespace for the profile schema's /\S/ (differs from str.isspace).
JS_SPACE = "\t\n\v\f\r \xa0\u1680\u2028\u2029\u202f\u205f\u3000\ufeff" + "".join(
    chr(i) for i in range(0x2000, 0x200b)
)


def public_catalog(catalog):
    return {k: v for k, v in catalog.items() if not k.startswith("_")}


class InvalidPresentation(ValueError):
    def __init__(self, event, path, actual, expected):
        self.detail = dict(event=event, path=path, actual=actual, expected=expected)
        super().__init__(f"event={event} {path}: {actual} / {expected}")


def validate_field(value, rule, catalog, path, event=None):
    """Evaluate only the schema subset accepted by direct.direction_catalog."""
    key = path.rsplit(".", 1)[-1]

    def reject(actual, expected):
        raise InvalidPresentation(event, path, actual, expected)

    if "$ref" in rule:
        choices = catalog[key]
        if not isinstance(value, str) or value not in choices:
            reject(str(value)[:48], "未登録。候補 " + ", ".join(choices))
        return
    kind = rule["type"]
    if kind == "object":
        if not isinstance(value, dict):
            reject(type(value).__name__, kind)
        fields = rule["properties"]
        if set(value) - fields.keys() or set(rule.get("required", [])) - value.keys():
            reject("項目不正", list(fields))
        for name, item in value.items():
            validate_field(item, fields[name], catalog, path + "." + name, event)
    elif kind == "array":
        if not isinstance(value, list):
            reject(type(value).__name__, kind)
        if len(value) > rule["maxItems"]:
            reject(len(value), {"maxItems": rule["maxItems"]})
        for i, item in enumerate(value):
            validate_field(item, rule["items"], catalog, f"{path}[{i}]", event)
    elif kind == "number":
        if type(value) not in (int, float) or (type(value) is float and not math.isfinite(value)):
            reject(type(value).__name__, "finite number")
        if (value < rule.get("minimum", -math.inf)
                or value > rule.get("maximum", math.inf)
                or value <= rule.get("exclusiveMinimum", -math.inf)
                or value >= rule.get("exclusiveMaximum", math.inf)):
            reject(value, rule)
    elif kind == "string":
        if not isinstance(value, str):
            reject(type(value).__name__, kind)
        if (not rule.get("minLength", 0) <= len(value) <= rule.get("maxLength", math.inf)
                or ("pattern" in rule and not value.strip(JS_SPACE))):
            reject(f"{len(value)}文字", rule)
        if path.startswith("direction.") and key in ("actor", "focus"):
            if value not in catalog["_cast"]:
                reject(value[:48], catalog["_cast"])
    else:
        reject(kind, "未対応の提出制約")


def customize(brief, draft, catalog):
    """Apply presentation changes to trusted actions after preflight."""
    rules = catalog["_rules"]
    fields = {"summary", "changes"}
    if not isinstance(draft, dict):
        raise ValueError("Invalid draft")
    if "cast" in brief:
        sheets = draft.get("characters")
        ids = {a["id"] for a in brief["cast"]}
        if not isinstance(sheets, dict) or set(sheets) != ids:
            raise ValueError("characters は全配役のIDを一度ずつ指定してください")
        for actor, sheet in sheets.items():
            validate_field(sheet, rules["profile"], catalog, "characters." + actor)
        fields.add("characters")
    if set(draft) != fields or not isinstance(draft["changes"], list):
        raise ValueError("Invalid draft fields. characters は初回だけ提出してください")
    validate_field(draft["summary"], rules["summary"], catalog, "summary")
    if not draft["summary"].strip():
        raise ValueError("Invalid summary")
    scenes = {
        s["event"]: {k: v for k, v in s.items() if k not in ("step", "context")}
        for s in brief["actions"]
    }
    seen = set()
    for patch in draft["changes"]:
        event = patch.get("event") if isinstance(patch, dict) else None
        if type(event) is not int or event not in scenes or event in seen:
            raise ValueError("Unknown or duplicate event")
        seen.add(event)
        if set(patch) - {"event", "speech", "cut", "direction"}:
            raise ValueError("Cannot edit business actions")
        for field in ("speech", "cut", "direction"):
            if field in patch:
                validate_field(patch[field], rules[field], catalog, field, event)
        scenes[event].update(patch)
    result = dict(summary=draft["summary"], scenes=list(scenes.values()))
    if "characters" in draft:
        result["characters"] = draft["characters"]
    return result


def check(brief, draft):
    if set(draft) != {"summary", "scenes"}:
        raise ValueError("summary and scenes required")
    if not isinstance(draft["summary"], str) or not 1 <= len(draft["summary"]) <= 300:
        raise ValueError("Invalid summary")
    if not isinstance(draft["scenes"], list) or not draft["scenes"]:
        raise ValueError("No scenes")
    events = {row["event"]: row for row in brief["records"]}
    previous = -1
    actors = {a["id"] for a in brief["cast"]}
    senders = {
        s["event"]: s["agent"] if s.get("agent") in actors else s["actor"]
        for s in brief.get("previous_events", [])
    }
    for scene in draft["scenes"]:
        event = scene["event"]
        if type(event) is not int or event not in events or event <= previous:
            raise ValueError("Use each selected event once, in record order")
        if set(scene) - {"event", "actor", "state", "zone", "speech", "cut", "cue"}:
            raise ValueError("Unexpected field")
        if scene["actor"] not in actors or scene["state"] not in (
            "idle",
            "working",
            "talking",
            "waiting",
        ):
            raise ValueError("Invalid actor or state")
        if scene["zone"] not in ("desk", "board", "table"):
            raise ValueError("Invalid zone")
        if "cue" in scene:
            cue = scene["cue"]
            if cue.get("kind") == "visit" and set(cue) - {"sourceEvent"} == {
                "kind",
                "visitor",
                "target",
            }:
                group = [cue["visitor"], cue["target"]]
                if "sourceEvent" in cue:
                    source = cue["sourceEvent"]
                    if (
                        type(source) is not int
                        or not 0 < source < event
                        or senders.get(source) != group[0]
                    ):
                        raise ValueError("Invalid handoff")
            elif cue == {"kind": "review"}:
                group = None
            elif cue.get("kind") == "distribute" and set(cue) == {
                "kind",
                "assignments",
            }:
                tasks = cue["assignments"]
                if (
                    not isinstance(tasks, list)
                    or not 2 <= len(tasks) <= 3
                    or any(
                        set(a) != {"actor", "task"}
                        or not isinstance(a["task"], str)
                        or not 1 <= len(a["task"]) <= 12
                        for a in tasks
                    )
                ):
                    raise ValueError("Invalid assignments")
                group = [scene["actor"]] + [a["actor"] for a in tasks]
            elif cue.get("kind") == "retrospective" and set(cue) == {
                "kind",
                "participants",
                "keep",
                "problem",
                "try",
            }:
                if any(
                    not isinstance(cue[k], str) or not 1 <= len(cue[k]) <= 18
                    for k in ("keep", "problem", "try")
                ):
                    raise ValueError("Invalid notes")
                group = cue["participants"]
            elif cue.get("kind") == "meeting" and set(cue) == {"kind", "participants"}:
                group = cue["participants"]
            elif cue == {"kind": "owner"} and scene["actor"] == "secretary":
                group = None
            else:
                raise ValueError("Invalid cue")
            if cue["kind"] not in ("owner", "review") and (
                not isinstance(group, list)
                or len(group) < 2
                or len(set(group)) != len(group)
                or scene["actor"] not in group
                or not set(group) <= actors
            ):
                raise ValueError("Invalid participants")
        for name, limit in (("speech", 88), ("cut", 32)):
            if name == "cut" and name not in scene:
                continue
            if not isinstance(scene[name], str) or not 1 <= len(scene[name]) <= limit:
                raise ValueError("Invalid " + name)
        agent = events[event].get("agent")
        senders[event] = agent if agent in actors else scene["actor"]
        previous = event
    return draft


if __name__ == "__main__":
    folder = Path(__file__).resolve().parent
    brief = json.loads((folder / "brief.json").read_bytes())
    if len(sys.argv) > 1 and sys.argv[1] in (
        "--actions",
        "--history",
        "--script",
        "--catalog",
        "--characters",
    ):
        key = sys.argv[1][2:]
        if key == "catalog":
            data = public_catalog(json.loads((folder / "catalog.json").read_bytes()))
        elif key == "actions":
            data = brief[key]
        else:
            data = json.loads((folder / "context.json").read_bytes())[key]
        if key == "characters" and len(sys.argv) > 2:
            data = {actor: data[actor] for actor in sys.argv[2:] if actor in data}
        elif len(sys.argv) > 2 and key != "catalog":
            data = [s for s in data if str(s["event"]) in sys.argv[2:]]
        print(json.dumps(data, ensure_ascii=False))
        sys.exit(0)
    draft = json.load(sys.stdin)
    if "actions" in brief:
        try:
            customize(brief, draft, json.loads((folder / "catalog.json").read_bytes()))
        except InvalidPresentation as exc:
            if sys.argv[1:] != ["--check"]:
                with (folder / "validation-error.json").open("x", encoding="utf8") as f:
                    json.dump(exc.detail, f, ensure_ascii=False)
            sys.exit(str(exc))
    else:
        check(brief, draft)
    if sys.argv[1:] == ["--check"]:
        print("OK")
        sys.exit(0)
    with (folder / "script.json").open("x", encoding="utf8") as output:
        json.dump(draft, output, ensure_ascii=False)
