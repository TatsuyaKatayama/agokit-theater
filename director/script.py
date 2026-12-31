"""Local KAS writer. Read the script on stdin, write only the assigned file."""

import json
from pathlib import Path
import sys


def check_options(values, catalog):
    for key, value in values.items():
        if key in catalog and (not isinstance(value, str) or value not in catalog[key]):
            raise ValueError(
                f"{key}={value!r} は未登録。候補 {', '.join(catalog[key])}"
            )


def check_characters(cast, sheets):
    ids = {member["id"] for member in cast}
    if not isinstance(sheets, dict) or set(sheets) != ids:
        raise ValueError("characters は全配役のIDを一度ずつ指定してください")
    for actor, sheet in sheets.items():
        if not isinstance(sheet, dict) or set(sheet) != {
            "personality",
            "voice",
            "gesture",
            "example",
        }:
            raise ValueError(f"{actor} の設定書の項目が不正です")
        for field, text in sheet.items():
            if not isinstance(text, str) or not text.strip() or len(text) > 64:
                raise ValueError(f"{actor}.{field} は1〜64文字です")


def customize(brief, draft, catalog=None):
    """Return a complete script, changing presentation only on trusted actions."""
    fields = {"summary", "changes"}
    if "cast" in brief:
        check_characters(brief["cast"], draft.get("characters"))
        fields.add("characters")
    if set(draft) != fields or not isinstance(draft["changes"], list):
        raise ValueError("Invalid draft fields. characters は初回だけ提出してください")
    if (
        not isinstance(draft["summary"], str)
        or not 1 <= len(draft["summary"].strip()) <= 300
    ):
        raise ValueError("Invalid summary")
    scenes = {
        s["event"]: {k: v for k, v in s.items() if k not in ("step", "context")}
        for s in brief["actions"]
    }
    seen = set()
    for patch in draft["changes"]:
        event = patch["event"]
        if type(event) is not int or event not in scenes or event in seen:
            raise ValueError("Unknown or duplicate event")
        seen.add(event)
        if set(patch) - {"event", "speech", "cut", "direction"}:
            raise ValueError("Cannot edit business actions")
        for field, limit in (("speech", 88), ("cut", 32)):
            if field in patch and (
                not isinstance(patch[field], str) or not 1 <= len(patch[field]) <= limit
            ):
                raise ValueError("Invalid " + field)
        if "direction" in patch:
            d = patch["direction"]
            choices = catalog or brief.get("catalog")
            if not choices:
                raise ValueError("演出カタログがありません")
            if not isinstance(d, dict) or set(d) - {
                "camera",
                "focus",
                "screen",
                "pace",
                "reactions",
            }:
                raise ValueError("Invalid direction")
            check_options(d, choices)
            if not isinstance(d.get("reactions", []), list):
                raise ValueError("Invalid reactions")
            for reaction in d.get("reactions", []):
                if not isinstance(reaction, dict) or "actor" not in reaction:
                    raise ValueError("Invalid reaction")
                check_options(reaction, choices)
            if any(
                set(r) - {"actor", "motion", "emotion", "effect", "at", "span", "power"}
                for r in d.get("reactions", [])
            ):
                raise ValueError("Invalid reaction")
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
            data = json.loads((folder / "catalog.json").read_bytes())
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
        customize(brief, draft, json.loads((folder / "catalog.json").read_bytes()))
    else:
        check(brief, draft)
    if sys.argv[1:] == ["--check"]:
        print("OK")
        sys.exit(0)
    with (folder / "script.json").open("x", encoding="utf8") as output:
        json.dump(draft, output, ensure_ascii=False)
