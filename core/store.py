"""Local SQLite workspace. The optional Markdown vault is read-only."""
import datetime as dt
import json, os, secrets, sqlite3, time
from zoneinfo import ZoneInfo
from pathlib import Path
from contextlib import contextmanager, closing

BASE=Path(__file__).resolve().parent
HOME=Path.home()
DATA = Path(os.getenv('KINSABOTS_HOME') or HOME / '.kinsabots-community').expanduser().absolute() / 'data'
VAULT = Path(os.environ['KINSABOTS_VAULT']).expanduser().absolute() if os.getenv('KINSABOTS_VAULT') else None
ZONE = ZoneInfo(os.environ['KINSABOTS_TZ']) if os.getenv('KINSABOTS_TZ') else dt.timezone.utc
ROLES = {
    'main': 'Plan next steps and keep track of decisions.',
    'music': 'Explore sound and creative projects.',
    'code': 'Plan and review software changes.',
    'work': 'Organize work and deadlines.',
    'health': 'Keep track of personal routines.',
    'culture': 'Collect books, films and events.',
    'finance': 'Organize personal records.',
}


class Invalid(Exception): pass
def require(ok,why='Please refresh and try again.'):
    if not ok: raise Invalid(why)
def clean(x,n=300,empty=False):
    require(isinstance(x,str) and (empty or x.strip()) and len(x)<=n and '\0' not in x,'Check the text and length, then try again.')
    return x.strip()
def ident():
    return secrets.token_hex(12)
def now():
    return int(time.time())
def today():
    return dt.datetime.fromtimestamp(now(), ZONE).date().isoformat()
@contextmanager
def db(write=False):
    with closing(sqlite3.connect(DATA/'kinsabots.sqlite',timeout=10)) as c:
        c.row_factory=sqlite3.Row
        c.execute('PRAGMA foreign_keys=ON')
        with c:
            c.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield c
def rows(c,s,*p): return [dict(i) for i in c.execute(s,p)]
def first(c,s,*p):
    r=c.execute(s,p).fetchone()
    return dict(r) if r else {}
def init():
    DATA.mkdir(mode=0o700,parents=True,exist_ok=True)
    with db() as c:
        c.commit(); c.execute('pragma journal_mode=WAL')
        c.executescript("""
        CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,name TEXT UNIQUE,brief TEXT,rev INTEGER DEFAULT 1,updated INTEGER);
        CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,title TEXT,project TEXT,topic TEXT,updated INTEGER,archived INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS turns(id TEXT PRIMARY KEY,chat TEXT REFERENCES chats(id),topic TEXT,route TEXT,prompt TEXT,answer TEXT,model TEXT,status TEXT,created INTEGER,updated INTEGER,links TEXT);
        CREATE INDEX IF NOT EXISTS by_chat ON turns(chat,created);
        CREATE TABLE IF NOT EXISTS memory(id TEXT,rev INTEGER,scope TEXT,body TEXT,source TEXT,state TEXT,updated INTEGER,PRIMARY KEY(id,rev));
        CREATE VIEW IF NOT EXISTS current_memory AS SELECT * FROM memory m WHERE rev=(SELECT max(x.rev) FROM memory x WHERE x.id=m.id);
        CREATE TABLE IF NOT EXISTS lists(id TEXT PRIMARY KEY,title TEXT,store TEXT,items TEXT,rev INTEGER,updated INTEGER,done INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS routines(day TEXT PRIMARY KEY,created INTEGER,summary TEXT);
        CREATE TABLE IF NOT EXISTS proposals(mid TEXT,rev INTEGER,filename TEXT UNIQUE,PRIMARY KEY(mid,rev));
        CREATE TABLE IF NOT EXISTS probes(key TEXT PRIMARY KEY,checked INTEGER,status TEXT,detail TEXT);
        CREATE TABLE IF NOT EXISTS origins(id TEXT PRIMARY KEY,chat TEXT,project TEXT,turn TEXT);
        CREATE TABLE IF NOT EXISTS launches(id TEXT PRIMARY KEY,created INTEGER,project TEXT,prompt TEXT,thread TEXT,url TEXT,status TEXT);
        """)
        import coordination, knowledge, daily_review, taskboard
        coordination.install(c)
        knowledge.install(c)
        daily_review.install(c)
        taskboard.install(c)
        import agent_board
        agent_board.install(c)
        import planning
        planning.install(c)


def record(k,status,detail):
    with db(True) as c:
        c.execute('INSERT OR REPLACE INTO probes VALUES(?,?,?,?)',(k,now(),status,str(detail)[:300]))
def bootstrap():
    import coordination, knowledge, daily_review, taskboard
    with db() as c:
        return dict(briefs=[],projects=rows(c,'SELECT * FROM projects ORDER BY updated DESC,rowid'),
            chats=rows(c,'SELECT * FROM chats ORDER BY updated DESC,rowid DESC LIMIT 300'),
            activity=rows(c,"SELECT id,chat,topic,route,status,updated FROM turns WHERE status IN ('pending','running','stopping') ORDER BY created DESC"),
            lists=[dict(x,items=json.loads(x['items'])) for x in rows(c,'SELECT * FROM lists ORDER BY updated DESC,rowid DESC LIMIT 60')],
            memory=coordination.memory_details(c,rows(c,"SELECT * FROM current_memory WHERE state='active' ORDER BY updated DESC")),
            knowledgeReviews=knowledge.queue(c),
            dailyReviews=daily_review.summary(c),
            tasks=taskboard.summary(c),
            proposals=rows(c,'SELECT * FROM proposals'),
            routines=rows(c,'SELECT * FROM routines ORDER BY day DESC LIMIT 7'),
            probes=rows(c,'SELECT * FROM probes'),launches=rows(c,'SELECT l.id,l.created,l.project,l.thread,l.url,l.status,o.chat,o.project AS brief,o.turn FROM launches l LEFT JOIN origins o ON o.id=l.id ORDER BY l.created DESC LIMIT 150'),
            roles=ROLES,clock=now())
