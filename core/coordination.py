"""Reviewed summaries and dated evidence; never an implicit transcript grant."""
import json
import store as s

KINDS = ('idea', 'decision', 'action', 'question', 'reference')


def install(c):
    c.executescript("""
    CREATE TABLE IF NOT EXISTS memory_details(
      id TEXT, rev INTEGER, kind TEXT NOT NULL, source_turn TEXT NOT NULL DEFAULT '',
      PRIMARY KEY(id,rev));
    CREATE TABLE IF NOT EXISTS shared_summaries(
      id TEXT PRIMARY KEY, source_turn TEXT NOT NULL, source_chat TEXT NOT NULL,
      topic TEXT NOT NULL, destination TEXT NOT NULL, project TEXT NOT NULL,
      body TEXT NOT NULL, created INTEGER NOT NULL, dependencies TEXT NOT NULL,
      destination_topic TEXT NOT NULL DEFAULT 'main');
    CREATE TABLE IF NOT EXISTS device_requests(
      turn TEXT PRIMARY KEY, destination TEXT NOT NULL, resolution TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS turn_evidence(turn TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS turn_payload(turn TEXT PRIMARY KEY, digest TEXT NOT NULL);
    """)
    if 'destination_topic' not in {r[1] for r in c.execute('PRAGMA table_info(shared_summaries)')}:
        c.execute("ALTER TABLE shared_summaries ADD COLUMN destination_topic TEXT NOT NULL DEFAULT 'main'")


def memory_details(c, items):
    for m in items:
        extra = s.first(c, 'SELECT kind,source_turn FROM memory_details WHERE id=? AND rev=?', m['id'], m['rev'])
        m.update(extra or dict(kind='reference', source_turn=''))
    return items


def record_memory(c, uid, rev, d):
    kind = d.get('memory_kind', d.get('category', 'reference'))
    # HTTP edit uses `kind` for the record type, so memory_kind is unambiguous.
    s.require(kind in KINDS, 'Choose idea, decision, completed action, open question or reference.')
    source = s.clean(d.get('source_turn', ''), 64, True)
    if source:
        s.require(s.first(c, "SELECT id FROM turns WHERE id=? AND status='done'", source), 'Source reply is unavailable.')
    c.execute('INSERT INTO memory_details VALUES(?,?,?,?)', (uid, rev, kind, source))


def share(c, d, turn, chat, project):
    source = s.clean(d.get('source_turn', ''), 64, True)
    if not source:
        s.require(not d.get('handoff'), 'Choose the source reply for this handoff.')
        return
    destination_topic=d.get('topic','main')
    s.require(destination_topic in s.ROLES,'Choose the assistant receiving this summary.')
    text = s.clean(d.get('handoff'), 8000)
    original = s.first(c, "SELECT t.*,c.archived FROM turns t JOIN chats c ON c.id=t.chat WHERE t.id=? AND t.status='done'", source)
    s.require(original and not original['archived'], 'Reopen the source conversation before sharing it.')
    # Explicitly reviewed text is the entire grant, never the source transcript.
    c.execute('INSERT INTO shared_summaries VALUES(?,?,?,?,?,?,?,?,?,?)',
              (turn, source, original['chat'], original['topic'], chat, project,
               text, s.now(), original['links'],destination_topic))


def current_dependencies(c, refs, remaining=32):
    """Corrections and forgetting invalidate answers and handoffs derived from them."""
    if remaining<=0: return False
    for ref in refs:
        if ref.get('context_turn'):
            source=s.first(c,"SELECT t.links FROM turns t JOIN chats c ON c.id=t.chat WHERE t.id=? AND t.status='done' AND c.archived=0",ref['context_turn'])
            if not source or not current_dependencies(c,json.loads(source['links']),remaining-1):
                return False
        if 'mid' in ref:
            current = s.first(c, "SELECT rev,state FROM current_memory WHERE id=?", ref['mid'])
            if not current or current['state'] != 'active' or current['rev'] != ref.get('rev'):
                return False
        if ref.get('summary'):
            summary = s.first(c, 'SELECT dependencies FROM shared_summaries s JOIN chats c ON c.id=s.source_chat WHERE s.id=? AND c.archived=0', ref['summary'])
            if not summary or not current_dependencies(c, json.loads(summary['dependencies']),remaining-1):
                return False
    return True


