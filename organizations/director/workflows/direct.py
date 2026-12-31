"""Project-scoped theater direction. Run manually or through an agokit schedule."""

import asyncio
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import runpy


def records_for(config, rows, cursor):
    """Scope by job, or by an explicit run-to-job mapping for WF boundaries."""
    result = []
    steps = config["steps"]
    jobs = config["jobs"]
    for row in rows:
        event = row["id"]
        if (
            row.get("project") != config["project"]
            or type(event) is not int
            or event <= cursor
        ):
            raise ValueError("案件またはイベント順が不一致")
        cursor = event
        job = row.get("job")
        mapped = (
            job is None
            and row.get("kind") in ("start", "finish")
            and bool(row.get("run"))
        )
        if mapped:
            job = config.get("runs", {}).get(str(row["run"]))
        if type(job) is not int or str(job) not in jobs:
            continue
        step = jobs[str(job)]
        if type(step) is not int or not 0 <= step < len(steps):
            raise ValueError("対象工程が不正")
        kind = row["kind"]
        stage = row.get("stage") or row.get("operation") or row.get("workflow")
        content = row.get("content") or "unknown"
        state = row.get("work_result") or row.get("state")
        record = dict(
            event=event,
            job=job,
            step=step,
            kind=kind,
            time=row["at"],
            content=content,
            text=" · ".join(str(x) for x in (stage, kind, state) if x),
        )
        for key, source in (
            ("parent", "parent_job"),
            ("session", "session"),
            ("source", "source"),
            ("run", "run"),
            ("agent", "agent"),
        ):
            if row.get(source) is not None:
                record[key] = str(row[source]) if key == "run" else row[source]
        if state:
            record["status"] = state
        if mapped:
            record["jobLink"] = "run"
        if row.get("actor"):
            record["actor"] = row["actor"]
        for key in ("workflow", "operation", "stage"):
            if row.get(key):
                record[key] = row[key]
        if (
            kind == "finish"
            and row.get("workflow") == "review"
            and row.get("branch") in ("pass", "revise")
        ):
            record["branch"] = row["branch"]
        result.append(record)
    return result, cursor


def collect(config, cursor):
    records = []
    limit = config.get("batchSize", 40)
    if type(limit) is not int or not 1 <= limit <= 40:
        raise ValueError("batchSize は1〜40")
    while cursor < config.get("until", 2**53 - 1):
        command = [
            config["cli"],
            "--json",
            "session",
            "history",
            "--project",
            config["project"],
            "--after",
            str(cursor),
            "--limit",
            str(limit),
        ]
        raw = subprocess.run(
            command,
            cwd=config["source"],
            check=True,
            capture_output=True,
            timeout=45,
            env={**os.environ, "PYTHONUTF8": "1"},
        )
        rows = [
            r
            for r in json.loads(raw.stdout)
            if r["id"] <= config.get("until", 2**53 - 1)
        ]
        page, cursor = records_for(config, rows, cursor)
        records.extend(page)
        if len(rows) < limit or records:
            break
    return records, cursor


def publish(config, workspace, records, draft, previous, *, check_only=False):
    keys = ("org", "project", "job", "director", "by", "title", "live", "steps", "cast")
    payload = {
        "meta": {k: config[k] for k in keys},
        "records": records,
        "draft": draft,
        "previous": previous,
    }
    cmd = [
        config["node"],
        str(Path(config["theater"]) / "director/publish.mjs"),
        str(workspace / "library"),
    ]
    if check_only:
        cmd.append("--check")
    out = subprocess.run(
        cmd, input=json.dumps(payload, allow_nan=False).encode(),
        capture_output=True, timeout=45,
    )
    if out.returncode:
        try:
            detail = json.loads(out.stderr)
            if not isinstance(detail, dict) or "reason" not in detail:
                raise ValueError
        except ValueError:
            detail = {"reason": "publish.mjs", "exit": out.returncode}
        raise PublicationError(detail)
    return out.stdout.decode().strip()


class PublicationError(ValueError):
    def __init__(self, detail):
        self.detail = detail
        super().__init__(json.dumps(detail, ensure_ascii=False))


def excerpt(config, fact):
    # Explicit event allowlist only. Do not persist a body in the fact or catalog.
    if fact.get("content") != "available":
        return None
    event = fact["event"]
    supplied = config.get("excerpts", {}).get(str(event))
    if supplied:
        return supplied[:220]
    if event not in config.get("bodyEvents", []):
        return None
    command = [
        config["cli"],
        "--json",
        "session",
        "history",
        "--project",
        config["project"],
        "--after",
        str(event - 1),
        "--limit",
        "1",
        "--body",
    ]
    result = subprocess.run(
        command,
        cwd=config["source"],
        check=True,
        capture_output=True,
        timeout=45,
        env={**os.environ, "PYTHONUTF8": "1"},
    )
    rows = json.loads(result.stdout)
    if (
        len(rows) != 1
        or rows[0].get("id") != event
        or rows[0].get("job") != fact["job"]
        or rows[0].get("project") != config["project"]
    ):
        raise ValueError("本文のイベント不一致")
    if rows[0].get("content") == "available" and isinstance(rows[0].get("body"), str):
        return " ".join(rows[0]["body"][:440].split())[:220]


