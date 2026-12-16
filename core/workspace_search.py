"""Bounded owner workspace search. No transcript ingestion, model calls or writes.

Knowledge admission remains owned by memory_library. Other groups search only
current task fields, project briefs and conversation titles/metadata. This is
an authenticated owner UI endpoint, never an assistant retrieval tool.
"""
from contextlib import closing
import re
import sqlite3
from urllib.parse import quote

import memory_library as library
import recall
import store as s

KINDS = ('knowledge', 'tasks', 'projects', 'conversations')
MAX_RECORDS = 5000
LABELS = dict(knowledge='Knowledge', tasks='Tasks', projects='Projects', conversations='Conversation titles')
MATCH_FIELDS = dict(knowledge='Matches saved wording, note text or source metadata', tasks='Matches task title, outcome or next step',
                    projects='Matches project name or brief', conversations='Matches conversation title, topic or project')


def arguments(value):
    s.require(isinstance(value,dict) and not set(value)-{'query','kind','offset','limit'}, 'Check the workspace search fields.')
    query=s.clean(value.get('query',''),300)
    kind=value.get('kind','all');offset=value.get('offset',0);limit=value.get('limit',10)
    s.require(kind in ('all',*KINDS), 'Choose a supported result type.')
    s.require(type(offset) is int and 0<=offset<=MAX_RECORDS and type(limit) is int and 1<=limit<=25
              and (kind!='all' or offset==0), 'Check the result page.')
    return dict(query=query,kind=kind,offset=offset,limit=limit)


def metadata(kind):
    queries={
        'tasks': 'SELECT id,title,outcome,next_action,status,project,updated FROM owner_tasks ORDER BY updated DESC,id LIMIT ?',
        'projects': 'SELECT id,name,brief,rev,updated FROM projects ORDER BY updated DESC,id LIMIT ?',
        'conversations': 'SELECT id,title,topic,project,archived,updated FROM chats ORDER BY updated DESC,id LIMIT ?',
    }
    with closing(sqlite3.connect((s.DATA/'kinsabots.sqlite').as_uri()+'?mode=ro',uri=True,timeout=2)) as c:
        c.row_factory=sqlite3.Row;c.execute('PRAGMA query_only=ON');c.execute('BEGIN')
        rows=s.rows(c,queries[kind],MAX_RECORDS+1)
    partial=len(rows)>MAX_RECORDS;records=[]
    for row in rows[:MAX_RECORDS]:
        identity=row['id']
        if not isinstance(identity,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identity):
            partial=True;continue
        if kind=='tasks':
            title=row['title'];body='\n'.join(filter(None,[row['outcome'],row['next_action']]))
            url='#task/'+quote(identity,safe='');status=row['status']
        elif kind=='projects':
            title=row['name'];body=row['brief'];url='#brief/'+quote(identity,safe='');status='Project brief'
        else:
            title=row['title'];body=' · '.join(filter(None,[row['topic'],row['project']]))
            url='#chat/'+quote(identity,safe='');status='Archived' if row['archived'] else 'Conversation'
        records.append(dict(id=identity,title=title,body=body,source=body if kind=='conversations' else '',
            source_url=url,source_label=LABELS[kind],result_kind=kind,status=status,
            project=row.get('project',''),updated=row['updated']))
    return records,dict(status='partial' if partial else 'ok',complete=not partial,inspected_records=min(len(rows),MAX_RECORDS))


def request(value):
    args=arguments(value);groups=[]
    for kind in KINDS:
        if args['kind'] not in ('all',kind):continue
        group=dict(kind=kind,label=LABELS[kind],match_fields=MATCH_FIELDS[kind],records=[],matched=0,has_more=False)
        if kind=='knowledge':
            result=library.request(dict(action='search',query=args['query'],offset=args['offset'],limit=args['limit']))
            group.update(records=[dict(record,result_kind='knowledge') for record in result['records']],
                matched=result['selection']['matched_records'],has_more=result['selection']['has_more'],
                coverage=result['coverage'],partial=result['selection']['source_incomplete'])
        else:
            try:
                records,coverage=metadata(kind);ranked=recall.rank(records,args['query'])
                selected=ranked[args['offset']:args['offset']+args['limit']]
                group.update(records=[dict(record,body=record['body'][:500]) for record in selected],matched=len(ranked),
                    has_more=args['offset']+len(selected)<len(ranked),coverage=coverage,partial=not coverage['complete'])
            except (OSError,sqlite3.Error):
                group.update(coverage=dict(status='unavailable',complete=False),partial=True)
        groups.append(group)
    return dict(owner_only=True,query=args['query'],kind=args['kind'],offset=args['offset'],limit=args['limit'],
        groups=groups,checked_at=s.now(),partial=any(g['partial'] for g in groups),
        policy='Owner search only. Knowledge retains its source admission rules. Conversation titles and metadata are searched, '
               'not message bodies or native Main history. No source is copied into memory or sent to an assistant.')