def memory_dependencies(c, refs, remaining=32):
    """Resolve tracked source graphs to immutable memory IDs/revisions only."""
    s.require(remaining>0, 'The source chain is too deep to verify.')
    found={}
    for ref in refs:
        if 'mid' in ref:
            found[(ref['mid'],ref.get('rev'))]=dict(id=ref['mid'],rev=ref.get('rev'))
        if ref.get('context_turn'):
            source=s.first(c,'SELECT links FROM turns WHERE id=?',ref['context_turn'])
            if source:
                for item in memory_dependencies(c,json.loads(source['links'] or '[]'),remaining-1):
                    found[(item['id'],item['rev'])]=item
        if ref.get('summary'):
            source=s.first(c,'SELECT dependencies FROM shared_summaries WHERE id=?',ref['summary'])
            if source:
                for item in memory_dependencies(c,json.loads(source['dependencies']),remaining-1):
                    found[(item['id'],item['rev'])]=item
    return list(found.values())


def relevant_projects(c, text):
    """Only shared briefs explicitly named by the Main question; no transcripts."""
    import re
    terms=set(re.findall(r'\b[\w-]{4,}\b',text.casefold()))
    if not terms:return []
    candidates=[]
    for project in s.rows(c,'SELECT * FROM projects'):
        names=set(re.findall(r'\b[\w-]{4,}\b',project['name'].casefold()))
        overlap=terms & names
        if overlap:candidates.append((len(overlap),project))
    candidates.sort(key=lambda item:(-item[0],item[1]['name']))
    return [item[1] for item in candidates[:2]]


def summaries(c, t, project):
    items = s.rows(c, """SELECT s.* FROM shared_summaries s
      JOIN chats source ON source.id=s.source_chat
      WHERE source.archived=0 AND s.destination_topic=? AND
      (s.destination=? OR (s.destination_topic='main' AND s.project<>'' AND s.project=?))
      ORDER BY s.created DESC,s.rowid DESC LIMIT 6""", t['topic'], t['chat'], project)
    if t['topic']=='main' and not project:
        # Only excerpts already deliberately shared with Main are discoverable.
        # A named specialist/project supplies the scope; generic questions do not
        # pull in every room or any raw transcript.
        import re
        named_topics=[name for name in s.ROLES if name!='main' and re.search(r'\b'+name+r'\b',t['prompt'],re.I)]
        named_projects={p['id'] for p in relevant_projects(c,t['prompt'])}
        known={item['id'] for item in items}
        if named_topics or named_projects:
            candidates=s.rows(c,"""SELECT s.* FROM shared_summaries s JOIN chats source ON source.id=s.source_chat
              WHERE source.archived=0 AND s.destination_topic='main' ORDER BY s.created DESC,s.rowid DESC LIMIT 100""")
            for item in candidates:
                if item['id'] not in known and (item['topic'] in named_topics or item['project'] in named_projects):
                    items.append(item);known.add(item['id'])
                if len(items)>=6:break
    selected, refs = [], []
    for item in reversed(items):
        if not current_dependencies(c, json.loads(item['dependencies'])):
            continue
        selected.append(dict(text=item['body'], topic=item['topic'], date=item['created'],
                             source_chat=item['source_chat'], source_turn=item['source_turn'],
                             status='Reviewed summary; not automatically a decision or completed action'))
        refs.append(dict(kind='summary', summary=item['id'], label=item['topic'].title()+' · reviewed handoff',
                         chat=item['source_chat'], turn=item['source_turn'], updated=item['created'],
                         excerpt=item['body'], rev=1))
    return selected, refs


def enrich_turns(c, turns):
    for turn in turns:
        turn['attachments'] = []
        evidence = s.first(c, 'SELECT body FROM turn_evidence WHERE turn=?', turn['id'])
        if evidence:
            turn['evidence'] = json.loads(evidence['body'])
    return turns
