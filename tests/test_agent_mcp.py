"""Stdio integration tests against a synthetic, isolated loopback service."""
import http.server
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import unittest
from unittest.mock import patch

import agent_mcp as mcp


TOKEN = "X" * 43
ID = "a" * 24
META = {mcp.NS + "protocolVersion": mcp.MODERN, mcp.NS + "clientCapabilities": {}}


def rpc(method, uid=1, **params):
    return {"jsonrpc": "2.0", "id": uid, "method": method, "params": params}


def tool(action, **args):
    return rpc("tools/call", name="kinsabots_" + action, arguments=args, _meta=META)


def encode(*frames):
    return b"".join(json.dumps(frame).encode() + b"\n" for frame in frames)


class MCPTests(unittest.TestCase):
    def test_discovery_and_versions(self):
        server = mcp.Server()
        discovery = server.handle(rpc("server/discover", _meta=META))["result"]
        self.assertIn(mcp.MODERN, discovery["supportedVersions"])
        self.assertEqual(discovery["resultType"], "complete")
        self.assertEqual(server.handle(rpc("tools/list"))["error"]["code"], -32602)
        invalid = {**META, mcp.NS + "protocolVersion": "1900-01-01"}
        self.assertEqual(server.handle(rpc("tools/list", _meta=invalid))["error"]["code"], -32022)
        result = server.handle(rpc("tools/list", _meta=META))["result"]
        for reply in (discovery, result):
            self.assertEqual((reply["ttlMs"], reply["cacheScope"]), (0, "private"))
        self.assertEqual({t["name"] for t in result["tools"]}, set(mcp.ACTIONS))
        for version in mcp.LEGACY:
            init = server.handle(rpc("initialize", protocolVersion=version))
            self.assertEqual(init["result"]["protocolVersion"], version)
            self.assertEqual(server.handle(rpc("ping"))["result"], {})
        self.assertEqual(server.handle(rpc("tools/call", name="owner"))["error"]["code"], -32602)

    @patch.object(mcp, "post")
    def test_untrusted_inputs_never_reach_api(self, post):
        server = mcp.Server()
        with patch.dict(os.environ, {"KINSABOTS_AGENT_TOKEN": TOKEN}, clear=True):
            no_id = tool("approval", id=ID, rev=1, note="Question")
            no_id.pop("id")
            self.assertIsNone(server.handle(no_id))
            report = dict(id=ID, rev=1, note="Started", status="doing")
            for bad in (dict(rev=True), dict(note=" "), dict(progress=101), dict(status="done"),
                        dict(cost_usd=-1), dict(tokens=True), dict(note=TOKEN), dict(model="x"*101)):
                self.assertTrue(server.handle(tool("report", **{**report, **bad}))["result"]["isError"])
            for request in (tool("list", agent=ID), tool("list", project=ID), tool("memory", query=""),
                            tool("handoff", id=ID, rev=1, note="Please transfer", target="oops")):
                self.assertTrue(server.handle(request)["result"]["isError"])
            for bad_port in ("0", "65536", "https://example.org", "-3"):
                os.environ["KINSABOTS_PORT"] = bad_port
                self.assertTrue(server.handle(tool("list"))["result"]["isError"])
            del os.environ["KINSABOTS_PORT"]
            for bad_token in ("", TOKEN + "\n", TOKEN[:-1]):
                os.environ["KINSABOTS_AGENT_TOKEN"] = bad_token
                self.assertTrue(server.handle(tool("list"))["result"]["isError"])
        post.assert_not_called()

    @patch.object(mcp, "post")
    def test_bad_frames_do_not_dispatch(self, post):
        stream = io.BytesIO(b'{"v":1,"v":2}\nNaN\n\xff\n' + b"x" * (mcp.MAX_FRAME+1) + encode(tool("list")))
        out = io.StringIO()
        mcp.serve(stream, out)
        codes = [json.loads(line)["error"]["code"] for line in out.getvalue().splitlines()]
        self.assertEqual(codes, [-32700, -32700, -32700, -32600])
        post.assert_not_called()

    def test_real_stdio_loopback_and_safe_errors(self):
        calls = []

        class Hub(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                calls.append((self.path, self.headers["Authorization"], body))
                status = {6: 403, 7: 409, 8: 302}.get(len(calls), 200)
                self.send_response(status)
                if status == 302:
                    self.send_header("Location", "/never-follow")
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"tasks":[]}' if len(calls) <= 5 else json.dumps({"secret":TOKEN}).encode())

        hub = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Hub)
        self.addCleanup(hub.server_close)
        threading.Thread(target=hub.serve_forever, daemon=True).start()
        self.addCleanup(hub.shutdown)
        task = dict(id=ID, rev=7, note="Please check draft")
        frames = [rpc("initialize", protocolVersion=mcp.LEGACY[0]),
                  {"jsonrpc":"2.0","method":"notifications/initialized"}, rpc("tools/list")]
        actions = [dict(action="list", model="example"),
                   dict(action="report", **task, status="review", progress=100, tokens=10, cost_usd=0.001),
                   dict(action="handoff", **task, target="b"*24), dict(action="approval", **task),
                   dict(action="memory", query="draft")] + [{"action":"list"}]*4
        for uid, data in enumerate(actions, 3):
            request = tool(**data)
            del request["params"]["_meta"]
            request["id"] = uid
            frames.append(request)
        run = subprocess.run([sys.executable, "-I", "-B", str(Path(mcp.__file__).resolve())],
                             input=encode(*frames), capture_output=True, check=True, timeout=10,
                             env={"KINSABOTS_PORT":str(hub.server_port), "KINSABOTS_AGENT_TOKEN":TOKEN})
        self.assertEqual(run.stderr, b"")
        self.assertNotIn(TOKEN.encode(), run.stdout)
        self.assertEqual(calls, [("/api/agent-mcp", "Bearer " + TOKEN, d) for d in actions])
        replies = [json.loads(line)["result"] for line in run.stdout.splitlines()]
        self.assertEqual(len(replies[1]["tools"]), 5)
        self.assertEqual([r["isError"] for r in replies[2:]], [False]*5 + [True]*4)
        self.assertEqual(replies[2]["structuredContent"], {"tasks":[]})
