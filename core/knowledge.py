"""Reviewed Kinsabots knowledge proposals. No native, vault or filesystem writes.

The supported assistant surface can stage/read only. Owner review commits an
exact proposal and memory revision in the same transaction as its retry receipt.
This is an application boundary, not isolation from another owner OS process.
"""
import hashlib
import json
import re
from contextlib import nullcontext

import store as s

MAX_PENDING = 100
MAX_SOURCES = 8
KINDS = ('idea', 'decision', 'action', 'question', 'reference')


def install(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS knowledge_meta(id INTEGER PRIMARY KEY CHECK(id=1),sequence INTEGER NOT NULL);
    INSERT OR IGNORE INTO knowledge_meta VALUES(1,0);
    CREATE TABLE IF NOT EXISTS knowledge_scope_sequences(scope_hash TEXT PRIMARY KEY,sequence INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS knowledge_withdrawals(
      id TEXT PRIMARY KEY,last_rev INTEGER NOT NULL,sequence INTEGER NOT NULL,withdrawn_at INTEGER NOT NULL,scope_hash TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS knowledge_proposals(
      id TEXT PRIMARY KEY,rev INTEGER NOT NULL,state TEXT NOT NULL,operation TEXT NOT NULL,
      target_id TEXT NOT NULL,payload TEXT NOT NULL,digest TEXT NOT NULL,pending_key TEXT NOT NULL,
      created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS knowledge_pending ON knowledge_proposals(state,pending_key);
    CREATE TABLE IF NOT EXISTS knowledge_requests(
      request TEXT PRIMARY KEY,kind TEXT NOT NULL,payload_hash TEXT NOT NULL,
      proposal_id TEXT NOT NULL,receipt TEXT NOT NULL,created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS knowledge_memory_sources(
      id TEXT,rev INTEGER,authority TEXT NOT NULL,source_refs TEXT NOT NULL,PRIMARY KEY(id,rev));
    """)
    if 'scope_hash' not in {row[1] for row in c.execute('PRAGMA table_info(knowledge_withdrawals)')}:
        c.execute("ALTER TABLE knowledge_withdrawals ADD COLUMN scope_hash TEXT NOT NULL DEFAULT ''")


def sequence(c, scopes=None):
    if scopes is not None:
        keys = {_hash(scope) for scope in scopes}
        return sum((s.first(c, 'SELECT sequence FROM knowledge_scope_sequences WHERE scope_hash=?', key).get('sequence', 0)) for key in keys)
    return c.execute('SELECT sequence FROM knowledge_meta WHERE id=1').fetchone()[0]


def withdrawal(c, uid, scopes):
    """An exact known ID only; a private or unknown withdrawal stays unavailable."""
    row = s.first(c, 'SELECT * FROM knowledge_withdrawals WHERE id=?', uid)
    if not row or row['scope_hash'] not in {_hash(scope) for scope in scopes}:
        return None
    return {key: row[key] for key in ('id', 'last_rev', 'withdrawn_at')}


def _json(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False)


def _hash(value):
    return hashlib.sha256(_json(value).encode()).hexdigest()


def _object(value, allowed):
    s.require(isinstance(value, dict) and not (set(value) - set(allowed)), 'Check the knowledge request fields.')


def _id(value):
    s.require(isinstance(value, str) and re.fullmatch(r'[a-f0-9]{24}', value), 'Proposal unavailable.')
    return value


def _request(value):
    s.require(isinstance(value, str) and re.fullmatch(r'[A-Za-z0-9_-]{16,64}', value), 'Use a stable request identifier.')
    return value


def _revision(value):
    s.require(type(value) is int and value > 0, 'Review the current revision.')
    return value


def _scopes(c, project, assistant):
    project = s.clean(project, 60, True)
    if project:
        s.require(s.first(c, 'SELECT 1 FROM projects WHERE id=?', project), 'Choose an existing project.')
    return {'main', 'shared', *([project] if project else [])} if assistant else None


def _scope(c, value, allowed=None):
    value = s.clean(value, 80)
    s.require(value in s.ROLES or value == 'shared' or s.first(c, 'SELECT 1 FROM projects WHERE id=?', value), 'Choose an existing audience.')
    s.require(allowed is None or value in allowed, 'This record is unavailable to this conversation.')
    return value


def _memory(c, uid, allowed=None):
    uid = s.clean(uid, 60)
    row = s.first(c, "SELECT * FROM current_memory WHERE id=? AND state='active'", uid)
    s.require(row and (allowed is None or row['scope'] in allowed), 'This record is unavailable to this conversation.')
    detail = s.first(c, 'SELECT kind FROM memory_details WHERE id=? AND rev=?', uid, row['rev'])
    return dict(row, memory_kind=detail.get('kind', 'reference'))


def _draft(c, value, allowed=None):
    _object(value, ('body', 'scope', 'memory_kind', 'source_label'))
    kind = value.get('memory_kind', 'reference')
    s.require(kind in KINDS, 'Choose a supported record type.')
    return dict(body=s.clean(value.get('body'), 2000), scope=_scope(c, value.get('scope'), allowed),
                memory_kind=kind, source_label=s.clean(value.get('source_label', 'Owner'), 180))


def _sources(c, values, allowed):
    s.require(isinstance(values, list) and len(values) <= MAX_SOURCES, 'Choose at most eight sources.')
    refs, dependencies, access = [], [], set()
    import coordination
    for value in values:
        _object(value, ('kind', 'id', 'hash') if value.get('kind') == 'daily' else ('kind', 'id', 'rev'))
        if value.get('kind') == 'memory':
            row = _memory(c, value.get('id'), allowed)
            s.require(_revision(value.get('rev')) == row['rev'], 'A source changed. Review its current version.')
            refs.append(dict(kind='memory', id=row['id'], rev=row['rev'], scope=row['scope'],
                             authority='reviewed_memory', label=row['source'], observed_at=row['updated']))
            dependencies.append(dict(id=row['id'], rev=row['rev']))
            access.add(row['scope'])
        elif value.get('kind') == 'turn':
            s.require('rev' not in value, 'A reply source uses its stable turn ID.')
            uid = s.clean(value.get('id'), 64)
            row = s.first(c, """SELECT t.id,t.chat,t.topic,t.updated,t.links,t.prompt,t.answer,c.project,c.title
              FROM turns t JOIN chats c ON c.id=t.chat WHERE t.id=? AND t.status='done' AND c.archived=0""", uid)
            s.require(row, 'Source reply is unavailable.')
            scope = row['topic'] if allowed is None or row['topic'] in allowed else row['project']
            s.require(allowed is None or scope in allowed, 'This record is unavailable to this conversation.')
            dependencies.extend(coordination.memory_dependencies(c, json.loads(row['links'] or '[]')))
            s.require(coordination.current_dependencies(c, json.loads(row['links'] or '[]')), 'A source changed. Review its current version.')
            refs.append(dict(kind='turn', id=row['id'], chat=row['chat'], scope=scope,
                             authority='completed_assistant_reply', label=row['title'], observed_at=row['updated'],
                             content_digest=_hash(dict(prompt=row['prompt'],answer=row['answer'],links=row['links']))))
            access.add(scope)
        elif value.get('kind') == 'daily':
            import daily_review
            s.require(allowed is None or 'main' in allowed, 'This record is unavailable to this conversation.')
            ref, deps = daily_review.validate_source(c, value.get('id'), value.get('hash'))
            refs.append(ref)
            dependencies.extend(deps)
            access.add('main')
        else:
            raise s.Invalid('Only existing memory or completed Kinsabots replies can be verified here. Native or external claims remain unverified suggestions.')
    unique = {(_json(ref)): ref for ref in refs}
    deps = {(d['id'], d['rev']): d for d in dependencies}
    return [unique[k] for k in sorted(unique)], list(deps.values()), sorted(access)


def _digest(row, payload):
    return _hash(dict(id=row['id'], rev=row['rev'], state=row['state'], operation=row['operation'],
                      destination='kinsabots', payload=payload))


def _pending_key(operation, payload):
    draft = dict(payload['draft'])
    draft['body'] = ' '.join(draft['body'].split())
    draft['source_label'] = ' '.join(draft['source_label'].split())
    return _hash(dict(operation=operation, target=payload['target'], draft=draft,
                      source_refs=payload['source_refs'], authority=payload['authority']))


def _visible(payload, allowed):
    return allowed is None or payload.get('redacted') or all(scope in allowed for scope in payload['access_scopes'])


def _row(c, uid, allowed=None):
    row = s.first(c, 'SELECT * FROM knowledge_proposals WHERE id=?', _id(uid))
    s.require(row and _visible(json.loads(row['payload']), allowed), 'Proposal unavailable.')
    return row


def _public(c, row, assistant=False):
    payload = json.loads(row['payload'])
    hidden = payload.get('redacted') or (assistant and row['state'] == 'superseded')
    current = None
    if row['target_id'] and not hidden:
        now = s.first(c, "SELECT id,rev,scope,body,source,updated FROM current_memory WHERE id=? AND state='active'", row['target_id'])
        if now:
            detail = s.first(c, 'SELECT kind FROM memory_details WHERE id=? AND rev=?', now['id'], now['rev'])
            current = dict(now, memory_kind=detail.get('kind', 'reference'))
    result = {key: row[key] for key in ('id', 'rev', 'state', 'operation', 'digest', 'created_at', 'updated_at')}
    result.update(destination='kinsabots', target=payload.get('target'),
                  draft=None if hidden else payload['draft'], source_refs=[] if hidden else payload['source_refs'],
                  authority='withdrawn' if hidden else payload['authority'], current=current,
                  scope_changed=False if hidden else payload['draft']['scope'] != payload['initial_scope'],
                  review_url='#review/' + row['id'], redacted=bool(hidden))
    receipt = s.first(c, "SELECT receipt FROM knowledge_requests WHERE proposal_id=? AND kind='commit' ORDER BY created_at LIMIT 1", row['id'])
    if receipt:
        result['receipt'] = json.loads(receipt['receipt'])
        if assistant:
            result['receipt'].pop('sequence', None)  # owner-global activity is not a scoped fact
    if row['target_id'] and not assistant:
        result['vault_copies'] = s.rows(c, 'SELECT rev,filename FROM proposals WHERE mid=? ORDER BY rev', row['target_id'])
    return result


def queue(c, *, allowed=None, assistant=False, limit=100):
    s.require(type(limit) is int and 1 <= limit <= 100, 'Choose a review limit from one to 100.')
    rows = [row for row in s.rows(c, "SELECT * FROM knowledge_proposals WHERE state='pending' ORDER BY created_at,id")
            if _visible(json.loads(row['payload']), allowed)]
    return dict(items=[_public(c, row, assistant) for row in rows[:limit]], count=len(rows), truncated=len(rows) > limit)


def request(d, assistant=False, *, connection=None):
    _object(d, ('action', 'request', 'operation', 'project', 'target', 'draft', 'source_refs', 'id', 'rev', 'limit', 'confirm_scope_change'))
    action = d.get('action')
    s.require(action in (('stage', 'get', 'list') if assistant else ('stage', 'get', 'list', 'amend', 'reject')), 'This action is unavailable through this surface.')
    permitted = {'stage': {'action','request','operation','project','target','draft','source_refs'},
                 'get': {'action','id','project'}, 'list': {'action','project','limit'},
                 'amend': {'action','id','rev','draft','confirm_scope_change'}, 'reject': {'action','id','rev'}}
    s.require(not (set(d) - permitted[action]), 'Check the knowledge request fields.')
    with (nullcontext(connection) if connection is not None else s.db(action in ('stage', 'amend', 'reject'))) as c:
        if action in ('stage', 'amend', 'reject') and not c.in_transaction:
            c.execute('BEGIN IMMEDIATE')
        allowed = _scopes(c, d.get('project', ''), assistant)
        if action == 'list':
            return queue(c, allowed=allowed, assistant=assistant, limit=d.get('limit', 100))
        if action == 'get':
            return _public(c, _row(c, d.get('id'), allowed), assistant)
        if action == 'stage':
            req = _request(d.get('request'))
            fingerprint = _hash(dict(surface='assistant' if assistant else 'owner', request=d))
            old = s.first(c, 'SELECT * FROM knowledge_requests WHERE request=?', req)
            if old:
                s.require(old['kind'] == 'stage' and old['payload_hash'] == fingerprint, 'This request identifier was used for different content.')
                previous = _row(c, old['proposal_id'], allowed)
                if previous['state'] == 'pending':
                    for ref in json.loads(previous['payload'])['source_refs']:
                        if ref.get('kind') == 'daily':
                            import daily_review
                            daily_review.validate_source(c, ref['id'], ref['hash'])
                return _public(c, previous, assistant)
            operation = d.get('operation')
            s.require(operation in ('create','update','forget'), 'Choose remember, correct or forget.')
            target, current = None, None
            if operation != 'create':
                _object(d.get('target'), ('id', 'expected_rev'))
                current = _memory(c, d['target'].get('id'), allowed)
                s.require(_revision(d['target'].get('expected_rev')) == current['rev'], 'This memory changed. Review the current version.')
                target = dict(id=current['id'], expected_rev=current['rev'], original_scope=current['scope'])
            else:
                s.require(d.get('target') is None, 'A new memory cannot replace another record.')
            draft = d.get('draft')
            if operation == 'forget':
                s.require(draft is None, 'Forgetting uses the exact current record, not replacement wording.')
                draft = dict(body=current['body'], scope=current['scope'], memory_kind=current['memory_kind'], source_label=current['source'])
            draft = _draft(c, draft, allowed)
            refs, dependencies, access = _sources(c, d.get('source_refs', []), allowed)
            if any(ref['kind'] == 'daily' for ref in refs):
                s.require(draft['scope'] == 'main', 'Daily source proposals start in Main. Review an audience change explicitly afterward.')
            if target:
                dependencies.append(dict(id=target['id'], rev=target['expected_rev']))
                access.append(target['original_scope'])
            access.append(draft['scope'])
            payload = dict(target=target, draft=draft, source_refs=refs, dependencies=dependencies,
                           authority='unverified_suggestion' if assistant or any(ref['kind']=='daily' for ref in refs) else 'owner_statement',
                           initial_scope=target['original_scope'] if target else draft['scope'],
                           access_scopes=sorted(set(access)), redacted=False)
            pending_key = _pending_key(operation, payload)
            row = s.first(c, "SELECT * FROM knowledge_proposals WHERE state='pending' AND pending_key=?", pending_key)
            if row:
                s.require(_visible(json.loads(row['payload']), allowed), 'This proposal is unavailable to this conversation.')
            if not row:
                s.require(c.execute("SELECT count(*) FROM knowledge_proposals WHERE state='pending'").fetchone()[0] < MAX_PENDING, 'Review or cancel pending knowledge proposals before adding more.')
                row = dict(id=s.ident(), rev=1, state='pending', operation=operation, target_id=target['id'] if target else '',
                           payload=_json(payload), pending_key=pending_key, created_at=s.now(), updated_at=s.now())
                row['digest'] = _digest(row, payload)
                c.execute('INSERT INTO knowledge_proposals VALUES(:id,:rev,:state,:operation,:target_id,:payload,:digest,:pending_key,:created_at,:updated_at)', row)
            c.execute('INSERT INTO knowledge_requests VALUES(?,?,?,?,?,?)', (req, 'stage', fingerprint, row['id'], '', s.now()))
            if any(ref['kind']=='daily' for ref in refs):
                import daily_review
                daily_review.proposal_staged(c, refs, row['id'])
            return _public(c, row, assistant)
        row = _row(c, d.get('id'))
        s.require(row['state'] == 'pending' and row['rev'] == _revision(d.get('rev')), 'This proposal changed. Review its current version.')
        payload = json.loads(row['payload'])
        if action == 'amend':
            s.require(row['operation'] != 'forget', 'A forget proposal cannot change its target or wording.')
            draft = _draft(c, d.get('draft'))
            s.require(draft['scope'] == payload['draft']['scope'] or d.get('confirm_scope_change') is True, 'Confirm the audience change explicitly.')
            payload['draft'] = draft
            payload['access_scopes'] = sorted(set(payload['access_scopes']) | {draft['scope']})
            pending_key = _pending_key(row['operation'], payload)
            s.require(not s.first(c, "SELECT id FROM knowledge_proposals WHERE state='pending' AND pending_key=? AND id<>?", pending_key, row['id']), 'The same proposal is already waiting for review.')
            row['pending_key'] = pending_key
        else:
            row['state'] = 'rejected'
        row.update(rev=row['rev'] + 1, updated_at=s.now(), payload=_json(payload))
        row['digest'] = _digest(row, payload)
        _write(c, row)
        return _public(c, row)


def _write(c, row):
    c.execute('UPDATE knowledge_proposals SET rev=:rev,state=:state,payload=:payload,digest=:digest,pending_key=:pending_key,updated_at=:updated_at WHERE id=:id', row)


def commit(d):
    _object(d, ('id','rev','digest','request','confirm','confirmed_scope','confirm_scope_change'))
    req = _request(d.get('request'))
    fingerprint = _hash(d)
    with s.db(True) as c:
        if not c.in_transaction:
            c.execute('BEGIN IMMEDIATE')
        prior = s.first(c, 'SELECT * FROM knowledge_requests WHERE request=?', req)
        if prior:
            s.require(prior['kind'] == 'commit' and prior['payload_hash'] == fingerprint, 'This request identifier was used for different content.')
            return dict(proposal=_public(c, _row(c, prior['proposal_id'])), receipt=json.loads(prior['receipt']))
        row = _row(c, d.get('id'))
        s.require(row['state'] == 'pending' and row['rev'] == _revision(d.get('rev')) and d.get('digest') == row['digest'], 'This proposal changed. Review its current version.')
        payload = json.loads(row['payload'])
        draft, target = payload['draft'], payload['target']
        s.require(d.get('confirm') == ('forget' if row['operation'] == 'forget' else 'save'), 'Confirm this exact memory action.')
        s.require(d.get('confirmed_scope') == draft['scope'], 'Review the exact audience before saving.')
        s.require(draft['scope'] == payload['initial_scope'] or d.get('confirm_scope_change') is True, 'Confirm the audience change explicitly.')
        for dependency in payload['dependencies']:
            source = s.first(c, "SELECT rev FROM current_memory WHERE id=? AND state='active'", dependency['id'])
            s.require(source and source['rev'] == dependency['rev'], 'A source changed. Start a new review of the current record.')
        current_refs = []
        for ref in payload['source_refs']:
            if ref['kind'] == 'daily':
                import daily_review
                # The section hash binds reviewed text. A file append or section
                # move may change its locator without changing that evidence.
                ref, _ = daily_review.validate_source(c, ref['id'], ref['hash'])
            elif ref['kind'] == 'turn':
                import coordination
                source = s.first(c, """SELECT t.prompt,t.answer,t.links FROM turns t JOIN chats c ON c.id=t.chat
                  WHERE t.id=? AND t.status='done' AND c.archived=0""", ref['id'])
                s.require(source and _hash(source) == ref['content_digest'], 'A source reply changed or was archived. Start a new review.')
                s.require(coordination.current_dependencies(c, json.loads(source['links'] or '[]')),
                          'A source dependency changed or was archived. Start a new review.')
            current_refs.append(ref)
        uid = target['id'] if target else s.ident()
        data = dict(scope=draft['scope'], body=draft['body'], source=draft['source_label'], memory_kind=draft['memory_kind'])
        if target:
            data.update(id=uid, rev=target['expected_rev'])
            s.require(_memory(c, uid)['scope'] == target['original_scope'], 'The audience changed. Review the current record.')
        if row['operation'] == 'forget':
            data['forget'] = True
        evidence = dict(authority=payload['authority'], source_refs=current_refs)
        result = s.edit_memory(c, uid, data, evidence=evidence, exclude_proposal=row['id'])
        # Forget invalidates/redacts every tracked copy, including this review.
        row = _row(c, row['id'])
        payload = json.loads(row['payload'])
        row.update(state='committed', rev=row['rev'] + 1, updated_at=s.now())
        row['digest'] = _digest(row, payload)
        _write(c, row)
        receipt = dict(request=req, proposal_id=row['id'], memory_id=uid, memory_rev=result['rev'],
                       operation=row['operation'], sequence=sequence(c), committed_at=s.now(),
                       outcome='forgotten' if data.get('forget') else 'saved')
        c.execute('INSERT INTO knowledge_requests VALUES(?,?,?,?,?,?)', (req, 'commit', fingerprint, row['id'], _json(receipt), s.now()))
        return dict(proposal=_public(c, row), receipt=receipt)


def memory_changed(c, uid, rev, *, forget=False, exclude_proposal='', old_scope='', new_scope=''):
    """Called inside EVERY app memory transaction, including legacy edit/undo."""
    c.execute('UPDATE knowledge_meta SET sequence=sequence+1 WHERE id=1')
    seq = sequence(c)
    affected_scopes = {scope for scope in (old_scope, new_scope) if scope}
    if forget:
        import daily_review
        daily_review.memory_forgotten(c, uid)
        c.execute('INSERT OR REPLACE INTO knowledge_withdrawals(id,last_rev,sequence,withdrawn_at,scope_hash) VALUES(?,?,?,?,?)', (uid, rev, seq, s.now(), _hash(old_scope)))
        c.execute('DELETE FROM knowledge_memory_sources WHERE id=?', (uid,))
    for row in s.rows(c, 'SELECT * FROM knowledge_proposals'):
        payload = json.loads(row['payload'])
        receipt = s.first(c, "SELECT receipt FROM knowledge_requests WHERE proposal_id=? AND kind='commit'", row['id'])
        written = json.loads(receipt['receipt']).get('memory_id') if receipt else None
        depends = row['target_id'] == uid or written == uid or any(d['id'] == uid for d in payload['dependencies'])
        if not depends:
            continue
        if row['id'] == exclude_proposal and not forget:
            continue
        if forget:
            if written and written != uid:
                # Independently reviewed destination wording stays approved;
                # withdrawn evidence cannot retain labels or imply verification.
                evidence = [dict(kind='memory', id=uid, rev=rev, authority='withdrawn')]
                c.execute('UPDATE knowledge_memory_sources SET source_refs=? WHERE id=?', (_json(evidence), written))
                destination = s.first(c, 'SELECT scope FROM current_memory WHERE id=?', written)
                if destination:
                    affected_scopes.add(destination['scope'])
            payload = dict(target=dict(id=uid, expected_rev=rev, original_scope='') if row['target_id'] == uid else None,
                           draft=None, source_refs=[], dependencies=[], access_scopes=[], authority='withdrawn', initial_scope='', redacted=True)
            row['pending_key'] = ''
        if row['id'] != exclude_proposal:
            row['state'] = 'superseded'
        row.update(rev=row['rev'] + 1, payload=_json(payload), updated_at=s.now())
        row['digest'] = _digest(row, payload)
        _write(c, row)
    # Only reviewed derived summaries are removed. Historical conversations and
    # provider transcripts retain their independently documented retention.
    import coordination
    for summary in s.rows(c, 'SELECT id,dependencies FROM shared_summaries'):
        if not coordination.current_dependencies(c, json.loads(summary['dependencies'])):
            c.execute('DELETE FROM shared_summaries WHERE id=?', (summary['id'],))
    for scope in affected_scopes:
        c.execute('INSERT INTO knowledge_scope_sequences(scope_hash,sequence) VALUES(?,1) ON CONFLICT(scope_hash) DO UPDATE SET sequence=sequence+1', (_hash(scope),))


def record_source(c, uid, rev, evidence=None):
    value = evidence or dict(authority='owner_statement', source_refs=[])
    c.execute('INSERT INTO knowledge_memory_sources VALUES(?,?,?,?)',
              (uid, rev, value['authority'], _json(value['source_refs'])))
