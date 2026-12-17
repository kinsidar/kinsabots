"""Local tasks with revision checks, event history and retry receipts."""
import datetime as dt
from contextlib import closing,contextmanager
import hashlib
import json
import re
import sqlite3

import store as s

STATUSES = ('suggested','open','doing','waiting','review','done','cancelled')
ACTIVE = STATUSES[:5]
EDITABLE = {'title','outcome','next_action','status','priority','due','project','completion_note'}
MAX_TASKS = 2000
DATE_FILTERS = ('today','overdue','upcoming')
COMMITTED = ('open','doing','waiting','review')
ZONE = s.ZONE


def _json(value): return json.dumps(value,sort_keys=True,separators=(',',':'))
def _hash(value): return hashlib.sha256(_json(value).encode()).hexdigest()


@contextmanager
def _database(write=False):
    path=s.DATA/'kinsabots.sqlite'
    s.require(path.is_file(),'Task store unavailable.')
    if write:
        with s.db(True) as c: yield c
    else:
        with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=2)) as c:
            c.row_factory=sqlite3.Row;c.execute('PRAGMA query_only=ON');c.execute('BEGIN')
            yield c


def install(c):
    c.executescript('''CREATE TABLE IF NOT EXISTS owner_tasks(
      id TEXT PRIMARY KEY,rev INTEGER NOT NULL,title TEXT NOT NULL,outcome TEXT NOT NULL,
      next_action TEXT NOT NULL,status TEXT NOT NULL,priority TEXT NOT NULL,due TEXT NOT NULL,
      project TEXT NOT NULL,source TEXT NOT NULL,created INTEGER NOT NULL,updated INTEGER NOT NULL,
      completed INTEGER,completion_note TEXT NOT NULL,completion_authority TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS owner_tasks_status ON owner_tasks(status,updated);
    CREATE TABLE IF NOT EXISTS owner_task_requests(
      request TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,task_id TEXT NOT NULL,response TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS owner_task_events(
      task TEXT NOT NULL,rev INTEGER NOT NULL,actor TEXT NOT NULL,from_status TEXT NOT NULL,
      to_status TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(task,rev));
    ''')


def summary(c):
    counts={status:0 for status in STATUSES}
    for status,count in c.execute('SELECT status,count(*) FROM owner_tasks GROUP BY status'):
        if status in counts: counts[status]=count
    return dict(counts=counts,active=sum(counts[x] for x in ACTIVE),url='#tasks')


def inbox_config():
    return dict(account=dict(alias='personal', state='unavailable', address='No mailbox connected'),
                state='unavailable', scheduled=False, messages=[], coverage='unavailable',
                detail='Email integration is unavailable in this local edition.')


def _project(c,value):
    value=s.clean(value,60,True)
    s.require(not value or s.first(c,'SELECT id FROM projects WHERE id=?',value),'Choose an existing project.')
    return value


def _identity(value):
    s.require(isinstance(value,str) and re.fullmatch('[a-f0-9]{24}',value),'Choose an exact task.')
    return value


def planning_date():
    return dt.datetime.fromtimestamp(s.now(),ZONE).date().isoformat()


def _public(row):
    value=dict(row);value['source']=json.loads(value['source'])
    value['url']='#task/'+value['id']
    today=planning_date()
    value['due_state']=('overdue' if value['due']<today else 'today' if value['due']==today else 'upcoming') if value['due'] and value['status'] in COMMITTED else 'none'
    value['overdue']=value['due_state']=='overdue'
    value['due_today']=value['due_state']=='today'
    value['completion_is_external_verification']=False
    return value


def _detail(c,row):
    value=_public(row)
    import agent_board
    agent_board.annotate(c,[value])
    events=s.rows(c,'SELECT rev,actor,from_status,to_status,created FROM owner_task_events WHERE task=? ORDER BY rev DESC LIMIT 25',row['id'])
    value['events']=events
    value['events_truncated']=bool(events and events[-1]['rev']>1)
    return value


def _get(c,identity,assistant,project):
    row=s.first(c,'SELECT * FROM owner_tasks WHERE id=?',_identity(identity))
    s.require(row and (not assistant or row['project'] in ('',project)), 'Task unavailable in this conversation.')
    return row


