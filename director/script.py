"""Local KAS writer. Read the script on stdin, write only the assigned file."""
import json
from pathlib import Path
import sys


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
    senders = {s["event"]: s["agent"] if s.get("agent") in actors else s["actor"]
               for s in brief.get("previous_events", [])}
    for scene in draft["scenes"]:
        event = scene["event"]
        if type(event) is not int or event not in events or event <= previous:
            raise ValueError("Use each selected event once, in record order")
        if set(scene) - {"event", "actor", "state", "zone", "speech", "cut", "cue"}:
            raise ValueError("Unexpected field")
        if scene["actor"] not in actors or scene["state"] not in ("idle","working","talking","waiting"):
            raise ValueError("Invalid actor or state")
        if scene["zone"] not in ("desk","board","table"):
            raise ValueError("Invalid zone")
        if "cue" in scene:
            cue = scene["cue"]
            if cue.get("kind") == "visit" and set(cue) - {"sourceEvent"} == {"kind","visitor","target"}:
                group = [cue["visitor"], cue["target"]]
                if "sourceEvent" in cue:
                    source = cue["sourceEvent"]
                    if type(source) is not int or not 0 < source < event or senders.get(source) != group[0]:
                        raise ValueError("Invalid handoff")
            elif cue == {"kind":"review"}:
                group = None
            elif cue.get("kind") == "distribute" and set(cue) == {"kind","assignments"}:
                tasks = cue["assignments"]
                if not isinstance(tasks, list) or not 2 <= len(tasks) <= 3 or any(
                        set(a) != {"actor","task"} or not isinstance(a["task"], str)
                        or not 1 <= len(a["task"]) <= 12 for a in tasks):
                    raise ValueError("Invalid assignments")
                group = [scene["actor"]] + [a["actor"] for a in tasks]
            elif cue.get("kind") == "retrospective" and set(cue) == {"kind","participants","keep","problem","try"}:
                if any(not isinstance(cue[k], str) or not 1 <= len(cue[k]) <= 18
                       for k in ("keep","problem","try")):
                    raise ValueError("Invalid notes")
                group = cue["participants"]
            elif cue.get("kind") == "meeting" and set(cue) == {"kind","participants"}:
                group = cue["participants"]
            elif cue == {"kind":"owner"} and scene["actor"] == "secretary":
                group = None
            else:
                raise ValueError("Invalid cue")
            if cue["kind"] not in ("owner","review") and (not isinstance(group, list) or len(group)<2
                    or len(set(group)) != len(group) or scene["actor"] not in group
                    or not set(group) <= actors):
                raise ValueError("Invalid participants")
        for name, limit in (("speech",88),("cut",32)):
            if name == "cut" and name not in scene:
                continue
            if not isinstance(scene[name], str) or not 1 <= len(scene[name]) <= limit:
                raise ValueError("Invalid "+name)
        agent = events[event].get("agent")
        senders[event] = agent if agent in actors else scene["actor"]
        previous = event
    return draft


if __name__ == "__main__":
    folder = Path(__file__).resolve().parent
    brief = json.loads((folder / "brief.json").read_bytes())
    draft = check(brief, json.load(sys.stdin))
    with (folder / "script.json").open("x", encoding="utf8") as output:
        json.dump(draft, output, ensure_ascii=False)
