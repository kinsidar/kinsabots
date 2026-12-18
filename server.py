"""Single-user community launcher. Serve only the application on IPv4 loopback."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
import os
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
SITE = ROOT / 'docs'
sys.path.insert(0, str(ROOT / 'core'))
import store
import agent_board
import chat
import daily_review
import knowledge
import memory_library
import planning
import taskboard
import workspace_search

ASSETS = frozenset("""
index.html library.html app.js agents.js agents.css devices-view.css devices-view.js gmail-connection.js
icon.svg mac-intent.js memory-library.css memory-library.js mobile.css mobile.js
planning.js planning.css design.css newsreader.woff2 Newsreader-OFL.txt coast.svg
agenda.css agenda.js alerts.js daybook.js brief.js
style.css taskboard.css taskboard.js workspace-routes.js workspace-search.js
""".split())


def asset(name):
    if name in ('client.js', 'local.js'):
        return (ROOT / name).read_bytes()
    if name not in ASSETS:
        return None
    if name.endswith('.woff2'):
        return (SITE / name).read_bytes()
    content = (SITE / name).read_text(encoding='utf-8')
    if name.endswith('.html'):
        content = re.sub('<!-- demo-start -->.*?<!-- demo-end -->',
                         '<script defer src="./local.js"></script>', content, flags=re.S)
        content = (content.replace('data-mode="demo"', 'data-mode="local"')
                   .replace("connect-src 'none'", "connect-src 'self'")
                   .replace('Kinsabots · Interactive demo', 'Kinsabots')
                   .replace('Kinsabots · Demo', 'Private workspace')
                   .replace('Sample data · Replies are simulated', 'Your Main conversation')
                   .replace('Check my inbox', '/tasks').replace('Plan Lisbon', '/task ')
                   .replace('>Plan Lisbon<', '>Add a task<').replace('>/task <','>Add a task<')
                   .replace('>/tasks<','>My tasks<').replace('What needs me today?', '/help')
                   .replace('>What needs me?<','>Help<'))
        content = re.sub('<button id="resetDemo".*?</p>', '', content)
    elif name == 'mobile.js':
        content = content.replace("'./demo/gateway.js'", "'./client.js'")
    return content.encode()


def api(path, body, enabled):
    if path == 'history':
        return dict(chat.history(), openclaw=enabled)
    if path == 'message':
        # A launcher restart can change the destination while Main remains open.
        store.require(body.get('openclaw') is enabled,
                      'Main mode changed. Reload and check the destination before sending.')
        return chat.send(body, enabled)
    if path == 'state':
        return dict(store.bootstrap(), reviewsWaiting=[], computerApps=[], desktopApps=[], attachmentLimits={})
    if path == 'chat':
        return dict(store.conversation(body.get('id')), reviews=[])
    if path == 'edit':
        return store.edit(body.get('kind'), body)
    if path == 'linked':
        return []
    if path == 'device-overview':
        return dict(devices=[dict(id='openclaw', name='This computer', role='Local workspace',
            connection=dict(state='connected',label='Connected',detail='Records are saved in your local SQLite database.'),
            next_step='Main uses your OpenClaw agent.' if enabled else 'Main is in local notebook mode.')])
    if path == 'gmail-connection' and body.get('action') == 'status':
        return dict(state='unavailable', message='Mail is disabled.')
    handlers = {'today': planning.today, 'planning': planning.request,
                'tasks': taskboard.request, 'daily-review': daily_review.request,
                'memory-library': memory_library.request, 'workspace-search': workspace_search.request,
                'knowledge-proposal': knowledge.request, 'knowledge-commit': knowledge.commit}
    store.require(path in handlers, 'This integration is unavailable in the community edition.')
    return handlers[path](body)


class WorkspaceServer(ThreadingHTTPServer):
    request_queue_size = 128


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def respond(self, value, status=200, mime='application/json'):
        data = value if isinstance(value, bytes) else json.dumps(value).encode()
        self.send_response(status)
        self.send_header('Content-Type', mime+'; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'")
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.end_headers()
        self.wfile.write(data)

    def valid_host(self):
        return self.headers.get_all('Host') == [f'127.0.0.1:{self.server.server_port}']

    def do_GET(self):
        if not self.valid_host():
            return self.respond({}, 403)
        name = urlsplit(self.path).path[1:] or 'index.html'
        if name == 'api/build':
            return self.respond({'version': '0000000000000001'})
        data = asset(name)
        if data is None:
            return self.respond({}, 404)
        mime = {'.js':'text/javascript', '.woff2':'font/woff2'}.get(Path(name).suffix, mimetypes.guess_type(name)[0])
        return self.respond(data, 200, mime)

    def do_POST(self):
        if self.path == '/api/agent-mcp':
            return agent_board.endpoint(self, self.respond)
        if 'Authorization' in self.headers:
            return self.respond({}, 403)
        if (not self.valid_host() or self.headers.get_all('Origin') != ['http://' + self.headers['Host']]
                or self.headers.get_all('X-Kinsabots') != ['1'] or self.headers.get_content_type() != 'application/json'
                or not self.path.startswith('/api/')):
            return self.respond({},403)
        try:
            length = int(self.headers.get('Content-Length','0'))
            store.require(0 < length <= 256*1024, 'Invalid request size.')
            body = json.loads(self.rfile.read(length))
            store.require(isinstance(body,dict), 'Invalid request.')
            if self.path == '/api/agents':
                value = agent_board.owner(body, command=ROOT / 'agent_mcp.py', port=self.server.server_port,
                                          coordinator='OpenClaw' if self.server.openclaw else 'Local notebook')
            else:
                value = api(self.path[5:], body, self.server.openclaw)
        except chat.StaleProject as error:
            return self.respond({'error':str(error),'code':'stale_project'},409)
        except store.Invalid as error:
            return self.respond({'error':str(error)},409)
        except (ValueError,KeyError,TypeError):
            return self.respond({'error':'Invalid request.'},400)
        except Exception:
            return self.respond({'error':'Could not complete the local request.'},500)
        self.respond(value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port',type=int,default=8610)
    parser.add_argument('--openclaw',action='store_true',help='Forward ordinary Main messages to your configured OpenClaw agent')
    args = parser.parse_args()
    os.umask(0o077)
    with WorkspaceServer(('127.0.0.1',args.port),Handler) as server:
        store.init()
        server.openclaw = args.openclaw
        print(f'Kinsabots is ready at http://127.0.0.1:{server.server_port}/',flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