def _draft(c,d,old=None):
    value={key:(old or {}).get(key,default) for key,default in dict(title='',outcome='',next_action='',status='open',priority='normal',due='',project='',completion_note='').items()}
    value.update({key:d[key] for key in EDITABLE if key in d})
    for key,limit in (('title',160),('outcome',1800),('next_action',500),('completion_note',800)):
        value[key]=s.clean(value[key],limit,key!='title')
    value['project']=_project(c,value['project'])
    s.require(value['status'] in STATUSES and value['priority'] in ('normal','important'),'Choose a supported task state and priority.')
    due=value['due'];s.require(isinstance(due,str) and (not due or re.fullmatch(r'\d{4}-\d{2}-\d{2}',due)),'Use a calendar due date.')
    if due:
        try: dt.date.fromisoformat(due)
        except ValueError: raise s.Invalid('Use a valid calendar due date.') from None
    return value


def _source(c,value):
    s.require(isinstance(value,dict) and not set(value)-{'kind','id'},'Choose a supported task source.')
    kind=value.get('kind','manual');identity=value.get('id','')
    if kind=='manual':
        s.require(not identity,'Manual tasks have no external source ID.')
        return dict(kind='manual',label='Created in Kinsabots')
    if kind=='chat':
        row=s.first(c,"SELECT id,title FROM chats WHERE id=? AND archived=0 AND topic IN ('main','shared') AND project=''",_identity(identity))
        s.require(row,'Choose a current Main conversation; private conversations are not imported.')
        return dict(kind=kind,id=identity,label=row['title'],url='#chat/'+identity)
    raise s.Invalid('Choose a supported task source.')


