"""Owner-only plans. A routine is a recurring prompt, never permission to run a tool."""
import datetime as dt
import hashlib
import json
import re

import agent_board
import store as s
import taskboard


def install(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS plans(
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, project TEXT NOT NULL,
        title TEXT NOT NULL, detail TEXT NOT NULL, state TEXT NOT NULL,
        due TEXT NOT NULL, cadence TEXT NOT NULL, answer TEXT NOT NULL,
        rev INTEGER NOT NULL, updated INTEGER NOT NULL, checked INTEGER);
    CREATE INDEX IF NOT EXISTS plans_project ON plans(project, kind, state);
    CREATE TABLE IF NOT EXISTS plan_steps(
        task TEXT PRIMARY KEY REFERENCES owner_tasks(id),
        goal TEXT NOT NULL REFERENCES plans(id));
    CREATE INDEX IF NOT EXISTS plan_steps_goal ON plan_steps(goal);
    CREATE TABLE IF NOT EXISTS plan_receipts(
        request TEXT PRIMARY KEY, digest TEXT NOT NULL, response TEXT NOT NULL);
    """)


def annotate(c, tasks):
    """Only owner views display group names. Agents still see assigned tasks only."""
    if not tasks:
        return
    groups = {r['task']: r for r in s.rows(c, """
        SELECT x.task,p.id AS group_id,p.title AS group_title,p.project
        FROM plan_steps x JOIN plans p ON p.id=x.goal WHERE p.state='open'""")}
    for t in tasks:
        g = groups.get(t['id'])
        if g and t['project'] == g['project']:
            t.update(group_id=g['group_id'], group_title=g['group_title'])


def _all(c, project=None):
    entries = s.rows(c, """SELECT * FROM plans WHERE (? IS NULL OR project=?)
                           ORDER BY updated DESC,id""", project, project)
    links = {}
    for row in s.rows(c, """SELECT x.goal,x.task FROM plan_steps x
            JOIN owner_tasks t ON t.id=x.task JOIN plans p ON p.id=x.goal
            WHERE t.project=p.project AND (? IS NULL OR p.project=?)
            ORDER BY x.rowid""", project, project):
        links.setdefault(row['goal'], []).append(row['task'])
    for entry in entries:
        entry['steps'] = links.get(entry['id'], [])
    return entries


def today(d):
    s.require(d == {'action':'list'}, 'Choose the daily plan.')
    date = s.today()
    with s.db() as c:
        names = {p['id']: p['name'] for p in s.rows(c, 'SELECT id,name FROM projects')}
        def named(row):
            return dict(row, project_name=names.get(row['project'], ''))
        def summary(row):
            # Keep source, inbox and agent evidence in the respective detail views.
            out = taskboard._public(row)
            for k in ('source', 'completion_note', 'completion_authority'):
                out.pop(k, None)
            return named(out)
        tasks = [summary(row) for row in s.rows(c, """
            SELECT * FROM owner_tasks WHERE status IN ('open','doing','review','waiting')
            ORDER BY priority='important' DESC,due='',due,updated DESC,id""")]
        for i in range(0, len(tasks), 100):
            agent_board.annotate(c, tasks[i:i+100])
        annotate(c, tasks)
        completed = [summary(row) for row in s.rows(c, """
            SELECT * FROM owner_tasks WHERE status='done' AND priority='important' AND completed>=?
            ORDER BY completed DESC,id LIMIT 5""", s.now() - 7*86400)]
        active = s.rows(c, """SELECT id,title,project,kind,due,detail,state FROM plans
            WHERE state='open' AND (kind IN ('decision','goal') OR (kind='routine' AND due<=?))
            ORDER BY due='',due,updated DESC,id""", date)
        return dict(planning_date=date, timezone=str(s.ZONE), tasks=tasks, completed=completed,
                    questions=[dict(named(r),status='proposed') for r in active if r['kind']=='decision'],
                    goals=[named(r) for r in active if r['kind']!='decision'])


def _save(c, data, prior):
    kind = data.get('kind')
    s.require(kind in ('decision','goal','routine','skill'), 'Choose a plan type.')
    project = taskboard._project(c,data.get('project',''))
    s.require(kind!='decision' or project, 'Choose a project for this decision.')
    if prior:
        s.require(prior['kind']==kind and prior['project']==project and prior['state']=='open',
                  'Reload the current plan before editing.')
    else:
        s.require(c.execute('SELECT count(*) FROM plans').fetchone()[0]<2000, 'Workspace plan limit reached.')
    title = s.clean(data.get('title'),160)
    detail = s.clean(data.get('detail',''),1800,kind in ('goal','decision'))
    due = s.clean(data.get('due',''),10,True)
    cadence = data.get('cadence','')
    if due:
        s.require(kind in ('goal','routine') and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}',due),
                  'Choose a calendar date.')
        try:
            day = dt.date.fromisoformat(due)
        except ValueError:
            raise s.Invalid('Choose a valid calendar date.') from None
        s.require(day.year<9999, 'Choose an earlier date.')
    s.require((kind=='routine' and due and cadence in ('daily','weekly')) or
              (kind!='routine' and cadence==''), 'Set a first check-in date and cadence for a routine.')
    steps = data.get('steps',[])
    s.require(isinstance(steps,list) and len(steps)<=100 and
              (kind=='goal' or not steps) and all(isinstance(x,str) for x in steps) and
              len(steps)==len(set(steps)), 'Choose up to 100 distinct steps for one goal.')
    uid = prior.get('id') or s.ident()
    if prior:
        c.execute('UPDATE plans SET title=?,detail=?,cadence=?,due=?,updated=?,rev=rev+1 WHERE id=?',
                  (title,detail,cadence,due,s.now(),uid))
        c.execute('DELETE FROM plan_steps WHERE goal=?',(uid,))
    else:
        c.execute("INSERT INTO plans VALUES(?,?,?,?,?,'open',?,?,'',1,?,NULL)",
                  (uid,kind,project,title,detail,due,cadence,s.now()))
    for step in steps:
        task = s.first(c,'SELECT project,status FROM owner_tasks WHERE id=?',taskboard._identity(step))
        s.require(task and task['project']==project and task['status'] in taskboard.COMMITTED,
                  'Choose current tasks belonging to this project.')
        s.require(not s.first(c,'SELECT goal FROM plan_steps WHERE task=?',step),
                  'One of these tasks already belongs to another goal.')
        c.execute('INSERT INTO plan_steps VALUES(?,?)',(step,uid))
    return uid


def _advance(c, data, prior):
    action, kind = data['action'], prior['kind']
    uid, state = prior['id'], prior['state']
    checked, due, answer = prior['checked'], prior['due'], prior['answer']
    if action=='resume':
        s.require(state=='paused' and kind in ('routine','skill'))
        state='open'
    else:
        s.require(state=='open','This item is no longer open.')
        if action=='pause':
            s.require(kind in ('routine','skill'))
            state='paused'
        if action=='resolve':
            s.require(kind=='decision')
            state, answer = 'resolved', s.clean(data.get('answer'),1200)
        if action=='finish':
            s.require(kind=='goal')
            state='done'
            c.execute('DELETE FROM plan_steps WHERE goal=?',(uid,))
        if action=='check':
            s.require(kind=='routine' and due<=s.today(),'The next check-in is not due yet.')
            period = 7 if prior['cadence']=='weekly' else 1
            day = dt.date.fromisoformat(due)
            elapsed = (dt.date.fromisoformat(s.today()) - day).days
            due = (day + dt.timedelta(days=(elapsed//period+1)*period)).isoformat()
            checked=s.now()
    c.execute('UPDATE plans SET state=?,answer=?,due=?,checked=?,updated=?,rev=rev+1 WHERE id=?',
              (state,answer,due,checked,s.now(),uid))
    return uid


def request(d):
    s.require(isinstance(d,dict))
    action=d.get('action')
    if action=='list':
        s.require(not set(d)-{'action','project'})
        with s.db() as c:
            scope = taskboard._project(c,d['project']) if 'project' in d else None
            return dict(items=_all(c,scope),planning_date=s.today())
    fields={'action','id','rev','request'}
    if action in ('edit','create'):
        fields.update(('kind','project','title','detail','due','cadence','steps'))
    if action=='create':
        fields.difference_update(('id','rev'))
    if action=='resolve':
        fields.add('answer')
    s.require(action in ('create','edit','resume','pause','resolve','finish','check') and not set(d)-fields,
              'Check the plan fields.')
    token=d.get('request')
    s.require(isinstance(token,str) and re.fullmatch('[A-Za-z0-9-]{16,64}',token),'Use a stable request ID.')
    digest=hashlib.sha256(json.dumps(d,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    with s.db(True) as c:
        receipt=s.first(c,'SELECT * FROM plan_receipts WHERE request=?',token)
        if receipt:
            s.require(receipt['digest']==digest,'This request ID belongs to a different change.')
            return json.loads(receipt['response'])
        prior={}
        if action!='create':
            prior=s.first(c,'SELECT * FROM plans WHERE id=?',taskboard._identity(d.get('id')))
            s.require(prior and type(d.get('rev')) is int and d['rev']==prior['rev'],
                      'This plan changed. Reload it before continuing.')
        uid=_save(c,d,prior) if action in ('create','edit') else _advance(c,d,prior)
        result=s.first(c,'SELECT id,rev FROM plans WHERE id=?',uid)
        c.execute('INSERT INTO plan_receipts VALUES(?,?,?)',(token,digest,json.dumps(result)))
        return result
