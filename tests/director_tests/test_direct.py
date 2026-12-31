import json
from pathlib import Path
from shutil import which
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

from organizations.director.workflows import direct
from director.script import check, customize, public_catalog


class DirectorTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.base = Path(self.enterContext(TemporaryDirectory())).resolve()
        workspace = self.base / "workspaces/screening"
        workspace.mkdir(parents=True)
        self.ctx = SimpleNamespace(
            role="secretary",
            job=3,
            org=SimpleNamespace(base=self.base),
            project="screening",
            workspace=workspace,
            instruct=AsyncMock(),
            review=Mock(return_value={"state": "completed"}),
        )
        cfg = json.loads(
            Path("organizations/director/theater.example.json").read_bytes()
        )
        cfg["first-show"].update(
            cli=sys.executable,
            node=which("node"),
            theater=str(Path.cwd()),
            source=str(self.base / "source"),
        )
        (self.base / "theater.local.json").write_text(json.dumps(cfg))
        self.config = cfg["first-show"]
        self.catalog, _ = direct.direction_catalog(Path.cwd(), self.config["cast"])
        self.row = dict(
            project="example",
            job=101,
            parent_job=100,
            time="unused",
            id=2,
            kind="response",
            at="2026-01-02T00:00:05Z",
            agent="architect",
            content="protected",
            body="private-test-marker",
        )
        self.data = direct.records_for(self.config, [self.row], 0)

    def test_scope(self):
        self.assertNotIn("private-test-marker", json.dumps(self.data))
        self.assertEqual(
            direct.records_for(self.config, [dict(self.row, job=99)], 0), ([], 2)
        )
        for row in (dict(self.row, project="other"), dict(self.row, id=0)):
            with self.assertRaises(ValueError):
                direct.records_for(self.config, [row], 0)

    def test_review_run_requires_explicit_job_and_verdict(self):
        row = dict(
            self.row,
            kind="finish",
            job=None,
            run="review-1",
            actor="agokit",
            workflow="review",
            state="completed",
            branch="revise",
        )
        self.assertEqual(direct.records_for(self.config, [row], 0), ([], 2))
        config = dict(self.config, runs={"review-1": 102})

        def record(**fields):
            return direct.records_for(config, [dict(row, **fields)], 0)[0][0]

        self.assertEqual(record()["jobLink"], "run")
        self.assertEqual(record()["job"], 102)
        self.assertEqual(record()["actor"], "agokit")
        self.assertEqual(record()["branch"], "revise")
        self.assertEqual(record(branch="pass")["branch"], "pass")
        for change in [dict(branch=None), dict(kind="start"), dict(workflow="meeting")]:
            self.assertNotIn("branch", record(**change))
        self.assertEqual(direct.records_for(config, [dict(row, job=999)], 0), ([], 2))

    def test_script_handoff_and_workflow_cues(self):
        show = json.loads(Path("samples/checkout-01.json").read_bytes())
        brief = dict(cast=show["cast"], records=[s["fact"] for s in show["scenes"]])
        scenes = [
            dict(
                event=s["fact"]["event"],
                **{k: v for k, v in s.items() if k not in ("fact", "at", "step")},
            )
            for s in show["scenes"]
        ]
        draft = dict(summary="試験", scenes=scenes)
        self.assertEqual(check(brief, draft), draft)
        handoff = next(s for s in scenes if s["event"] == 112)
        brief["previous_events"] = [dict(event=111, actor="engineer")]
        check(brief, dict(summary="引継ぎ", scenes=[handoff]))
        for cue in [
            dict(kind="review", branch="pass"),
            dict(handoff["cue"], sourceEvent=999),
            dict(kind="distribute", assignments=[]),
        ]:
            with self.assertRaises(ValueError):
                check(brief, dict(summary="試験", scenes=[dict(handoff, cue=cue)]))

    def test_excerpts_only_by_id(self):
        fact = self.data[0][0]
        with patch.object(direct.subprocess, "run") as call:
            config = dict(self.config, bodyEvents=[2])
            self.assertIsNone(direct.excerpt(config, fact))
            available = dict(fact, content="available")
            self.assertIsNone(direct.excerpt(self.config, available))
            call.assert_not_called()
            call.return_value.stdout = json.dumps(
                [dict(self.row, content="available", body="x" * 500)]
            )
            self.assertEqual(direct.excerpt(config, available), "x" * 220)
            self.assertEqual(call.call_args.args[0][-3:], ["--limit", "1", "--body"])
            call.return_value.stdout = json.dumps([dict(self.row, job=333)])
            with self.assertRaises(ValueError):
                direct.excerpt(config, available)

    async def test_no_delta(self):
        with patch.object(direct, "collect", return_value=([], 5)):
            self.assertIn("差分なし", await direct.run(self.ctx, "first-show"))
        self.ctx.instruct.assert_not_called()
        self.ctx.review.assert_not_called()

    async def test_anomaly_stops(self):
        self.ctx.instruct.return_value = {"state": "failed"}
        with patch.object(direct, "collect", return_value=self.data):
            self.assertIn("停止", await direct.run(self.ctx, "first-show"))
            self.assertTrue((self.base / ".theater/first-show.pending").exists())
            self.assertFalse((self.base / ".theater/first-show.json").exists())
        self.ctx.instruct.assert_awaited_once()
        self.ctx.review.assert_not_called()

    async def test_manager_rechecks_independently_and_preserves_checkpoint(self):
        async def tamper(role, prompt, **kwargs):
            path = self.ctx.workspace / kwargs["outputs"][0]["path"]
            # An invalid direct write bypasses the KAS writer and alters its local rules.
            (path.parent / "catalog.json").write_text("{}")
            sheet = dict(personality="a", voice="b", gesture="c", example="d")
            draft = dict(
                summary="private-test-marker",
                characters={a["id"]: sheet for a in self.config["cast"]},
                changes=[dict(event=2, direction=dict(focus="missing"))],
            )
            path.write_text(json.dumps(draft))
            return dict(job=4, state="approval", work_result="completed", session=123,
                        uncollected_outputs=[], outputs=[kwargs["outputs"][0]["path"]])

        self.ctx.instruct.side_effect = tamper
        with patch.object(direct, "collect", return_value=self.data):
            with self.assertRaisesRegex(ValueError, "focus"):
                await direct.run(self.ctx, "first-show")
        self.ctx.instruct.assert_awaited_once()
        self.ctx.review.assert_not_called()
        state = self.base / ".theater"
        error = json.loads((state / "first-show-3.error.json").read_bytes())
        self.assertEqual((error["event"], error["path"]), (2, "direction.focus"))
        self.assertNotIn("private-test-marker", str(error))
        self.assertTrue((state / "first-show.pending").exists())
        self.assertFalse((state / "first-show.json").exists())
        self.assertFalse((self.ctx.workspace / "library").exists())

    def test_catalog_values_checked_before_submission(self):
        brief = {"actions": [{"event": 1}]}
        for direction in (
            {"pace": "calm"},
            {"reactions": [{"actor": "architect", "emotion": "focused"}]},
            {"reactions": [{"actor": "architect", "emotion": "calm"}]},
        ):
            with self.assertRaisesRegex(ValueError, "未登録"):
                customize(
                    brief,
                    dict(summary="演出", changes=[dict(event=1, direction=direction)]),
                    self.catalog,
                )
        from shutil import copytree

        for name in ["contracts", "catalog"]:
            copytree(name, self.base / name)
        before, tag = direct.direction_catalog(self.base)
        path = self.base / "catalog/pace.json"
        spec = json.loads(path.read_bytes())
        spec["oneOf"].append({"const": "sampleOnly", "title": "試験用"})
        path.write_text(json.dumps(spec))
        after, new_tag = direct.direction_catalog(self.base)
        self.assertNotEqual(tag, new_tag)
        self.assertNotIn("sampleOnly", before["pace"])
        draft = dict(
            summary="演出", changes=[dict(event=1, direction=dict(pace="sampleOnly"))]
        )
        self.assertEqual(
            customize(brief, draft, after)["scenes"][0]["direction"]["pace"],
            "sampleOnly",
        )

    def test_changes_cannot_rewrite_facts(self):
        brief = dict(
            actions=[
                dict(event=1, actor="author", speech="元の発言"),
                dict(event=2, actor="reviewer", speech="確認中"),
            ]
        )
        for field in ("actor", "cue", "fact", "step", "at"):
            with self.assertRaises(ValueError):
                customize(
                    brief, dict(summary="試験", changes=[{"event": 1, field: "fake"}]), self.catalog
                )
        changes = [dict(event=1, speech="変更")]
        result = customize(brief, dict(summary="試験", changes=changes), self.catalog)
        self.assertEqual(result["scenes"][1], brief["actions"][1])
        self.assertEqual(brief["actions"][0]["speech"], "元の発言")

    def test_publication_and_submission_agree(self):
        show = json.loads(Path("samples/checkout-01.json").read_bytes())
        catalog, _ = direct.direction_catalog(Path.cwd(), show["cast"])
        actor = show["cast"][0]["id"]
        brief = {"actions": [{"event": 35}]}
        cases = []

        def reaction(**values):
            return {"reactions": [{"actor": actor, **values}]}

        for name, values in {
            "at": [-0.01, 0, 0.99, 1],
            "span": [0, 0.01, 1, 1.01],
            "power": [0.25, 0.3, 1, 1.5, 1.51, True, "1", None],
        }.items():
            cases.extend(reaction(**{name: v}) for v in values)
        cases.extend([
            {}, {"focus": actor}, {"focus": "missing"}, reaction(actor="missing"),
            reaction(), {"reactions": [{}]}, {"reactions": [{"actor": actor}] * 8},
            {"reactions": [{"actor": actor}] * 9}, {"reactions": None},
            {"unknown": 1}, reaction(motion="missing"),
        ])
        fields = catalog["_rules"]["direction"]["properties"]
        for name, choices in public_catalog(catalog).items():
            if name != "limits":
                cases.extend({name: v} if name in fields else reaction(**{name: v})
                             for v in choices)
        runner = """
          import {validate} from './contracts/check.mjs';
          import {readFileSync} from 'node:fs';
          const {cases,show}=JSON.parse(readFileSync(0,'utf8'));
          console.log(JSON.stringify(cases.map(direction=>{
            show.scenes[0].direction=direction;
            try {validate(show); return true} catch {return false}
          })));
        """
        results = json.loads(subprocess.check_output(
            ["node", "--input-type=module", "-e", runner],
            input=json.dumps(dict(cases=cases, show=show)).encode(),
        ))
        self.assertIn(True, results)
        self.assertIn(False, results)
        for direction, accepted in zip(cases, results, strict=True):
            with self.subTest(direction=direction):
                draft = dict(summary="試験", changes=[dict(event=35, direction=direction)])
                try:
                    customize(brief, draft, catalog)
                except ValueError:
                    self.assertFalse(accepted)
                else:
                    self.assertTrue(accepted)

    def test_writer_preflight_and_publish_diagnostics(self):
        tool = self.base / "script.py"
        tool.write_bytes(Path("director/script.py").read_bytes())
        (self.base / "brief.json").write_text(json.dumps({"actions": [{"event": 2}]}))
        (self.base / "catalog.json").write_text(json.dumps(self.catalog))
        direction = {"reactions": [{"actor": "architect", "power": 0.25}]}
        patch = dict(event=2, direction=direction)
        raw = json.dumps(dict(summary="private-test-marker", changes=[patch])).encode()
        for args in (["--check"], []):
            result = subprocess.run([sys.executable, "-X", "utf8", tool, *args],
                                    input=raw, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(b"power", result.stderr)
            self.assertFalse((self.base / "script.json").exists())
            self.assertEqual((self.base / "validation-error.json").exists(), not args)
        issue = json.loads((self.base / "validation-error.json").read_bytes())
        self.assertEqual((issue["event"], issue["actual"]), (2, 0.25))
        self.assertEqual(issue["expected"]["minimum"], 0.3)
        scene = dict(**patch, actor="architect", speech="private-test-marker",
                     state="talking", zone="desk")
        with self.assertRaises(direct.PublicationError) as caught:
            direct.publish(self.config, self.ctx.workspace, self.data[0],
                           dict(summary="試験", scenes=[scene]), None)
        error = caught.exception.detail
        self.assertEqual((error["event"], error["actual"], error["limit"]), (2, 0.25, 0.3))
        self.assertTrue(error["path"].endswith("/power"))
        self.assertNotIn("private-test-marker", str(caught.exception))
        self.assertFalse(list((self.ctx.workspace / "library").iterdir()))

    def test_constraint_changes_refresh_brief_and_unknown_rules_stop(self):
        from shutil import copytree
        for name in ["contracts", "catalog"]:
            copytree(name, self.base / name)
        path = self.base / "contracts/scenario.schema.json"
        schema = json.loads(path.read_bytes())
        direction = schema["properties"]["scenes"]["items"]["properties"]["direction"]
        power = direction["properties"]["reactions"]["items"]["properties"]["power"]
        before, tag = direct.direction_catalog(self.base, self.config["cast"])
        power["minimum"] = 0.6
        path.write_text(json.dumps(schema))
        after, next_tag = direct.direction_catalog(self.base, self.config["cast"])
        self.assertNotEqual(tag, next_tag)
        self.assertEqual(after["limits"]["direction.reactions[].power"]["minimum"], 0.6)
        direction = dict(reactions=[dict(actor="architect", power=0.4)])
        draft = dict(summary="試験", changes=[dict(event=1, direction=direction)])
        brief = {"actions": [{"event": 1}]}
        customize(brief, draft, before)
        with self.assertRaisesRegex(ValueError, "power"):
            customize(brief, draft, after)
        power["multipleOf"] = 0.1
        path.write_text(json.dumps(schema))
        with self.assertRaisesRegex(ValueError, "未対応"):
            direct.direction_catalog(self.base)

    def test_character_sheets_follow_cast_and_cannot_change_on_update(self):
        profile = dict(
            personality="冷静", voice="簡潔", gesture="頷く", example="確認します。"
        )
        brief = dict(cast=[dict(id="lead")], actions=[dict(event=1)])
        changes = dict(summary="試験", changes=[])
        for sheets in [
            None,
            {},
            {"other": profile},
            {"lead": dict(profile, voice=" ")},
            {"lead": dict(profile, voice="\ufeff")},
            {"lead": dict(profile, gesture="x" * 65)},
            {"lead": dict(profile, agent="other")},
        ]:
            with self.assertRaises(ValueError):
                customize(brief, dict(changes, characters=sheets), self.catalog)
        with self.assertRaises(ValueError):
            customize(dict(actions=[]), dict(changes, characters={"lead": profile}), self.catalog)

    async def submit_sample(self, role, prompt, **kwargs):
        path = kwargs["outputs"][0]["path"]
        sheet = dict(personality="a", voice="b", gesture="c", example="d")
        draft = dict(
            summary="試験",
            characters={a["id"]: sheet for a in self.config["cast"]},
            changes=[dict(event=2, speech="確認しました")],
        )
        (self.ctx.workspace / path).write_text(json.dumps(draft))
        return dict(job=4, state="approval", work_result="completed", session=123,
                    uncollected_outputs=[], outputs=[path])

    def assert_unpublished(self):
        self.assertTrue((self.base / ".theater/first-show.pending").exists())
        self.assertFalse((self.base / ".theater/first-show.json").exists())
        self.assertFalse(list((self.ctx.workspace / "library").glob("*.json")))

    async def test_invalid_composition_never_accepted(self):
        self.ctx.instruct.side_effect = self.submit_sample
        records, cursor = self.data
        bad = ([dict(records[0], time="invalid")], cursor)
        with patch.object(direct, "collect", return_value=bad):
            with self.assertRaisesRegex(direct.PublicationError, "Missing timestamp"):
                await direct.run(self.ctx, "first-show")
        self.ctx.review.assert_not_called()
        self.assert_unpublished()

    async def test_pending_vote_does_not_publish_or_retry(self):
        self.ctx.instruct.side_effect = self.submit_sample
        self.ctx.review.return_value = {"state": "approval"}
        with patch.object(direct, "collect", return_value=self.data):
            self.assertIn("決裁未完了", await direct.run(self.ctx, "first-show"))
        self.ctx.review.assert_called_once()
        self.assertEqual(self.ctx.review.call_args.args[:2], (4, True))
        self.ctx.instruct.assert_awaited_once()
        self.assert_unpublished()

    async def test_review_error_stops_before_publish(self):
        self.ctx.instruct.side_effect = self.submit_sample
        self.ctx.review.side_effect = ValueError("決裁権なし")
        with patch.object(direct, "collect", return_value=self.data):
            with self.assertRaisesRegex(ValueError, "決裁権なし"):
                await direct.run(self.ctx, "first-show")
        self.ctx.review.assert_called_once()
        self.assert_unpublished()

    async def test_pipeline(self):
        async def act(role, prompt, **kwargs):
            self.assertEqual(role, "director")
            self.assertNotIn("private-test-marker", prompt)
            tool = self.ctx.workspace / kwargs["inputs"][1]
            brief = json.loads((tool.parent / "brief.json").read_bytes())
            event = brief["actions"][0]["event"]
            self.assertEqual(kwargs["source"], "new" if event == 2 else 41)
            self.assertEqual("cast" in brief, event == 2)
            self.assertEqual("catalog" in brief, event == 2)
            if event == 2:
                self.assertEqual(
                    brief["catalog"], public_catalog(self.catalog)
                )
            self.assertNotIn("private-test-marker", json.dumps(brief))
            script = dict(
                summary="作業中",
                changes=[
                    dict(
                        event=event, speech="確認中です", direction={"camera": "close"}
                    )
                ],
            )
            if "cast" in brief:
                script["characters"] = {
                    actor["id"]: dict(
                        personality="穏やか",
                        voice="丁寧",
                        gesture="頷く",
                        example="確認しました。",
                    )
                    for actor in brief["cast"]
                }
            else:
                self.assertNotIn("characters", brief)
                self.assertNotIn("characterHints", brief)
                output = subprocess.check_output(
                    [sys.executable, "-X", "utf8", tool, "--characters", "architect"]
                )
                self.assertEqual(list(json.loads(output)), ["architect"])
                self.assertEqual(json.loads(output)["architect"]["voice"], "丁寧")
            subprocess.run(
                [sys.executable, tool], input=json.dumps(script).encode(), check=True
            )
            return dict(
                job=100 + event,
                state="approval",
                work_result="completed",
                session=39 + event,
                uncollected_outputs=[],
                outputs=[kwargs["outputs"][0]["path"]],
            )

        self.ctx.instruct.side_effect = act
        with patch.object(direct, "collect", return_value=self.data):
            result = await direct.run(self.ctx, "first-show")
        self.assertIn("上演版", result)
        self.ctx.review.assert_called_once()
        self.assertEqual(self.ctx.review.call_args.args[:2], (102, True))
        show = next((self.ctx.workspace / "library").glob("*.json")).read_text(
            encoding="utf8"
        )
        self.assertNotIn("private-test-marker", show)
        self.assertEqual(json.loads(show)["scenes"][0]["fact"]["event"], 2)
        self.assertFalse((self.base / ".theater/first-show.pending").exists())
        self.assertEqual(
            json.loads((self.base / ".theater/first-show.json").read_bytes())["cursor"],
            2,
        )
        self.ctx.job = 4
        delta = direct.records_for(self.config, [dict(self.row, id=3)], 2)
        with patch.object(direct, "collect", return_value=delta):
            await direct.run(self.ctx, "first-show")
        checkpoint = json.loads((self.base / ".theater/first-show.json").read_bytes())
        self.assertEqual(checkpoint["session"], 42)
        self.assertEqual(self.ctx.review.call_args.args[:2], (103, True))
        latest = json.loads(
            (
                self.ctx.workspace / "library" / (checkpoint["show"] + ".json")
            ).read_bytes()
        )
        self.assertEqual([s["fact"]["event"] for s in latest["scenes"]], [2, 3])
        self.assertEqual(latest["scenes"][1]["direction"]["camera"], "close")
        self.assertEqual(latest["cast"], json.loads(show)["cast"])
        self.assertTrue(all(a["profile"]["voice"] == "丁寧" for a in latest["cast"]))
        self.ctx.job = 5
        self.ctx.instruct.side_effect = ValueError("継続不能")
        with patch.object(
            direct,
            "collect",
            return_value=direct.records_for(self.config, [dict(self.row, id=4)], 3),
        ):
            with self.assertRaisesRegex(ValueError, "継続不能"):
                await direct.run(self.ctx, "first-show")
        self.assertEqual(self.ctx.instruct.await_count, 3)
        self.assertEqual(self.ctx.review.call_count, 2)
        self.assertEqual(
            json.loads((self.base / ".theater/first-show.json").read_bytes()),
            checkpoint,
        )
        self.assertTrue((self.base / ".theater/first-show.pending").exists())
