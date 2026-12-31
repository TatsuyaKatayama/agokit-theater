"""Compile a scoped history page into business actions. No model or network access."""

import ast
from pathlib import Path

TITLES = {
    "instruction": "指示",
    "consult": "相談",
    "meeting": "会議",
    "review": "監査",
    "distribute": "並列分担",
    "approval": "承認",
    "retrospective": "振り返り",
    "report": "報告",
    "handoff": "引き継ぎ",
    "ask": "依頼",
    "wait": "待機",
    "acceptance": "検収",
    "quality": "品質確認",
    "sequence": "順次実行",
}
OPERATIONS = {
    "issue": "instruction",
    "consult": "consult",
    "review": "review",
    "opinion": "meeting",
    "proposal": "meeting",
    "chair": "meeting",
    "minutes": "meeting",
}
MEETING = {
    "opinion": "意見を共有します。",
    "proposal": "皆さんの意見を踏まえて提案します。",
    "chair": "ここで議論をまとめます。",
    "minutes": "議事録をまとめます。",
}


def workflow_lines(config):
    """Only explicitly selected, bounded ctx call sites. Never import observed code."""
    if not config.get("workflowFile"):
        return {}
    root = (Path(config["source"]) / "workflows").resolve()
    file = (root / config["workflowFile"]).resolve()
    if file.parent != root or file.suffix != ".py":
        raise ValueError("WF定義の指定が不正")
    code = file.read_text(encoding="utf-8-sig")
    nodes = {
        node.lineno: node
        for node in ast.walk(ast.parse(code))
        if isinstance(node, ast.Call)
        and isinstance(node.func, ast.Attribute)
        and isinstance(node.func.value, ast.Name)
        and node.func.value.id == "ctx"
    }
    return {
        int(step): " ".join(ast.get_source_segment(code, nodes[line]).split())[:200]
        for step, line in config.get("callLines", {}).items()
    }


def plan(config, records, prior=()):
    steps = config["steps"]
    names = {a["id"]: a["name"] for a in config["cast"]}
    aliases = config.get("roles", {})
    routes = config.get("routes", {})
    scenes = []
    outputs = {}
    requests = {}
    review_requests = {}
    members = {}

    def person(value):
        role = aliases.get(value, value)
        return role if role in names else None

    def remember(f, actor, step, cue):
        if f["kind"] == "response" and f.get("status") == "completed":
            outputs[step] = (person(f.get("agent")) or actor, f["event"])
        if f["kind"] == "request":
            visit = cue if cue and cue["kind"] == "visit" else None
            requests[(step, f.get("run"), f.get("session"))] = visit
            if f.get("run"):
                review_requests[(step, f["run"])] = visit

    for s in prior:
        remember(s["fact"], s["actor"], s["step"], s.get("cue"))
    for f in records:
        if f.get("workflow") in ("meeting", "retrospective"):
            who = person(f.get("agent"))
            group = members.setdefault(f.get("run"), [])
            if who and who not in group:
                group.append(who)
    for f in records:
        step, kind = f["step"], f["kind"]
        spec = steps[step]
        route = routes.get(str(step), {})
        operation = f.get("operation")
        wf = f.get("workflow") or OPERATIONS.get(operation, kind)
        title = TITLES.get(wf, spec["title"])
        agent = person(f.get("agent")) or spec["actor"]
        sender = person(route.get("from") or f.get("actor"))
        target = person(route.get("to")) or agent
        state, actor, cue = "talking", agent, None
        source = route.get("inputStep")
        if source is None and not route.get("from") and len(spec["parents"]) == 1:
            source = spec["parents"][0]
        if source is not None and source not in spec["parents"]:
            raise ValueError("引継ぎ元は依存工程を指定")
        handoff = outputs.get(source)
        if handoff:
            sender = handoff[0]
        label = route.get("artifact") or spec["title"]
        speech = label + "を確認します。"
        if (
            kind == "not_sent"
            or f.get("status")
            in ("failed", "denied", "blocked", "suspended", "waiting", "unknown")
            and kind == "finish"
        ):
            speech, state = (
                (
                    "依頼は未送信です。"
                    if kind == "not_sent"
                    else "進行状況の確認が必要です。"
                ),
                "waiting",
            )
        elif wf in ("meeting", "retrospective"):
            group = route.get("participants") or members.get(f.get("run"), [])
            if kind == "request" or kind == "start" and len(group) < 2:
                continue
            if kind in ("start", "finish"):
                actor = person(route.get("chair")) or (group[0] if group else agent)
            if len(group) >= 2 and actor in group:
                cue = dict(kind="meeting", participants=group)
                if wf == "retrospective" and route.get("notes"):
                    cue = dict(
                        kind="retrospective", participants=group, **route["notes"]
                    )
            speech = (
                "議題は" + label + "です。"
                if kind == "start"
                else "議論を終えます。"
                if kind == "finish"
                else MEETING.get(operation, "意見を共有します。")
            )
        elif wf == "distribute" and kind in ("start", "request"):
            actor = sender or spec["actor"]
            if route.get("assignments"):
                cue = dict(kind="distribute", assignments=route["assignments"])
            speech = "分担して進めましょう。"
        elif wf == "approval" and kind in ("start", "request"):
            actor = sender or spec["actor"]
            if actor == "secretary":
                cue = dict(kind="owner")
            speech = label + "のご確認をお願いします。"
        elif wf == "review" and kind == "finish":
            actor, cue = target, dict(kind="review")
            request = review_requests.get((step, f.get("run")))
            if request and request["target"] == actor and f.get("branch") in ("pass", "revise"):
                cue = dict(kind="visit", visitor=actor, target=request["visitor"])
            speech = {"pass": "監査は合格です。", "revise": "修正をお願いします。"}.get(
                f.get("branch"), "判定は未確認です。"
            )
        elif kind == "request":
            if sender and sender != target:
                actor = sender
                cue = dict(kind="visit", visitor=sender, target=target)
                if handoff:
                    cue["sourceEvent"] = handoff[1]
                speech = label + (
                    "について相談です。"
                    if wf == "consult"
                    else "の監査をお願いします。"
                    if wf == "review"
                    else "をお願いします。"
                )
            else:
                actor, speech = target, label + "の依頼です。"
        elif kind == "response":
            request = requests.get((step, f.get("run"), f.get("session")))
            if (wf != "review" and f.get("status") == "completed"
                    and request and request["target"] == actor):
                cue = dict(kind="visit", visitor=actor, target=request["visitor"])
            speech = (
                ("回答をまとめました。" if wf == "consult" else "作業を終えました。")
                if f.get("status") == "completed"
                else "状況を報告します。"
            )
            if wf == "review":
                state, speech = "working", "監査内容を確認しています。"
        elif kind in ("start", "finish") and wf in (
            "instruction",
            "consult",
            "ask",
            "review",
        ):
            continue
        elif wf == "wait" or f.get("status") == "waiting":
            speech, state = "次の連絡を待っています。", "waiting"
        elif kind == "finish":
            speech = title + "の記録です。"
        elif kind == "start":
            speech = title + "を始めます。"
        else:
            state = "working"
        if actor not in names:
            raise ValueError("配役を確認してください")
        s = dict(
            event=f["event"], actor=actor, state=state, zone="desk", speech=speech[:88]
        )
        if cue:
            s["cue"] = cue
        if not scenes or scenes[-1]["step"] != step:
            s["cut"] = title[:32]
        remember(f, actor, step, cue)
        scenes.append(dict(**s, step=step))
    return scenes