def request(d,assistant=False):
    s.require(isinstance(d,dict),'Check task request fields.')
    action=d.get('action')
    allowed={'list':{'action','project','status','query','limit'},'get':{'action','id','project'},
             'create':{'action','request','source'}|EDITABLE,
             'update':{'action','request','id','rev','context_project'}|EDITABLE,
             'inbox':{'action'},'routines':{'action'}}
    s.require(isinstance(action,str) and action in allowed and not set(d)-allowed[action],'Check task request fields.')
    if action=='inbox': return inbox_config()
    if action=='routines':
        return dict(state='unavailable', items=[], detail='Scheduled routines are unavailable in this local edition.')
    with _database(action in ('create','update')) as c:
        project=_project(c,d.get('context_project' if action=='update' else 'project',''))
        if action=='list':
            status=d.get('status','active');s.require(status in ('active','all',*DATE_FILTERS,*STATUSES),'Choose a task filter.')
            limit=d.get('limit',50);s.require(type(limit) is int and 1<=limit<=100,'Choose a bounded task list.')
            query=s.clean(d.get('query',''),300,True)
            where,params=('project IN (?,?)',['',project]) if assistant else ('project=?',[project]) if 'project' in d else ('1=1',[])
            counts={key:0 for key in STATUSES}
            for key,count in c.execute('SELECT status,count(*) FROM owner_tasks WHERE '+where+' GROUP BY status',params):counts[key]=count
            revision=_hash([(r[0],r[1]) for r in c.execute('SELECT id,rev FROM owner_tasks WHERE '+where+' ORDER BY id',params)])
            today=planning_date()
            date_counts={}
            for name,condition in [('today',"due<>'' AND due<=?"),('overdue',"due<>'' AND due<?"),('upcoming',"due>?")]:
                date_counts[name]=c.execute('SELECT count(*) FROM owner_tasks WHERE '+where+" AND status IN ('open','doing','waiting','review') AND "+condition,[*params,today]).fetchone()[0]
            if status in DATE_FILTERS:
                where+=" AND status IN ('open','doing','waiting','review') AND due<>'' AND due"+{'today':'<=','overdue':'<','upcoming':'>'}[status]+'?';params.append(today)
            elif status!='all':
                allowed_status=ACTIVE if status=='active' else (status,)
                where+=' AND status IN ('+','.join('?' for _ in allowed_status)+')';params+=list(allowed_status)
            if query:
                where+=' AND instr(lower(title||\' \'||outcome||\' \'||next_action),lower(?))>0';params.append(query)
            total=c.execute('SELECT count(*) FROM owner_tasks WHERE '+where,params).fetchone()[0]
            rows=s.rows(c,'SELECT * FROM owner_tasks WHERE '+where+" ORDER BY priority='important' DESC,due='' ASC,due,updated DESC,id LIMIT ?",*params,limit)
            rows.sort(key=lambda r:(r['priority']!='important',not bool(r['due']),r['due'] or '9999',-r['updated'],r['id']))
            import agent_board
            tasks=[_public(r) for r in rows]
            agent_board.annotate(c,tasks)
            if not assistant:
                import planning
                planning.annotate(c,tasks)
                revision=_hash([revision,[(t.get('group_id'),t.get('group_title')) for t in tasks]])
            return dict(tasks=tasks,counts=counts,date_counts=date_counts,planning_date=today,timezone=str(ZONE),revision=revision,total=total,truncated=total>limit,
                        routines=dict(state='unavailable',items=[]),inbox_config=inbox_config())
        if action=='get':
            value=_detail(c,_get(c,d.get('id'),assistant,project))
            if not assistant:
                import planning
                planning.annotate(c,[value])
                first=s.first(c,'SELECT response FROM owner_task_requests WHERE task_id=? ORDER BY rowid LIMIT 1',value['id'])
                initial=json.loads(first['response']) if first else {}
                keys=('title','outcome','next_action')
                if initial.get('rev')==1 and initial.get('project')==value['project'] and any(initial[k]!=value[k] for k in keys):
                    value['original']={k:initial[k] for k in keys}
            return value
        req=d.get('request');s.require(isinstance(req,str) and re.fullmatch('[A-Za-z0-9-]{16,64}',req),'Use a stable task request ID.')
        fingerprint=_hash(dict(request=d,assistant=assistant));prior=s.first(c,'SELECT * FROM owner_task_requests WHERE request=?',req)
        if prior:
            s.require(prior['fingerprint']==fingerprint,'This task request ID was used for different content.')
            _get(c,prior['task_id'],assistant,project)
            return json.loads(prior['response'])
        old=None
        if action=='update':
            old=_get(c,d.get('id'),assistant,project)
            s.require(type(d.get('rev')) is int and old['rev']==d['rev'],'This task changed. Refresh before editing.')
        else:
            s.require(c.execute("SELECT count(*) FROM owner_tasks WHERE status NOT IN ('done','cancelled')").fetchone()[0]<MAX_TASKS,'Active task capacity reached; finish or cancel older work before adding more.')
        value=_draft(c,dict(d,**({'status':'suggested'} if assistant and not old and 'status' not in d else {})),old)
        if assistant:
            s.require(value['project'] in ('',project),'Use the explicitly selected task project.')
            if value['status']=='done': s.require(value['completion_note'],'Record what was verified before reporting a task done.')
        source=json.loads(old['source']) if old else _source(c,d.get('source',{'kind':'manual'}))
        uid=old['id'] if old else s.ident();stamp=s.now();rev=old['rev']+1 if old else 1
        completion=('assistant_report' if assistant else 'owner_attestation') if value['status']=='done' else ''
        if old and old['status']==value['status']=='done' and 'status' not in d and 'completion_note' not in d:
            completion=old['completion_authority']
        if old and old['status']=='done' and value['status']!='done' and 'completion_note' not in d:
            value['completion_note']=''
        completed=(old.get('completed') if old and old['status']=='done' else stamp) if value['status']=='done' else None
        data=dict(id=uid,rev=rev,**value,source=_json(source),created=old['created'] if old else stamp,updated=stamp,
                  completed=completed,completion_authority=completion)
        if old and old['project']!=data['project']:
            c.execute('DELETE FROM plan_steps WHERE task=?',(uid,))
        fields=tuple(data)
        c.execute('INSERT OR REPLACE INTO owner_tasks('+','.join(fields)+') VALUES('+','.join('?' for _ in fields)+')',tuple(data[k] for k in fields))
        c.execute('INSERT INTO owner_task_events VALUES(?,?,?,?,?,?)',(uid,rev,'assistant' if assistant else 'owner',old['status'] if old else '',value['status'],stamp))
        import agent_board
        agent_board.task_edited(c,old,data)
        result=_detail(c,data)
        c.execute('INSERT INTO owner_task_requests VALUES(?,?,?,?)',(req,fingerprint,uid,_json(result)))
        return result