def direction_catalog(theater, cast=()):
    """Project the editable part of the publication contract for the portable writer."""
    schema = theater / "contracts/scenario.schema.json"
    props = json.loads(schema.read_bytes())["properties"]
    scene = props["scenes"]["items"]["properties"]
    rules = {
        "summary": props["summary"],
        "profile": props["cast"]["items"]["properties"]["profile"],
        **{key: scene[key] for key in ("speech", "cut", "direction")},
    }
    limits = {}
    catalog = {"limits": limits}
    supported = {
        "object": {"properties", "required", "additionalProperties"},
        "array": {"items", "maxItems"},
        "string": {"minLength", "maxLength", "pattern"},
        "number": {"minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"},
    }

    def visit(path, spec):
        if set(spec) == {"$ref"}:
            key = path.rsplit(".", 1)[-1]
            file = (schema.parent / spec["$ref"]).resolve()
            if file.parent != (theater / "catalog").resolve() or file.name != key + ".json":
                raise ValueError("カタログ参照先が不正")
            source = json.loads(file.read_bytes())
            options = source["oneOf"]
            choices = {item["const"]: item["title"] for item in options}
            if (set(source) != {"oneOf"} or not choices or len(choices) != len(options)
                    or any(set(item) != {"const", "title"} for item in options)
                    or any(not isinstance(x, str) or not x.strip()
                           for pair in choices.items() for x in pair)):
                raise ValueError("演出カタログの形式・空欄・重複を確認してください")
            catalog[key] = choices
            return
        kind = spec.get("type")
        if (kind not in supported or set(spec) - {"type"} - supported[kind]
                or spec.get("pattern") not in (None, r"\S")):
            raise ValueError(f"未対応の提出制約 {path}")
        if kind == "object":
            if (spec.get("additionalProperties") is not False
                    or set(spec.get("required", [])) - spec["properties"].keys()):
                raise ValueError(f"未対応のオブジェクト定義 {path}")
            for key, child in spec["properties"].items():
                visit(path + "." + key, child)
        elif kind == "array":
            limits[path] = {"maxItems": spec["maxItems"]}
            visit(path + "[]", spec["items"])
        elif len(spec) > 1:
            limits[path] = {k: v for k, v in spec.items() if k != "type"}

    for key, rule in rules.items():
        visit(key, rule)
    # Keep executable rules and the current cast local, including on incremental calls.
    catalog["_rules"] = rules
    catalog["_cast"] = [member["id"] for member in cast]
    digest = hashlib.sha256(json.dumps(catalog, sort_keys=True).encode()).hexdigest()
    return catalog, digest


def materials(config, actions, records, prior, lines, first):
    facts = {r["event"]: r for r in records}
    brief = {"actions": []}
    if first:
        brief.update(
            title=config["title"],
            purpose=config.get("purpose", ""),
            cast=config["cast"],
            characterHints=config.get("characters", {}),
            steps=config["steps"],
            calls=lines,
        )
    for action in actions:
        fact = facts[action["event"]]
        context = {
            key: fact[key]
            for key in ("workflow", "kind", "stage", "status", "branch")
            if key in fact
        }
        detail = excerpt(config, fact)
        if detail:
            context["excerpt"] = detail
        brief["actions"].append(dict(**action, context=context))
    allowed = prior[-8:]
    context = {
        "script": [
            dict(event=s["fact"]["event"], actor=s["actor"], speech=s["speech"])
            for s in allowed
        ],
        "history": [
            {
                k: s["fact"][k]
                for k in ("event", "kind", "text", "status", "branch")
                if k in s["fact"]
            }
            for s in allowed
        ],
    }
    return brief, context


