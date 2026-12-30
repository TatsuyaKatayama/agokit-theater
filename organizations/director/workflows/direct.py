"""Project-scoped theater direction. Run manually or through an agokit schedule."""
import asyncio
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess


def records_for(config, rows, cursor):
    """Scope by job, or by an explicit run-to-job mapping for WF boundaries."""
    result = []
    steps = config["steps"]
    jobs = config["jobs"]
    for row in rows:
        event = row["id"]
        if row.get("project") != config["project"] or type(event) is not int or event <= cursor:
            raise ValueError("案件またはイベント順が不一致")
        cursor = event
        job = row.get("job")
        mapped = job is None and row.get("kind") in ("start", "finish") and bool(row.get("run"))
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
        record = dict(event=event, job=job, step=step, kind=kind, time=row["at"],
                      content=content, text=" · ".join(str(x) for x in (stage, kind, state) if x))
        for key, source in (("parent","parent_job"), ("session","session"), ("source","source"),
                            ("run","run"), ("agent","agent")):
            if row.get(source) is not None:
                record[key] = str(row[source]) if key == "run" else row[source]
        if state:
            record["status"] = state
        if mapped:
            record["jobLink"] = "run"
        if row.get("actor"):
            record["actor"] = row["actor"]
        for key in ("workflow","operation","stage"):
            if row.get(key):
                record[key] = row[key]
        if kind == "finish" and row.get("workflow") == "review" and row.get("branch") in ("pass", "revise"):
            record["branch"] = row["branch"]
        result.append(record)
    return result, cursor


def collect(config, cursor):
    records = []
    while cursor < config.get("until", 2**53-1):
        command = [config["cli"], "--json", "session", "history", "--project", config["project"],
                   "--after", str(cursor), "--limit", "40"]
        raw = subprocess.run(command, cwd=config["source"], check=True,
                             capture_output=True, timeout=45, env={**os.environ, "PYTHONUTF8":"1"})
        rows = [r for r in json.loads(raw.stdout) if r["id"] <= config.get("until",2**53-1)]
        page,cursor = records_for(config, rows, cursor)
        records.extend(page)
        if len(rows)<40 or len(records)>=config.get("batchSize",40):
            break
    return records,cursor


def publish(config, workspace, records, draft, previous):
    keys = ("org","project","job","director","by","title","live","steps","cast")
    payload = {"meta":{k:config[k] for k in keys}, "records":records, "draft":draft, "previous":previous}
    cmd = [config["node"], str(Path(config["theater"]) / "director/publish.mjs"), str(workspace / "library")]
    out = subprocess.run(cmd, input=json.dumps(payload).encode(), capture_output=True, timeout=45, check=True)
    return out.stdout.decode().strip()


async def run(ctx, task):
    if ctx.role != "secretary" or not isinstance(task,str) or not re.fullmatch("[a-z0-9-]{1,32}",task):
        raise ValueError("許可済みの演出キーが必要です")
    base = ctx.org.base
    config = json.loads((base / "theater.local.json").read_bytes())[task]
    if config["workspace"] != ctx.project or Path(config["source"]).resolve() == base.resolve():
        raise ValueError("演出組織の自己監視または対象外の案件です")
    if not all(Path(config[k]).is_absolute() for k in ("source","theater","cli","node")):
        raise ValueError("実行環境を絶対パスで指定してください")
    if str(config["job"]) not in config["jobs"]:
        raise ValueError("ルートジョブの指定が必要です")
    workspace = ctx.workspace
    state_dir = base / ".theater"
    state_dir.mkdir(exist_ok=True)
    pending = state_dir / (task + ".pending")
    state = state_dir / (task + ".json")
    fingerprint = hashlib.sha256(json.dumps(config,sort_keys=True).encode()).hexdigest()
    # Leave this receipt on exceptions. Later schedule slots may not resubmit the same work.
    with pending.open("x",encoding="utf8") as receipt:
        receipt.write(str(ctx.job))
    checkpoint = json.loads(state.read_bytes()) if state.exists() else {}
    if checkpoint.get("config",fingerprint) != fingerprint:
        raise ValueError("設定変更。対象とカーソルの照合が必要です")
    records, cursor = await asyncio.to_thread(collect, config, checkpoint.get("cursor",0))
    previous = checkpoint.get("show")
    if records:
        rel = "direction-" + str(ctx.job)
        folder = workspace / rel
        folder.mkdir()
        brief = {"cast":config["cast"],"steps":config["steps"],"records":records}
        if previous:
            prior = workspace / "library" / (previous+".json")
            last = json.loads(prior.read_bytes())
            brief["previous_summary"] = last["summary"]
            brief["previous_events"] = [
                dict(event=s["fact"]["event"], actor=s["actor"], agent=s["fact"].get("agent"),
                     step=s["step"], kind=s["fact"]["kind"]) for s in last["scenes"][-4:]
            ]
        (folder / "brief.json").write_text(json.dumps(brief,ensure_ascii=False),encoding="utf8")
        (folder / "script.py").write_bytes((Path(config["theater"]) / "director/script.py").read_bytes())
        result = await ctx.instruct(
            "director", "指定記録を演出し、同じフォルダの script.py で脚本を提出。要旨と提出先だけ回答。",
            inputs=[rel+"/brief.json", rel+"/script.py"],
            outputs=[{"path":rel+"/script.json","target_chars":2400}],
            key="scenario", resubmit=False,
        )
        if (result["state"]!="approval" or result.get("work_result")!="completed"
                or result["uncollected_outputs"] or result["outputs"] != [rel+"/script.json"]):
            return "提出未確認・停止。秘書による照合が必要です"
        path = folder / "script.json"
        if path.resolve()!=path or path.stat().st_size>65536:
            raise ValueError("提出物を確認してください")
        draft = json.loads(path.read_bytes())
        previous = await asyncio.to_thread(publish,config,workspace,records,draft,previous)
    temp = pending.with_suffix(".tmp")
    temp.write_text(json.dumps(dict(cursor=cursor,show=previous,config=fingerprint)),encoding="utf8")
    temp.replace(state)
    pending.unlink()
    return ("上演版 library/"+previous+".json" if records else "対象差分なし") + " / after="+str(cursor)