def linked(cid='',pid=''):
    return []

def conversation(cid):
    import coordination
    with db() as c:
        chat=first(c,'SELECT * FROM chats WHERE id=?',cid)
        require(chat,'Conversation not found.')
        return dict(**chat,turns=coordination.enrich_turns(c,rows(c,'SELECT * FROM turns WHERE chat=? ORDER BY rowid',cid)))
def edit(kind,d):
    uid=clean(d.get('id',''),60,True) or ident()
    with db(True) as c:
        if kind=='chat':
            chat=first(c,'SELECT * FROM chats WHERE id=?',uid)
            require(chat)
            c.execute('UPDATE chats SET title=?,archived=? WHERE id=?',(clean(d.get('title',chat['title']),150),int(bool(d.get('archived',chat['archived']))),uid))
        elif kind=='project':
            name=clean(d.get('name'),80)
            brief=clean(d.get('brief',''),4000,True)
            z=first(c,'SELECT * FROM projects WHERE id=?',uid)
            require((not z and not d.get('id') and 'rev' not in d) or (bool(z) and type(d.get('rev')) is int and z['rev']==d['rev']),'This brief changed. Refresh before editing.')
            require(not first(c,'SELECT * FROM projects WHERE lower(name)=lower(?) AND id<>?',name,uid),'That project already exists.')
            c.execute('INSERT OR REPLACE INTO projects VALUES(?,?,?,?,?)',(uid,name,brief,z.get('rev',0)+1,now()))
        elif kind=='list':
            z=first(c,'SELECT * FROM lists WHERE id=?',uid)
            require((not z and not d.get('id') and 'rev' not in d) or (bool(z) and type(d.get('rev')) is int and z['rev']==d['rev']),'This list changed on another device. Reload it.')
            items=d.get('items')
            require(isinstance(items,list) and len(items)<=180 and all(isinstance(i,dict) for i in items),'Check the list contents.')
            items=[dict(text=clean(i.get('text'),350),checked=bool(i.get('checked'))) for i in items]
            c.execute('INSERT OR REPLACE INTO lists VALUES(?,?,?,?,?,?,?)',(uid,clean(d.get('title'),110),clean(d.get('store',''),100,True),json.dumps(items),z.get('rev',0)+1,now(),int(bool(d.get('done')))))
        elif kind=='memory':
            edit_memory(c,uid,d)
        else: raise Invalid('Unknown edit')
    return dict(id=uid)

def edit_memory(c,uid,d,*,evidence=None,exclude_proposal=''):
    """Transaction-level memory mutation shared by legacy and reviewed controls."""
    import coordination, knowledge
    z=first(c,'SELECT * FROM current_memory WHERE id=?',uid)
    require((not z and not d.get('id') and 'rev' not in d) or (bool(z) and type(d.get('rev')) is int and z['rev']==d['rev']),'This memory has changed. Review the current version.')
    if d.get('forget'):
        require(z)
        c.execute('DELETE FROM memory WHERE id=?',(uid,))
        c.execute('DELETE FROM memory_details WHERE id=?',(uid,))
        knowledge.memory_changed(c,uid,z['rev'],forget=True,exclude_proposal=exclude_proposal,old_scope=z['scope'])
        return dict(id=uid,rev=z['rev'])
    if d.get('undo'):
        prev=first(c,'SELECT * FROM memory WHERE id=? AND rev=?',uid,z.get('rev',0)-1)
        require(prev,'There is no earlier revision.')
        meta=first(c,'SELECT kind,source_turn FROM memory_details WHERE id=? AND rev=?',uid,prev['rev'])
        prior_source=first(c,'SELECT authority,source_refs FROM knowledge_memory_sources WHERE id=? AND rev=?',uid,prev['rev'])
        evidence=dict(authority=prior_source['authority'],source_refs=json.loads(prior_source['source_refs'])) if prior_source else evidence
        d=dict(prev,memory_kind=meta.get('kind','reference'),source_turn=meta.get('source_turn',''))
    scope=clean(d.get('scope'),80)
    require(scope in ROLES or scope=='shared' or first(c,'SELECT 1 FROM projects WHERE id=?',scope))
    body=clean(d.get('body'),2000)
    require(not first(c,'SELECT id FROM current_memory WHERE body=? AND scope=? AND id<>?',body,scope,uid),'Already saved here.')
    revision=z.get('rev',0)+1
    c.execute('INSERT INTO memory VALUES(?,?,?,?,?,?,?)',(uid,revision,scope,body,clean(d.get('source','Owner'),180),'active',now()))
    coordination.record_memory(c,uid,revision,d)
    knowledge.record_source(c,uid,revision,evidence)
    knowledge.memory_changed(c,uid,revision,exclude_proposal=exclude_proposal,old_scope=z.get('scope',''),new_scope=scope)
    return dict(id=uid,rev=revision)
