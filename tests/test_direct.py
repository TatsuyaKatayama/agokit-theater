import json
from pathlib import Path
from shutil import which
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from organizations.director.workflows import direct
from director.script import check


class DirectorTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.base = Path(self.enterContext(TemporaryDirectory())).resolve()
        workspace = self.base / 'workspaces/screening'
        workspace.mkdir(parents=True)
        self.ctx = SimpleNamespace(role='secretary', job=3, org=SimpleNamespace(base=self.base),
                                   project='screening', workspace=workspace, instruct=AsyncMock())
        cfg = json.loads(Path('organizations/director/theater.example.json').read_bytes())
        cfg['first-show'].update(cli=sys.executable,node=which('node'),theater=str(Path.cwd()),
                                 source=str(self.base / 'source'))
        (self.base / 'theater.local.json').write_text(json.dumps(cfg))
        self.config = cfg['first-show']
        self.row = dict(project='example',job=101,parent_job=100,time='unused',id=2,kind='response',
                        at='2026-01-02T00:00:05Z',agent='architect',content='protected',body='secret')
        self.data = direct.records_for(self.config, [self.row], 0)

    def test_scope(self):
        self.assertNotIn('secret',json.dumps(self.data))
        self.assertEqual(direct.records_for(self.config, [dict(self.row,job=99)],0),([],2))
        for row in (dict(self.row,project='other'),dict(self.row,id=0)):
            with self.assertRaises(ValueError):
                direct.records_for(self.config,[row],0)

    def test_review_run_requires_explicit_job_and_verdict(self):
        row = dict(self.row, kind='finish', job=None, run='review-1', actor='agokit',
                   workflow='review', state='completed', branch='revise')
        self.assertEqual(direct.records_for(self.config,[row],0), ([],2))
        config = dict(self.config, runs={'review-1':102})
        def record(**fields):
            return direct.records_for(config,[dict(row,**fields)],0)[0][0]
        self.assertEqual(record()['jobLink'], 'run')
        self.assertEqual(record()['job'], 102)
        self.assertEqual(record()['actor'], 'agokit')
        self.assertEqual(record()['branch'], 'revise')
        self.assertEqual(record(branch='pass')['branch'], 'pass')
        for change in [dict(branch=None),dict(kind='start'),dict(workflow='meeting')]:
            self.assertNotIn('branch', record(**change))
        self.assertEqual(direct.records_for(config,[dict(row,job=999)],0), ([],2))

    def test_script_handoff_and_workflow_cues(self):
        show = json.loads(Path('samples/checkout-01.json').read_bytes())
        brief = dict(cast=show['cast'], records=[s['fact'] for s in show['scenes']])
        scenes = [dict(event=s['fact']['event'], **{k:v for k,v in s.items()
                  if k not in ('fact','at','step')}) for s in show['scenes']]
        draft = dict(summary='試験', scenes=scenes)
        self.assertEqual(check(brief,draft), draft)
        handoff = next(s for s in scenes if s['event']==112)
        brief['previous_events'] = [dict(event=111,actor='engineer')]
        check(brief,dict(summary='引継ぎ',scenes=[handoff]))
        for cue in [dict(kind='review',branch='pass'),dict(handoff['cue'],sourceEvent=999),
                    dict(kind='distribute',assignments=[])]:
            with self.assertRaises(ValueError):
                check(brief,dict(summary='試験',scenes=[dict(handoff,cue=cue)]))

    async def test_no_delta(self):
        with patch.object(direct,'collect',return_value=([],5)):
            self.assertIn('差分なし',await direct.run(self.ctx,'first-show'))
        self.ctx.instruct.assert_not_called()

    async def test_anomaly_stops(self):
        self.ctx.instruct.return_value={'state':'failed'}
        with patch.object(direct,'collect',return_value=self.data):
            self.assertIn('停止',await direct.run(self.ctx,'first-show'))
            self.assertTrue((self.base/'.theater/first-show.pending').exists())
            self.assertFalse((self.base/'.theater/first-show.json').exists())
        self.ctx.instruct.assert_awaited_once()

    async def test_pipeline(self):
        async def act(role,prompt,**kwargs):
            self.assertEqual(role,'director')
            self.assertNotIn('secret',prompt)
            tool = self.ctx.workspace / kwargs["inputs"][1]
            script = dict(summary='作業中', scenes=[dict(event=2, actor='architect', state='working',
                          zone='desk', speech='確認中です')])
            subprocess.run([sys.executable,tool],input=json.dumps(script).encode(),check=True)
            return dict(state='approval',work_result='completed',uncollected_outputs=[],
                        outputs=[kwargs['outputs'][0]['path']])
        self.ctx.instruct.side_effect=act
        with patch.object(direct,'collect',return_value=self.data):
            result = await direct.run(self.ctx,'first-show')
        self.assertIn('上演版',result)
        show = next((self.ctx.workspace/'library').glob('*.json')).read_text(encoding='utf8')
        self.assertNotIn('secret',show)
        self.assertEqual(json.loads(show)['scenes'][0]['fact']['event'],2)
        self.assertFalse((self.base/'.theater/first-show.pending').exists())
        self.assertEqual(json.loads((self.base/'.theater/first-show.json').read_bytes())['cursor'],2)
