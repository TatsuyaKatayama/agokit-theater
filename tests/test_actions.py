from unittest import TestCase
from director.actions import plan, workflow_lines
from tempfile import TemporaryDirectory
from pathlib import Path


class Actions(TestCase):
    def setUp(self):
        self.cfg = dict(
            cast=[dict(id=k, name=k) for k in ["secretary", "author", "reviewer"]],
            steps=[
                dict(title="設計", actor="author", parents=[]),
                dict(title="監査", actor="reviewer", parents=[0]),
            ],
            routes={"1": dict(inputStep=0, artifact="設計書")},
        )

    def row(self, i, kind, wf, step=0, **extra):
        return dict(
            event=i,
            step=step,
            kind=kind,
            workflow=wf,
            actor="secretary",
            run=wf,
            session=step + 1,
            **extra,
        )

    def test_both_sides_and_review(self):
        r = self.row
        records = [
            r(1, "request", "instruction"),
            r(2, "response", "instruction", status="completed"),
            r(3, "request", "review", 1),
            r(4, "response", "review", 1),
            r(5, "finish", "review", 1, branch="revise"),
        ]
        actions = plan(self.cfg, records)
        self.assertEqual(
            [a["actor"] for a in actions],
            ["secretary", "author", "author", "reviewer", "reviewer"],
        )
        self.assertEqual(actions[1]["cue"], dict(kind="visit", visitor="author", target="secretary"))
        self.assertEqual(actions[2]["cue"]["target"], "reviewer")
        self.assertNotIn("cue", actions[3])
        self.assertEqual(actions[4]["cue"], dict(kind="visit", visitor="reviewer", target="author"))
        self.assertEqual(actions[2]["cue"]["sourceEvent"], 2)
        self.assertIn("修正", actions[-1]["speech"])
        previous = [dict(**s, fact=f) for s, f in zip(actions, records)]
        self.assertEqual(
            plan(self.cfg, records[2:], previous[:2])[0]["cue"], actions[2]["cue"]
        )
        self.assertNotIn("sourceEvent", plan(self.cfg, records[2:])[0]["cue"])
        self.assertNotIn("cue", plan(self.cfg, [r(9, "not_sent", "instruction")])[0])

    def test_split_batches_retain_requesters_and_verdict(self):
        self.cfg["routes"] = {}
        r = self.row
        records = [
            r(1, "request", "instruction"),
            r(2, "response", "instruction", status="completed"),
            r(3, "request", "review", 1),
            r(4, "response", "review", 1, status="unknown"),
            r(5, "finish", "review", 1, branch="pass"),
        ]
        records[-1].pop("session")
        whole = plan(self.cfg, records)
        self.assertEqual(whole[2]["cue"]["sourceEvent"], 2)
        self.assertEqual(whole[-1]["cue"]["target"], "author")
        for split in range(1, len(records)):
            prior = [dict(**s, fact=f) for s, f in zip(whole[:split], records)]
            suffix = plan(self.cfg, records[split:], prior)
            self.assertEqual([s.get("cue") for s in suffix],
                             [s.get("cue") for s in whole[split:]])

    def test_return_only_to_matched_requester(self):
        ask = self.row(1, "request", "consult")
        done = self.row(2, "response", "consult", status="completed")
        self.assertEqual(plan(self.cfg, [ask, done])[1]["cue"]["visitor"], "author")
        for change in [dict(session=9), dict(status="unknown"), dict(run="other")]:
            self.assertNotIn("cue", plan(self.cfg, [ask, dict(done, **change)])[1])
        self.cfg["routes"]["1"]["to"] = "secretary"
        next_request = self.row(3, "request", "instruction", 1)
        report, onward = plan(self.cfg, [ask, done, next_request])[1:]
        self.assertEqual(report["cue"]["target"], onward["cue"]["target"])
        self.assertEqual(onward["cue"]["sourceEvent"], report["event"])

    def test_meeting_uses_both_rounds(self):
        rows = [
            self.row(i + 1, "response", "meeting", agent=person, operation=op)
            for i, (person, op) in enumerate(
                [
                    ("author", "opinion"),
                    ("reviewer", "opinion"),
                    ("author", "proposal"),
                    ("reviewer", "proposal"),
                ]
            )
        ]
        result = plan(self.cfg, rows)
        self.assertEqual(len(result), 4)
        self.assertTrue(
            all(s["cue"]["participants"] == ["author", "reviewer"] for s in result)
        )
        self.assertNotEqual(result[0]["speech"], result[2]["speech"])

    def test_routes(self):
        self.cfg["routes"]["0"] = dict(
            assignments=[dict(actor=k, task=k) for k in ["author", "reviewer"]],
            participants=["author", "reviewer"],
            notes={"keep": "A", "problem": "B", "try": "C"},
        )
        for wf, kind in [
            ("distribute", "distribute"),
            ("approval", "owner"),
            ("retrospective", "retrospective"),
        ]:
            self.assertEqual(
                plan(self.cfg, [self.row(1, "start", wf)])[0]["cue"]["kind"], kind
            )

    def test_static_snippets(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "workflows"
            root.mkdir()
            (root / "wf.py").write_text(
                'raise Exception()\nctx.instruct("author", task)\n'
            )
            self.assertEqual(
                workflow_lines(
                    dict(source=tmp, workflowFile="wf.py", callLines={"0": 2})
                ),
                {0: 'ctx.instruct("author", task)'},
            )
