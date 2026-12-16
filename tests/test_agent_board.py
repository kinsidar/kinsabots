"""Scoped assignments, agent reports and MCP transport against disposable databases."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

import server
import agent_board as agents
import store as s
import taskboard


def owner(action='list', **kw):
    return agents.owner(dict(action=action, **kw), command='agent_mcp.py', port=8610, coordinator='OpenClaw')


def connect(name, project='', memory=False):
    snapshot = owner('connect', name=name, project=project, memory=memory)
    return next(a['id'] for a in snapshot['agents'] if a['name']==name), snapshot['token']


def call(token, action='list', **kw):
    return agents.dispatch(token, dict(action=action, **kw))


class AgentBoardTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        override = patch.object(s, 'DATA', Path(tmp.name)/'data')
        override.start()
        self.addCleanup(override.stop)
        s.init()
        with s.db(True) as c:
            c.execute("INSERT INTO projects VALUES('myproject','Studio','',1,1)")
        self.uid, self.token = connect('Writer')
        self.task = taskboard.request(dict(action='create', title='Make a proof', request=s.ident()))['id']
        owner('assign', id=self.task, rev=1, agent=self.uid)

    def test_access(self):
        snapshot = owner()
        self.assertNotIn(self.token, json.dumps(snapshot))
        self.assertNotIn('digest', json.dumps(snapshot))
        self.assertEqual(snapshot['agents'][0]['status'], 'unpaired')
        other, key = connect('Reader', 'myproject')
        self.assertEqual(call(key)['tasks'], [])
        self.assertEqual(call(self.token)['peers'], [])
        self.assertEqual(set(call(self.token)), {'agent','tasks','decisions','peers'})
        visible = call(self.token)['tasks'][0]
        self.assertNotIn('source', visible)
        self.assertNotIn('completion_note', visible)
        with self.assertRaises(s.Invalid):
            owner('assign', id=self.task, rev=2, agent=other)
        for bad in [other, self.uid, s.ident()]:
            with self.assertRaises(s.Invalid):
                call(self.token,'handoff',id=self.task,rev=2,target=bad,note='Check')
        for bad in ['inbox','assign','revoke','connect','decide','create','get','delete','t3']:
            with self.assertRaises(s.Invalid):
                call(self.token, bad)
        taskboard.request(dict(action='update',id=self.task,rev=2,project='myproject',request=s.ident()))
        self.assertEqual(call(self.token)['tasks'], [])
        self.assertEqual(call(key)['tasks'], [])
        self.assertFalse(owner()['tasks'][0]['agent'])

    def test_memory(self):
        _, key = connect('Reader', 'myproject', True)
        with s.db(True) as c:
            for scope, body in [('myproject','blue proof'),('shared','blue private'),('main','blue unrelated')]:
                c.execute("INSERT INTO memory VALUES(?,1,?,?,'','active',1)",(s.ident(),scope,body))
        self.assertEqual([x['body'] for x in call(key,'memory',query='Blue')['matches']], ['blue proof'])
        with self.assertRaises(s.Invalid):
            call(self.token,'memory',query='blue')
        with self.assertRaises(s.Invalid):
            connect('Invalid', '', True)
        with s.db(True) as c:
            c.execute("DELETE FROM memory WHERE scope='myproject'")
        self.assertEqual(call(key,'memory',query='blue')['matches'], [])

    def test_owner_decisions_and_handoff(self):
        peer, key = connect('Reviewer')
        call(key)
        call(self.token,'approval',id=self.task,rev=2,note='Use blue?')
        rid = owner()['requests'][0]['id']
        with self.assertRaises(s.Invalid):
            call(self.token,'report',id=self.task,rev=3,status='doing',note='Continuing')
        owner('decide',id=rid,approve=False)
        with self.assertRaises(s.Invalid):
            owner('decide',id=rid,approve=True)
        self.assertEqual(call(self.token)['decisions'][0]['state'],'declined')
        call(self.token,'handoff',id=self.task,rev=4,note='Check contrast',target=peer)
        self.assertEqual(call(key)['tasks'], [])
        owner('decide',id=owner()['requests'][0]['id'],approve=True)
        self.assertEqual(call(self.token)['tasks'], [])
        self.assertEqual(call(key)['tasks'][0]['rev'],6)
        call(key,'report',id=self.task,rev=6,status='review',note='Verified two proofs.',progress=100)
        result = taskboard.request(dict(action='get',id=self.task),assistant=True)
        self.assertEqual((result['status'], result['agent_name'], result['agent_progress']),('review','Reviewer',100))
        taskboard.request(dict(action='update',id=self.task,rev=7,status='done',request=s.ident()))
        self.assertEqual(call(key)['tasks'], [])

    def test_revoke(self):
        call(self.token,'approval',id=self.task,rev=2,note='Use blue?')
        snapshot = owner('revoke',agent=self.uid)
        self.assertFalse(snapshot['requests'])
        self.assertEqual(snapshot['tasks'][0]['status'],'open')
        self.assertEqual(snapshot['tasks'][0]['rev'],4)
        self.assertFalse(snapshot['tasks'][0]['agent'])
        for action in agents.FIELDS:
            with self.assertRaises(s.Invalid):
                call(self.token,action)

    def test_atomic_reports(self):
        report = dict(id=self.task,rev=2,status='doing',progress=20,note='Testing',tokens=100,cost_usd=0.01)
        for change in [dict(progress=True),dict(rev=True),dict(cost_usd=float('nan')),dict(tokens=-1),
                       dict(note=' '),dict(status='done'),dict(cost_usd=float('inf')),dict(progress=110)]:
            with self.assertRaises(s.Invalid):
                call(self.token,'report',**{**report,**change})
        def send(_):
            try:
                call(self.token,'report',**report)
                return True
            except s.Invalid:
                return False
        with ThreadPoolExecutor(2) as pool:
            self.assertEqual(sum(pool.map(send,range(2))),1)
        self.assertEqual(owner()['agents'][0]['tokens'],100)
        self.assertAlmostEqual(owner()['agents'][0]['cost_usd'],0.01)
        self.assertEqual(owner()['agents'][0]['status'],'working')

    def test_http_and_stdio_end_to_end(self):
        from http.server import ThreadingHTTPServer
        httpd = ThreadingHTTPServer(('127.0.0.1',0),server.Handler)
        httpd.openclaw = False
        httpd.access = dict(domain='fixture.invalid',owner='tester@example.invalid')
        self.addCleanup(httpd.server_close)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.shutdown)
        def post(path='agent-mcp', **headers):
            with_conn = http.client.HTTPConnection('127.0.0.1',httpd.server_port,timeout=4)
            try:
                with_conn.request('POST','/api/'+path,'{"action":"list"}',
                                  {'Content-Type':'application/json','Authorization':'Bearer '+self.token,**headers})
                return with_conn.getresponse().status
            finally:
                with_conn.close()
        self.assertEqual(post(),200)
        self.assertEqual(post('agents'),403)
        self.assertEqual(post(Host='example.invalid'),403)
        self.assertEqual(post(Origin='http://example.invalid'),403)
        self.assertEqual(post(**{'X-Forwarded-For':'127.0.0.1'}),403)
        frames = [('initialize',dict(protocolVersion='2025-11-25',capabilities={},clientInfo=dict(name='fixture',version='1'))),
                  ('tools/call',dict(name='kinsabots_list',arguments={})),
                  ('tools/call',dict(name='kinsabots_report',arguments=dict(id=self.task,rev=2,status='doing',note='Proof ready',progress=80)))]
        payload = ''.join(json.dumps(dict(jsonrpc='2.0',id=i,method=m,params=p))+'\n' for i,(m,p) in enumerate(frames))
        script = Path(__file__).resolve().parents[1]/'agent_mcp.py'
        proc = subprocess.run([sys.executable,'-I',str(script)],input=payload,text=True,check=True,
                              capture_output=True,timeout=12,
                              env=dict(KINSABOTS_AGENT_TOKEN=self.token,KINSABOTS_PORT=str(httpd.server_port)))
        self.assertNotIn(self.token,proc.stdout+proc.stderr)
        _, listed, result = [json.loads(line)['result'] for line in proc.stdout.splitlines()]
        self.assertEqual(listed['structuredContent']['tasks'][0]['id'],self.task)
        self.assertFalse(result['isError'])
        self.assertEqual(owner()['tasks'][0]['progress'],80)
        owner('revoke',agent=self.uid)
        self.assertEqual(post(),403)
