"""Scoped agent assignments in the task store. No command or model execution."""
import hashlib
import json
import re
import secrets

import store as s
import taskboard as board


def install(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS kb_agents(
        id TEXT PRIMARY KEY, name TEXT NOT NULL, project TEXT NOT NULL, memory INTEGER NOT NULL,
        digest TEXT UNIQUE, last_seen INTEGER DEFAULT 0, model TEXT DEFAULT '', tokens INTEGER,
        cost_usd REAL);
    CREATE TABLE IF NOT EXISTS kb_assignments(
        task TEXT PRIMARY KEY, agent TEXT NOT NULL, progress INTEGER, note TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS kb_decisions(
        id TEXT PRIMARY KEY, task TEXT NOT NULL, agent TEXT NOT NULL, kind TEXT NOT NULL,
        note TEXT NOT NULL, target TEXT NOT NULL, state TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS kb_pending ON kb_decisions(task) WHERE state='pending';
    CREATE TABLE IF NOT EXISTS kb_activity(
        id TEXT PRIMARY KEY, task TEXT NOT NULL, agent TEXT NOT NULL, kind TEXT NOT NULL,
        note TEXT NOT NULL, created INTEGER NOT NULL);
    """)


def _event(c, task, agent, kind, note):
    c.execute('INSERT INTO kb_activity VALUES(?,?,?,?,?,?)',
              (s.ident(), task, agent, kind, note, s.now()))


def _bump(c, task, status, actor):
    stamp = s.now()
    changed = c.execute('UPDATE owner_tasks SET status=?, rev=rev+1, updated=? WHERE id=? AND rev=?',
                        (status, stamp, task['id'], task['rev']))
    s.require(changed.rowcount == 1, 'Task changed. Refresh and try again.')
    c.execute('INSERT INTO owner_task_events VALUES(?,?,?,?,?,?)',
              (task['id'], task['rev'] + 1, actor, task['status'], status, stamp))


def _clear(c, uid):
    c.execute("UPDATE kb_decisions SET state='withdrawn' WHERE task=? AND state='pending'", (uid,))
    c.execute('DELETE FROM kb_assignments WHERE task=?', (uid,))


def task_edited(c, old, new):
    """Called inside normal owner/coordinator edits. Never carry a grant across projects."""
    if not old:
        return
    uid = old['id']
    link = s.first(c, 'SELECT agent FROM kb_assignments WHERE task=?', uid)
    if not link:
        return
    if old['project'] != new['project'] or new['status'] not in board.ACTIVE:
        _clear(c, uid)
        _event(c, uid, link['agent'], 'released', 'Assignment ended after a task change.')
    elif new['status'] != 'waiting' or any(old[k] != new[k] for k in ('title','next_action','outcome')):
        c.execute("UPDATE kb_decisions SET state='withdrawn' WHERE task=? AND state='pending'", (uid,))


def annotate(c, tasks):
    if tasks:
        links = {r['task']: r for r in s.rows(c, """
            SELECT x.task,a.name AS agent_name,x.progress AS agent_progress,x.note AS agent_report,
                   d.kind AS agent_request
            FROM kb_assignments x JOIN kb_agents a ON a.id=x.agent AND a.digest IS NOT NULL
            LEFT JOIN kb_decisions d ON d.task=x.task AND d.state='pending'
            WHERE x.task IN (""" + ','.join('?' for _ in tasks) + ')', *(t['id'] for t in tasks))}
        for task in tasks:
            if task['id'] in links:
                report = links[task['id']]
                task.update({k: report[k] for k in ('agent_name','agent_progress','agent_report','agent_request')})


def _agent(c, uid):
    s.require(isinstance(uid, str), 'Select an agent.')
    row = s.first(c, 'SELECT * FROM kb_agents WHERE id=? AND digest IS NOT NULL', uid)
    s.require(row, 'This connection is unavailable.')
    return row


def _assign(c, task, uid):
    if uid:
        agent = _agent(c, uid)
        s.require(agent['project'] == task['project'], 'Choose an agent for this project.')
    old = s.first(c, 'SELECT agent FROM kb_assignments WHERE task=?', task['id'])
    s.require(isinstance(uid, str) and uid != old.get('agent', ''), 'Choose a different assignment.')
    _clear(c, task['id'])
    if uid:
        c.execute('INSERT INTO kb_assignments(task,agent) VALUES(?,?)', (task['id'], uid))
    _bump(c, task, 'open', 'owner')
    _event(c, task['id'], uid or old['agent'], 'assigned' if uid else 'unassigned',
           'Assigned to ' + agent['name'] if uid else 'Returned to owner.')


def _decide(c, request, approve):
    s.require(type(approve) is bool and isinstance(request, str), 'Choose a decision.')
    item = s.first(c, "SELECT * FROM kb_decisions WHERE id=? AND state='pending'", request)
    s.require(item, 'Request no longer pending. Refresh the board.')
    task = s.first(c, """SELECT t.* FROM owner_tasks t JOIN kb_assignments x ON x.task=t.id
        WHERE t.id=? AND x.agent=? AND t.status='waiting'""", item['task'], item['agent'])
    s.require(task, 'Task changed. Refresh the board.')
    state = 'approved' if approve else 'declined'
    c.execute('UPDATE kb_decisions SET state=? WHERE id=?', (state, request))
    _event(c, task['id'], item['agent'], state, item['note'])
    if approve and item['kind'] == 'handoff':
        _assign(c, task, item['target'])
    else:
        _bump(c, task, 'doing', 'owner')


def _revoke(c, uid):
    _agent(c, uid)
    for row in s.rows(c, "SELECT id FROM kb_decisions WHERE state='pending' AND target=?", uid):
        _decide(c, row['id'], False)
    for task in s.rows(c, '''SELECT t.* FROM owner_tasks t JOIN kb_assignments x ON t.id=x.task
                            WHERE x.agent=?''', uid):
        _assign(c, task, '')
    c.execute('UPDATE kb_agents SET digest=NULL WHERE id=?', (uid,))
    _event(c, '', uid, 'revoked', 'Connection revoked.')


def _snapshot(c):
    tasks = s.rows(c, """SELECT t.id,t.title,t.outcome,t.next_action,t.status,t.rev,t.project,
        coalesce(x.agent,'') agent,x.progress,coalesce(x.note,'') note
        FROM owner_tasks t LEFT JOIN kb_assignments x ON t.id=x.task
        WHERE t.status NOT IN ('done','cancelled') ORDER BY t.updated DESC,t.id""")
    agents = s.rows(c, '''SELECT id,name,project,memory,last_seen,model,tokens,cost_usd
                          FROM kb_agents WHERE digest IS NOT NULL ORDER BY name COLLATE NOCASE''')
    for a in agents:
        a['memory'] = bool(a['memory'])
        states = {t['status'] for t in tasks if t['agent'] == a['id']}
        a['status'] = ('unpaired' if not a['last_seen'] else 'offline' if s.now()-a['last_seen'] > 300
                       else 'waiting' if 'waiting' in states or 'review' in states
                       else 'working' if 'doing' in states else 'ready')
    activity = s.rows(c, """SELECT e.*,coalesce(t.title,'') title,a.name agent_name FROM kb_activity e
        JOIN kb_agents a ON e.agent=a.id LEFT JOIN owner_tasks t ON t.id=e.task
        ORDER BY e.rowid DESC LIMIT 80""")
    pending = s.rows(c, """SELECT d.*,t.title FROM kb_decisions d JOIN owner_tasks t ON d.task=t.id
        WHERE d.state='pending' ORDER BY d.rowid DESC""")
    return dict(agents=agents, tasks=tasks, activity=activity, requests=pending)


def owner(d, *, command, port, coordinator):
    action = d.get('action')
    token = None
    with s.db(action != 'list') as c:
        if action == 'connect':
            name = s.clean(d.get('name'), 50)
            s.require(name.isprintable(), 'Use a printable name.')
            active = s.rows(c, 'SELECT name FROM kb_agents WHERE digest IS NOT NULL')
            s.require(len(active) < 100 and not any(name.casefold() == a['name'].casefold() for a in active),
                      'Choose a unique name or revoke an old connection.')
            project = board._project(c, d.get('project', ''))
            memory = d.get('memory', False)
            s.require(type(memory) is bool and (not memory or (project and project not in s.ROLES and project != 'shared')),
                      'Choose a project to share reviewed memory.')
            uid = s.ident()
            token = secrets.token_urlsafe(32)
            c.execute('INSERT INTO kb_agents(id,name,project,memory,digest) VALUES(?,?,?,?,?)',
                      (uid, name, project, memory, hashlib.sha256(token.encode()).hexdigest()))
            _event(c, '', uid, 'created', 'Connection created for ' + name)
        elif action == 'revoke':
            _revoke(c, d.get('agent'))
        elif action == 'assign':
            task = board._get(c, d.get('id'), False, '')
            s.require(type(d.get('rev')) is int and d['rev'] == task['rev'] and task['status'] in board.ACTIVE,
                      'Task changed. Refresh the board.')
            _assign(c, task, d.get('agent'))
        elif action == 'decide':
            _decide(c, d.get('id'), d.get('approve'))
        else:
            s.require(action == 'list', 'Unknown board action.')
        data = _snapshot(c)
        if token:
            data['token'] = token
        return dict(data, command=str(command), port=port, coordinator=coordinator)


def _list(c, agent):
    uid, project = agent['id'], agent['project']
    tasks = s.rows(c, """SELECT t.id,t.rev,t.title,t.outcome,t.next_action,t.due,t.priority,t.status,
        t.project,coalesce(p.name,'') project_name,x.progress,x.note FROM owner_tasks t
        JOIN kb_assignments x ON x.task=t.id LEFT JOIN projects p ON p.id=t.project
        WHERE x.agent=? AND t.project=? AND t.status NOT IN ('done','cancelled')
        ORDER BY t.updated DESC,t.id""", uid, project)
    peers = s.rows(c, """SELECT id,name FROM kb_agents WHERE project=? AND id!=?
        AND digest IS NOT NULL AND last_seen>0 ORDER BY name""", project, uid)
    decisions = s.rows(c, """SELECT id,task,kind,note,state,target FROM kb_decisions
        WHERE agent=? ORDER BY rowid DESC LIMIT 50""", uid)
    return dict(agent=dict(id=uid,name=agent['name'],project=project,memory=bool(agent['memory'])),
                tasks=tasks, peers=peers, decisions=decisions)


def _change(c, agent, d):
    uid, action = agent['id'], d['action']
    task = s.first(c, """SELECT t.* FROM owner_tasks t JOIN kb_assignments x ON x.task=t.id
        WHERE x.agent=? AND t.id=? AND t.project=? AND t.status IN ('open','doing','waiting')""",
        uid, s.clean(d.get('id'), 64), agent['project'])
    s.require(task, 'Task unavailable.')
    s.require(type(d.get('rev')) is int and d['rev'] == task['rev'], 'Task changed. List assignments again.')
    s.require(not s.first(c, "SELECT id FROM kb_decisions WHERE state='pending' AND task=?", task['id']),
              'Wait for the owner decision.')
    note = s.clean(d.get('note'), 800)
    status = d.get('status', 'waiting')
    if action == 'report':
        s.require(status in ('doing','waiting','review') and 'status' in d, 'Choose a report status.')
        progress = d.get('progress')
        if 'progress' in d:
            s.require(type(progress) is int and 0 <= progress <= 100, 'Check progress.')
        for key, limit in [('tokens', 10**9), ('cost_usd', 10000)]:
            if key in d:
                value = d[key]
                s.require((type(value) is int or (key == 'cost_usd' and type(value) is float))
                          and 0 <= value <= limit, 'Invalid usage.')
                c.execute(f'UPDATE kb_agents SET {key}=coalesce({key},0)+? WHERE id=?', (value, uid))
        c.execute('UPDATE kb_assignments SET progress=coalesce(?,progress),note=? WHERE task=?',
                  (progress, note, task['id']))
    else:
        target = d.get('target', '')
        if action == 'handoff':
            peer = _agent(c, target)
            s.require(peer['id'] != uid and peer['project'] == task['project'] and peer['last_seen'],
                      'Choose a paired peer in the same project.')
        c.execute("INSERT INTO kb_decisions VALUES(?,?,?,?,?,?,'pending',?)",
                  (s.ident(), task['id'], uid, action, note, target, s.now()))
    _bump(c, task, status, 'agent')
    _event(c, task['id'], uid, action, note)
    return dict(id=task['id'], rev=task['rev']+1, status=status)


FIELDS = {'list': {'model'}, 'report': {'id','rev','status','note','progress','model','tokens','cost_usd'},
          'approval': {'id','rev','note'}, 'handoff': {'id','rev','note','target'}, 'memory': {'query'}}


def dispatch(token, d):
    s.require(isinstance(token,str) and re.fullmatch(r'[A-Za-z0-9_-]{43}',token), 'Invalid agent credential.')
    s.require(isinstance(d,dict) and token not in json.dumps(d), 'Check the agent request.')
    digest = hashlib.sha256(token.encode()).hexdigest()
    with s.db(True) as c:
        agent = s.first(c, 'SELECT * FROM kb_agents WHERE digest=?', digest)
        s.require(agent and secrets.compare_digest(digest, agent['digest']), 'Invalid agent credential.')
        action = d.get('action')
        s.require(isinstance(action, str) and action in FIELDS and not set(d)-FIELDS[action]-{'action'},
                  'Unsupported agent action or fields.')
        model = s.clean(d['model'],100) if 'model' in d else agent['model']
        c.execute('UPDATE kb_agents SET last_seen=?,model=? WHERE id=?', (s.now(),model,agent['id']))
        if action == 'list':
            return _list(c, agent)
        if action == 'memory':
            s.require(agent['memory'] and agent['project'], 'Project memory is disabled.')
            query = s.clean(d.get('query'), 160)
            matches = s.rows(c, """SELECT id,body FROM current_memory WHERE state='active' AND scope=?
                AND instr(lower(body),lower(?))>0 ORDER BY updated DESC LIMIT 10""", agent['project'],query)
            return dict(matches=matches)
        return _change(c, agent, d)


def endpoint(handler, send):
    """Separate loopback transport. No browser, proxy, or owner authentication fallback."""
    h = handler.headers
    auth = h.get_all('Authorization', [])
    if (handler.client_address[0] != '127.0.0.1' or
            h.get_all('Host') != [f'127.0.0.1:{handler.server.server_port}'] or
            any(key in h for key in ('Origin','Transfer-Encoding','X-Kinsabots','Tailscale-User-Login','X-Forwarded-For')) or
            len(auth)!=1 or not re.fullmatch(r'Bearer [A-Za-z0-9_-]{43}', auth[0])):
        return send({'error':'Agent authentication required.'}, 403)
    try:
        s.require(len(h.get_all('Content-Type',[]))==1 and h.get_content_type()=='application/json' and
                  len(h.get_all('Content-Length',[]))==1, 'Expected JSON.')
        size = int(h['Content-Length'])
        s.require(0 < size <= 16384, 'Invalid request size.')
        body = json.loads(handler.rfile.read(size))
        s.require(isinstance(body,dict), 'Invalid request.')
        return send(dispatch(auth[0][7:],body), 200)
    except s.Invalid as error:
        return send({'error':str(error)}, 403 if str(error)=='Invalid agent credential.' else 409)
    except (TypeError,ValueError,OverflowError,RecursionError):
        return send({'error':'Invalid request.'}, 400)
    except Exception:
        return send({'error':'Agent service unavailable.'}, 503)
