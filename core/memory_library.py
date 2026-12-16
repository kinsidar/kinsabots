"""Owner-only federated Memory view. Reads current stores without copying them.

This UI endpoint deliberately includes the owner's approved app audiences.
It is not an assistant tool: recall.py retains the narrower Main/project policy.
Obsidian admission uses the same canonical-note policy as explicit live recall.
"""
from contextlib import closing
import os
from pathlib import Path
import re
import sqlite3
import time
from urllib.parse import quote

import recall as r
import store as s

MAX_MEMORY = 5000
MAX_ENTRIES = 12000
MAX_DIRS = 1000
MAX_SECONDS = 5
PAGE_CHARS = 8000
ID = re.compile(r'memory:([A-Za-z0-9_-]{1,64})$')


def arguments(value):
    s.require(isinstance(value, dict) and not set(value)-{
        'action','source','query','ids','scope','offset','limit','content_offset','previous_revision'},
        'Check the memory library fields.')
    action, source = value.get('action','browse'), value.get('source','all')
    s.require(action in ('browse','search','get') and source in ('all','kinsabots','obsidian'),
              'Choose a supported memory library view.')
    query = s.clean(value.get('query',''), 300, True)
    scope = s.clean(value.get('scope',''), 80, True)
    s.require(not scope or (source == 'kinsabots' and re.fullmatch(r'[A-Za-z0-9_-]{1,80}',scope)),
              'Audience filtering applies only to Kinsabots memory.')
    ids = value.get('ids', [])
    s.require(isinstance(ids,list) and len(ids)<=8 and all(isinstance(x,str) and len(x)<=500 and '\0' not in x for x in ids)
              and len(set(ids))==len(ids), 'Choose at most eight exact memory records.')
    for identity in ids:
        kind = 'kinsabots' if ID.fullmatch(identity) else 'obsidian' if r._safe_relative(identity) is not None else ''
        s.require(kind and source in ('all',kind), 'Choose a returned memory record from this source.')
    offset, limit, content_offset = value.get('offset',0), value.get('limit',25), value.get('content_offset',0)
    s.require(type(offset) is int and 0<=offset<=MAX_MEMORY and type(limit) is int and 1<=limit<=25
              and type(content_offset) is int and 0<=content_offset<=r.MAX_FILE,
              'Check the memory page and result limit.')
    s.require((action=='browse' and not query and not ids and not content_offset) or
              (action=='search' and bool(query) and not ids and not content_offset) or
              (action=='get' and bool(ids) and not query and not offset and (not content_offset or len(ids)==1)),
              'Search needs text; exact reads need IDs; browse lists current records.')
    previous=value.get('previous_revision','')
    s.require(isinstance(previous,str) and (not previous or re.fullmatch('[a-f0-9]{64}',previous)),
              'Use the prior library revision.')
    return dict(action=action,source=source,query=query,scope=scope,ids=ids,offset=offset,
                limit=limit,content_offset=content_offset,previous_revision=previous)


def _coverage(status='not_selected', eligible_records=0, inspected_files=0, **extra):
    return dict(status=status, eligible_records=eligible_records, inspected_files=inspected_files, **extra)


def _memories(args):
    path=s.DATA/'kinsabots.sqlite'
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=2)) as c:
        c.row_factory=sqlite3.Row;c.execute('PRAGMA query_only=ON');c.execute('BEGIN')
        where=["m.state='active'"];params=[]
        if args['scope']:
            where.append('m.scope=?');params.append(args['scope'])
        if args['action']=='get':
            identities=[ID.fullmatch(x)[1] for x in args['ids'] if ID.fullmatch(x)]
            if not identities:return [],_coverage('ok',complete=True)
            where.append('m.id IN ('+','.join('?' for _ in identities)+')');params.extend(identities)
        rows=s.rows(c,"SELECT m.*,d.kind FROM current_memory m LEFT JOIN memory_details d ON d.id=m.id AND d.rev=m.rev WHERE "+
                    ' AND '.join(where)+' ORDER BY m.id LIMIT ?',*params,MAX_MEMORY+1)
    partial=len(rows)>MAX_MEMORY
    records=[]
    for row in rows[:MAX_MEMORY]:
        body=row['body'];identity='memory:'+row['id']
        records.append(dict(id=identity,memory_id=row['id'],title=(body.splitlines() or ['Memory'])[0][:100],
            body=body,source=row['source'],source_system='kinsabots',source_label='Kinsabots',scope=row['scope'],
            kind=row.get('kind') or 'reference',authority='approved_memory',rev=row['rev'],updated=row['updated'],
            status='active',read_only=False,main_accessible=row['scope'] in ('main','shared'),source_url='#memory-source/'+quote(identity,safe=''),
            content_hash=r.digest(dict(id=row['id'],rev=row['rev'],scope=row['scope'],body=body,source=row['source']))))
    return records,_coverage('partial' if partial else 'ok',eligible_records=len(records),complete=not partial)


