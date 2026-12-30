"""Render a scoped, recorded job locally without calling a model."""

from argparse import ArgumentParser
import json
from pathlib import Path
from director.actions import plan
from organizations.director.workflows.direct import collect, publish


def render(config, workspace):
    cursor = config.get("after", 0)
    previous = None
    prior = []
    while True:
        records, cursor = collect(config, cursor)
        if not records:
            break
        scenes = plan(config, records, prior)
        if not scenes:
            continue
        draft = dict(
            summary=config["title"] + "の実行記録。判定は記録された範囲のみ。",
            scenes=scenes,
        )
        previous = publish(config, workspace, records, draft, previous)
        facts = {r["event"]: r for r in records}
        prior.extend(dict(**s, fact=facts[s["event"]]) for s in scenes)
    if previous is None:
        raise ValueError("対象の業務アクションがありません")
    return previous


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("config", type=Path)
    parser.add_argument("key")
    parser.add_argument("workspace", type=Path)
    args = parser.parse_args()
    print(render(json.loads(args.config.read_bytes())[args.key], args.workspace))
