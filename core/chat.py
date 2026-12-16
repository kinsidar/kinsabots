import json
import subprocess
import uuid

import store as s
import taskboard

MAIN = "c0ffee0000000000000a1a17"
LIMIT = 80
MAX_TEXT = 24000
STALE = 240
HELP = ("Use /task TITLE to create a task, /tasks or \"What needs me today?\" to see active tasks, "
        "or restart the server with --openclaw to use your configured agent.")
CMD = ["openclaw", "agent", "--session-key", "agent:main:kinsabots-community",
       "--message-file", "-", "--json", "--timeout", "180"]


def history():
    with s.db() as c:
        rows = c.execute("SELECT * FROM (SELECT rowid AS r, id, prompt, answer FROM turns WHERE chat=? "
                         "ORDER BY rowid DESC LIMIT ?) ORDER BY r", (MAIN, LIMIT)).fetchall()
    out = []
    for t in rows:
        out.append({"id": t["id"], "role": "user", "text": t["prompt"]})
        if t["answer"]:
            out.append({"id": t["id"] + ":a", "role": "assistant", "text": t["answer"]})
    return {"messages": out}


def _route(text, enabled):
    low = text.strip().casefold()
    if low == "/help":
        return "help"
    if low.startswith("/task ") or low == "/task":
        return "task"
    if low == "/tasks" or low.rstrip("?").strip() == "what needs me today":
        return "tasks"
    return "model" if enabled else "note"


def _link(t):
    label = str(t.get("title") or "Untitled").replace("[", "\\[").replace("]", "\\]")
    return f"[{label}](/library#task/{t.get('id', '')})"


def _local(route, text, rid):
    try:
        if route == "help":
            return HELP
        if route == "task":
            title = text.strip()[5:].strip()
            if not title:
                return "Try /task followed by a short title."
            r = taskboard.request(dict(action="create", title=title, status="open", request=rid))
            t = r.get("task") if isinstance(r.get("task"), dict) else r
            return f"Created task {_link({'title': title, **t})}."
        tasks = taskboard.request(dict(action="list", status="active", limit=12)).get("tasks") or []
        if not tasks:
            return "Nothing active needs you right now."
        lines = [f"- {_link(t)} — {t.get('status', '')}" + (f", due {t['due']}" if t.get("due") else "")
                 for t in tasks]
        return "**Active tasks**\n" + "\n".join(lines)
    except s.Invalid as error:
        return str(error)
    except Exception:
        return "The task board couldn't handle that request right now. Please try again."


def _model(text):
    try:
        r = subprocess.run(CMD, input=text, text=True, timeout=200, capture_output=True, check=True)
        j = json.loads(r.stdout)
        if j.get("status") != "ok" or any(p.get("isError") for p in j["result"]["payloads"]):
            raise ValueError
        parts = [p["text"] for p in j["result"]["payloads"] if isinstance(p, dict) and isinstance(p.get("text"), str)]
        return "\n\n".join(parts).strip() or "OpenClaw returned no text."
    except Exception:
        return "OpenClaw couldn't answer this message (it may be unavailable or timed out). Your message is saved."


def send(d, enabled=False):
    s.require(isinstance(d, dict), "request must be an object")
    rid, text, att = d.get("id"), d.get("text"), d.get("attachments", [])
    try:
        ok = isinstance(rid, str) and str(uuid.UUID(rid)) == rid.lower()
    except ValueError:
        ok = False
    s.require(ok, "id must be a UUID string")
    rid = rid.lower()
    s.require(isinstance(text, str) and text.strip() != "", "text is required")
    s.require(len(text) <= MAX_TEXT, f"text exceeds {MAX_TEXT} characters")
    s.require(att == [], "attachments are not supported")
    now = s.now()
    with s.db(True) as c:
        c.execute("INSERT OR IGNORE INTO chats(id,title,project,topic,updated,archived) VALUES(?,?,?,?,?,0)",
                  (MAIN, "Main", "", "main", now))
        old = c.execute("SELECT * FROM turns WHERE id=?", (rid,)).fetchone()
        if old:
            s.require(old["chat"] == MAIN and old["prompt"] == text, "id reused with a different payload")
            route = old["route"]
            work = old["status"] == "pending" and now - (old["updated"] or 0) > STALE
            if work and route == "model":
                c.execute("UPDATE turns SET answer=?,status='done',updated=? WHERE id=?",
                          ("This message was interrupted before a reply was recorded. It was not resent to "
                           "avoid duplicate actions. Send it again with a new message if needed.", now, rid))
                work = False
            elif work:
                c.execute("UPDATE turns SET updated=? WHERE id=?", (now, rid))
        else:
            route = _route(text, enabled)
            work = route != "note"
            c.execute("INSERT INTO turns(id,chat,topic,route,prompt,answer,model,status,created,updated,links) "
                      "VALUES(?,?,?,?,?,?,?,?,?,?,'[]')",
                      (rid, MAIN, "main", route, text, None if work else "Saved to your notebook. " + HELP,
                       "openclaw" if route == "model" else "", "pending" if work else "done", now, now))
            c.execute("UPDATE chats SET updated=? WHERE id=?", (now, MAIN))
    if work:
        answer = _model(text) if route == "model" else _local(route, text, rid)
        with s.db(True) as c:
            c.execute("UPDATE turns SET answer=?,status='done',updated=? WHERE id=? AND status='pending'",
                      (answer, s.now(), rid))
    return {**history(), "accepted": True, "runId": rid}
