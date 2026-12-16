"""Exercise the local edition without calling an agent or accessing a real vault."""
import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import uuid

import server


class LauncherTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for name, value in [('DATA', Path(tmp.name) / 'data'), ('VAULT', None)]:
            override = patch.object(server.store, name, value)
            override.start()
            self.addCleanup(override.stop)
        server.store.init()

    @staticmethod
    def message(text):
        return dict(id=str(uuid.uuid4()), text=text)

    @patch.object(server.chat.subprocess, 'run')
    def test_local_tasks_and_retry(self, run):
        send = server.chat.send
        task = self.message('/task Buy tea')
        first = send(task)
        self.assertEqual(first, send(task))
        self.assertIn('Created task', first['messages'][-1]['text'])
        self.assertEqual(send(self.message('/tasks'))['messages'][-1]['text'].count('Buy tea'), 1)
        with self.assertRaises(server.store.Invalid):
            send(dict(task, text='Different prompt'))
        send(self.message('Notebook entry'))
        run.assert_not_called()

    @patch.object(server.chat.subprocess, 'run')
    def test_optional_agent(self, run):
        run.return_value.stdout = json.dumps(dict(status='ok', result=dict(payloads=[dict(text='Hello')])))
        turn = self.message('Hi')
        for _ in range(2):
            reply = server.chat.send(turn, enabled=True)
            self.assertEqual(reply['messages'][-1]['text'], 'Hello')
        run.assert_called_once()
        self.assertEqual(run.call_args.kwargs['input'], 'Hi')

    def test_local_boundaries(self):
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.Handler)
        httpd.openclaw = False
        self.addCleanup(httpd.server_close)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        self.addCleanup(httpd.shutdown)
        host = f'127.0.0.1:{httpd.server_port}'

        def request(path, method='GET', **headers):
            conn = http.client.HTTPConnection(host, timeout=4)
            try:
                conn.request(method, path, '{}' if method == 'POST' else None, headers)
                response = conn.getresponse()
                return response.status, response.read()
            finally:
                conn.close()

        status, html = request('/')
        self.assertEqual(status, 200)
        self.assertIn(b'data-mode="local"', html)
        self.assertNotIn(b'./demo/', html)
        for path in ['/data/kinsabots.sqlite', '/core/store.py', '/demo/tasks.js', '/../server.py']:
            self.assertEqual(request(path)[0], 404)
        self.assertEqual(request('/', Host='example.com')[0], 403)
        headers = {'Content-Type': 'application/json', 'Origin': 'http://' + host}
        self.assertEqual(request('/api/history', 'POST', **headers)[0], 403)
        headers['X-Kinsabots'] = '1'
        self.assertEqual(request('/api/history', 'POST', **headers)[0], 200)
        headers['Origin'] = 'https://example.com'
        self.assertEqual(request('/api/history', 'POST', **headers)[0], 403)