async def run(ctx, task):
    if (
        ctx.role != "secretary"
        or not isinstance(task, str)
        or not re.fullmatch("[a-z0-9-]{1,32}", task)
    ):
        raise ValueError("許可済みの演出キーが必要です")
    base = ctx.org.base
    config = json.loads((base / "theater.local.json").read_bytes())[task]
    if (
        config["workspace"] != ctx.project
        or Path(config["source"]).resolve() == base.resolve()
    ):
        raise ValueError("演出組織の自己監視または対象外の案件です")
    if not all(
        Path(config[k]).is_absolute() for k in ("source", "theater", "cli", "node")
    ):
        raise ValueError("実行環境を絶対パスで指定してください")
    if str(config["job"]) not in config["jobs"]:
        raise ValueError("ルートジョブの指定が必要です")
    workspace = ctx.workspace
    state_dir = base / ".theater"
    state_dir.mkdir(exist_ok=True)
    pending = state_dir / (task + ".pending")
    state = state_dir / (task + ".json")
    fingerprint = hashlib.sha256(
        json.dumps(config, sort_keys=True).encode()
    ).hexdigest()
    # Leave this receipt on exceptions. Later schedule slots may not resubmit the same work.
    with pending.open("x", encoding="utf8") as receipt:
        receipt.write(str(ctx.job))
    checkpoint = json.loads(state.read_bytes()) if state.exists() else {}
    if checkpoint.get("config", fingerprint) != fingerprint:
        raise ValueError("設定変更。対象とカーソルの照合が必要です")
    records, cursor = await asyncio.to_thread(
        collect, config, checkpoint.get("cursor", config.get("after", 0))
    )
    previous = checkpoint.get("show")
    session = checkpoint.get("session")
    theater = Path(config["theater"])
    engine = runpy.run_path(str(theater / "director/actions.py"))
    prior = []
    characters = {}
    if previous:
        if type(session) is not int or session <= 0:
            raise ValueError("前回の内部セッションIDを確認してください")
        last = json.loads((workspace / "library" / (previous + ".json")).read_bytes())
        prior = last["scenes"]
        characters = {a["id"]: a["profile"] for a in last["cast"] if "profile" in a}
    actions = engine["plan"](config, records, prior)
    catalog_id = checkpoint.get("catalog")
    if actions:
        rel = "direction-" + str(ctx.job)
        folder = workspace / rel
        folder.mkdir()
        lines = engine["workflow_lines"](config) if not previous else {}
        brief, context = await asyncio.to_thread(
            materials, config, actions, records, prior, lines, not previous
        )
        context["characters"] = characters
        (folder / "context.json").write_text(
            json.dumps(context, ensure_ascii=False), encoding="utf8"
        )
        writer = runpy.run_path(str(theater / "director/script.py"))
        catalog, catalog_id = direction_catalog(theater, config["cast"])
        if not previous or checkpoint.get("catalog") != catalog_id:
            brief["catalog"] = writer["public_catalog"](catalog)
        (folder / "catalog.json").write_text(
            json.dumps(catalog, ensure_ascii=False), encoding="utf8"
        )
        (folder / "brief.json").write_text(
            json.dumps(brief, ensure_ascii=False), encoding="utf8"
        )
        (folder / "script.py").write_bytes(
            (Path(config["theater"]) / "director/script.py").read_bytes()
        )
        result = await ctx.instruct(
            "director",
            "今回のbrief.jsonを読み、"
            + (
                "前回の人物設定に沿って差分のみ作成。"
                if previous
                else "全配役のcharacters設定書を作り、セリフと演出に反映。"
            )
            + "catalogのIDとlimitsを守り、任意の数値は原則省略。stage-directionに従い同じフォルダのscript.pyに標準入力で一度だけ提出。要旨・提出先・結果フラグのみ回答。",
            source=session if previous else "new",
            inputs=[rel + "/brief.json", rel + "/script.py"],
            outputs=[{"path": rel + "/script.json", "target_chars": 2400}],
            key="scenario",
            resubmit=False,
        )
        if (
            result["state"] != "approval"
            or result.get("work_result") != "completed"
            or type(result.get("job")) is not int
            or result["job"] <= 0
            or result["job"] == ctx.job
            or type(result.get("session")) is not int
            or result["session"] <= 0
            or result["uncollected_outputs"]
            or result["outputs"] != [rel + "/script.json"]
        ):
            return "提出未確認・停止。秘書による照合が必要です"
        path = folder / "script.json"
        if path.resolve() != path or path.stat().st_size > 65536:
            raise ValueError("提出物を確認してください")
        session = result["session"]
        # Never trust files returned by the model as the source of business facts.
        try:
            draft = writer["customize"](brief, json.loads(path.read_bytes()), catalog)
            # Check the whole production before accepting the Director's child job.
            args = (config, workspace, records, draft, previous)
            candidate = await asyncio.to_thread(publish, *args, check_only=True)
            if not re.fullmatch(r"play-[a-f0-9]{24}-[1-9][0-9]*", candidate):
                raise ValueError("上演版IDを確認してください")
            if (workspace / "library" / (candidate + ".json")).exists():
                raise FileExistsError("同じ上演版が存在します")
            decision = ctx.review(
                result["job"], True,
                f"{rel}/script.json の提出、配役、対象イベント、前版との整合、台本検査に合格。{candidate}",
            )
            if decision["state"] != "completed":
                return "子ジョブの決裁未完了・停止。秘書による照合が必要です"
            previous = await asyncio.to_thread(publish, *args)
        except (ValueError, OSError, subprocess.TimeoutExpired) as exc:
            detail = getattr(exc, "detail", {"reason": type(exc).__name__})
            report = state_dir / f"{task}-{ctx.job}.error.json"
            with report.open("x", encoding="utf8") as f:
                json.dump(detail, f, ensure_ascii=False)
            raise
    temp = pending.with_suffix(".tmp")
    temp.write_text(
        json.dumps(
            dict(
                cursor=cursor,
                show=previous,
                session=session,
                config=fingerprint,
                catalog=catalog_id,
            )
        ),
        encoding="utf8",
    )
    temp.replace(state)
    pending.unlink()
    return (
        ("上演版 library/" + previous + ".json" if actions else "対象差分なし")
        + " / after="
        + str(cursor)
    )