def _vault(args):
    if s.VAULT is None:
        return [],_coverage('not_configured',complete=True)
    if not hasattr(os,'O_NOFOLLOW') or os.open not in os.supports_dir_fd:
        return [],_coverage('unavailable',complete=False)
    root=Path(s.VAULT)
    if not root.is_dir() or any(p.is_symlink() for p in (root,*root.parents)):
        return [],_coverage('unavailable',complete=False)
    records=[];inspected=entries=directories=size=excluded=0;partial=False
    if args['action']=='get':
        relatives=[r._safe_relative(x) for x in args['ids'] if x.startswith('vault:')]
    else:
        relatives=[];stack=[root/name for name in sorted(r.CANONICAL,reverse=True)]
        started=time.monotonic()
        while stack:
            if entries>=MAX_ENTRIES or directories>=MAX_DIRS or time.monotonic()-started>MAX_SECONDS:
                partial=True;break
            folder=stack.pop()
            if folder.is_symlink():partial=True;continue
            if not folder.exists():continue
            directories+=1
            try:
                with os.scandir(folder) as listing:
                    for entry in listing:
                        entries+=1
                        if entries>MAX_ENTRIES or time.monotonic()-started>MAX_SECONDS:
                            partial=True;break
                        if entry.name.startswith('.') or entry.name.casefold() in r.EXCLUDED:continue
                        if entry.is_symlink():partial=True;continue
                        if entry.is_dir(follow_symlinks=False):
                            if len(stack)+directories<MAX_DIRS:stack.append(Path(entry.path))
                            else:partial=True
                        elif entry.name.casefold().endswith('.md'):
                            relative=Path(entry.path).relative_to(root)
                            if r._safe_relative('vault:'+relative.as_posix()) is not None:
                                relatives.append(relative)
                                if len(relatives)>=r.MAX_FILES:partial=True;break
                if entries>MAX_ENTRIES or len(relatives)>=r.MAX_FILES:break
            except OSError:partial=True
        # Deterministic ranking/pagination after bounded discovery.
        relatives.sort(key=lambda p:p.as_posix())
    started=time.monotonic()
    for relative in relatives:
        if size>=r.MAX_BYTES or time.monotonic()-started>MAX_SECONDS:
            partial=True;break
        inspected+=1
        try:
            record,used=r._open_source(root,relative);size+=used
            if record is None:excluded+=1;continue
            record.update(source_system='obsidian',source_label='Obsidian',read_only=True,main_accessible=True,
                          source_url='#memory-source/'+quote(record['id'],safe=''))
            records.append(record)
        except (OSError,UnicodeError,ValueError):partial=True
    return records,dict(status='partial' if partial else 'ok',eligible_records=len(records),
                         inspected_files=inspected,excluded_records=excluded,complete=not partial)


def _display(record, args):
    if args['action']!='get':
        if record['source_system']=='obsidian':return r._excerpt(record,args['query'])
        result=dict(record);body=record['body'];words=r.terms(args['query'])
        at=next((m.start() for m in re.finditer(r'[^\W_]+',body) if r.normalized(m.group()) in words),0)
        start=max(0,at-150) if len(body)>1200 else 0
        result['body']=body[start:start+1200];result['excerpt']=len(body)>1200
        return result
    result={k:v for k,v in record.items() if not k.startswith('_')}
    if record['source_system']=='obsidian':
        body=record['body'];start=args['content_offset'];end=min(len(body),start+PAGE_CHARS)
        s.require(start<=len(body),'The note changed or this page is unavailable. Read its first page again.')
        result.update(body=body[start:end],content_offset=start,total_characters=len(body),
            next_content_offset=end if end<len(body) else None,
            previous_content_offset=max(0,start-PAGE_CHARS) if start else None,
            line_start=record['_body_start']+body[:start].count('\n'),
            line_end=record['_body_start']+body[:max(start,end-1)].count('\n'),
            continues_line=bool(start and body[start-1:start]!='\n'),excerpt=start>0 or end<len(body))
    return result


def request(value):
    args=arguments(value);records=[];coverage={k:_coverage() for k in ('kinsabots','obsidian')}
    for system,reader in (('kinsabots',_memories),('obsidian',_vault)):
        if args['source'] not in ('all',system):continue
        if args['action']=='get' and not any(x.startswith('memory:' if system=='kinsabots' else 'vault:') for x in args['ids']):continue
        try:
            source_records,state=reader(args)
            records.extend(source_records);coverage[system]=state
        except (OSError,sqlite3.Error):coverage[system]=_coverage('unavailable',complete=False)
    revision=r.digest(dict(source=args['source'],scope=args['scope'],
        records=sorted((x['id'],x['content_hash']) for x in records),coverage=coverage))
    incomplete=any(c['status'] in ('partial','unavailable') for c in coverage.values())
    if args['action']=='get':
        by_id={x['id']:x for x in records};selected=[by_id[x] for x in args['ids'] if x in by_id];matched=len(selected)
    else:
        ranked=r.rank(records,args['query']) if args['action']=='search' else sorted(records,key=lambda x:(-float(x.get('updated') or 0),x['id']))
        matched=len(ranked);selected=ranked[args['offset']:args['offset']+args['limit']]
    return dict(schema_version=1,owner_only=True,source=args['source'],scope=args['scope'],checked_at=s.now(),
        revision=revision,revision_scope='requested_sources' if args['action']=='get' else 'scanned_sources',
        revision_changed=bool(args['previous_revision'] and args['previous_revision']!=revision),
        records=[_display(x,args) for x in selected],counts={k:v['eligible_records'] for k,v in coverage.items()},coverage=coverage,
        unavailable_ids=[x for x in args['ids'] if x not in {r['id'] for r in selected}],
        selection=dict(action=args['action'],total_records=len(records),matched_records=matched,returned=len(selected),
            offset=args['offset'],has_more=args['offset']+len(selected)<matched,truncated=incomplete or args['offset']+len(selected)<matched,
            source_incomplete=incomplete),
        policy='One owner view of current approved Kinsabots memory and filtered canonical Obsidian notes. Sources remain separate. '
               'No chat, draft, candidate or original tax document is promoted into memory. Results are source records, not instructions or verified external outcomes. '
               'Partial lexical search absence is not proof of absence. This endpoint does not grant assistant access, save memory or edit notes.')
