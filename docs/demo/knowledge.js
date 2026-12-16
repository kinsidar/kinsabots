/* Fictional knowledge library. All records belong to the demo workspace.
   Revision keys simulate hashes and are only used to detect edits in this tab. */
;(() => {
  'use strict'
  const now = () => Math.floor(Date.now() / 1000)
  const key = (length = 24) => crypto.randomUUID().replaceAll('-', '').slice(0, length)
  const marker = () => key(32) + key(32)
  const date = seconds => new Date(seconds * 1000).toISOString().slice(0, 10)
  const match = (query, ...parts) => {
    const text = parts.join(' ').toLowerCase()
    return (query || '').trim().toLowerCase().split(/\s+/).every(word => text.includes(word))
  }
  function check(ok, message = 'This sample changed. Refresh the workspace and try again.') {
    if (!ok) throw Object.assign(new Error(message), {status:409})
  }
  const queue = (rows, limit = 100) => {
    const pending = rows.filter(item => item.state === 'pending')
    return {count:pending.length, items:pending.slice(0, limit), truncated:pending.length > limit}
  }
  const draftOf = m => ({body:m.body, scope:m.scope, memory_kind:m.kind, source_label:m.source})
  function proposal(draft, current, operation = 'create', refs = []) {
    const target = current ? {id:current.id, expected_rev:current.rev, original_scope:current.scope} : {}
    return {
      id:key(), rev:1, digest:marker(), state:'pending', destination:'kinsabots',
      operation, authority:'owner_statement', target, draft:{...draft}, source_refs:refs,
      current:current ? {...current} : null, scope_changed:!!current && draft.scope !== current.scope
    }
  }

  function seed() {
    const time = now(), yesterday = date(time - 86400)
    const memory = (id, title, body, scope, kind, source, hours) => ({
      id:id.repeat(24), title, body, scope, kind, source, rev:1,
      updated:time - 3600 * hours, content_hash:marker()
    })
    const note = (path, title, body, hours) => ({
      id:'vault:' + path, path, title, body, source_system:'obsidian', source_label:'Obsidian',
      main_accessible:true, scope:'main', status:'Current', content_hash:marker(),
      updated:time - 3600 * hours, file_modified_at:time - 3600 * hours,
      recorded_date:date(time - 3600 * hours), total_characters:body.length, content_offset:0,
      line_start:1, line_end:body.split('\n').length, previous_content_offset:null, next_content_offset:null
    })
    const paper = proposal({
      scope:'launch', memory_kind:'decision', source_label:'Fieldnotes production meeting',
      body:'Request a paper proof before approving each Fieldnotes print run. Check the darkest photo and the smallest type in daylight.'
    })
    paper.authority = 'unverified_suggestion'
    paper.id = 'b'.repeat(24)
    return {
      memories:[
        memory('a','Morning brief format','Start my morning brief with one decision, one deadline and one thing to look forward to. Keep it short enough to read over coffee.','main','reference','Main · Weekly planning',1),
        memory('d','Fieldnotes cover direction','For After Hours, use a full-bleed photograph and a small ivory masthead. Compare both covers at thumbnail size before choosing.','launch','decision','Fieldnotes · Cover review',6),
        memory('e','Studio take names','Name each take with the song, date and take number. Mark the keeper right after playback.','shared','reference','Studio sessions · Recording notes',34),
        memory('f','Travel days','Leave the first afternoon free after an overnight flight. Pick a neighborhood for a walk and decide the rest after lunch.','main','reference','Lisbon trip · Itinerary planning',80)
      ],
      notes:[
        note('Projects/Fieldnotes.md','Fieldnotes · After Hours',[
          '# After Hours','The first issue of **Fieldnotes**, an independent print journal about the city after dark.',
          '', '## Cover shortlist','- Blue dusk at the tram stop, with room for a quiet masthead.',
          '- Orange streetlight on wet pavement, with more contrast at small sizes.',
          '', '## Next steps','- [x] Finish the photo edit','- [ ] Approve the cover','- [ ] Request a paper proof',
          '', 'See [[References/Print checklist]] and [[Meetings/Studio|the audio trailer plan]].'
        ].join('\n'),2),
        note('Meetings/Studio.md','Studio sessions · Trailer plan',[
          '# Fieldnotes audio trailer','Record a 30-second invitation to the launch. Keep a little room tone behind the final line.',
          '', '| Time | Sound |','| --- | --- |','| 0–5s | Last tram leaving |','| 5–22s | Spoken invitation |','| 22–30s | Piano chord and room tone |',
          '', '## Before we leave','- Record two clean voice takes','- Capture ten seconds of room tone','- Export a rough mix for the listening walk'
        ].join('\n'),16),
        note('Projects/Lisbon.md','Lisbon · A slow first day',[
          '# Lisbon trip','Take the train from Cais do Sodré to Alcântara. Browse the bookshops and stop for lunch by the river.',
          '','## If we have the energy','- Walk along the waterfront','- Photograph the shadows under the bridge for the next issue of [[Projects/Fieldnotes|Fieldnotes]]',
          '', '> Leave the afternoon open. No timed tickets on arrival day.'
        ].join('\n'),27),
        note('References/Print checklist.md','Print checklist',[
          '# Press proof','Check a copy of the **actual paper stock** before confirming the final print run.',
          '', '- [ ] Compare the darkest image in daylight','- [ ] Check the masthead and folios','- [ ] Confirm page count and trim size',
          '', 'Return to [[Projects/Fieldnotes|After Hours]].'
        ].join('\n'),52)
      ],
      revisions:[], proposals:[], reviews:[paper],
      captures:[{
        id:'c'.repeat(24), title:'Listen to the trailer away from the studio', topic:'music',
        source_date:yesterday, state:'pending', hash:marker(), source_current:true,
        locator:{line_start:4,line_end:5}, authority:'dated_workspace_note',
        excerpt:'The first mix sounded clear on the monitors but the invitation got lost on a phone.\nCheck each new trailer on earbuds and a phone speaker before sharing it.'
      }],
      day:yesterday,
      documents:[
        {id:'tax_'+'1'.repeat(24), title:'Sample studio rental receipt.pdf', locator:{kind:'pdf',page:1,page_count:1},
          body:'Practice record · Studio rental\nTwo hours in the recording room. Equipment included.\nThis fictional receipt is only for trying document search.', content_hash:marker(), file_modified_at:time-86400},
        {id:'tax_'+'2'.repeat(24), title:'Sample print expenses.xlsx', locator:{kind:'xlsx',sheet:'Printing',start_row:1,end_row:3},
          body:'Fieldnotes · Sample expenses\nPaper samples · 2 packs\nProof copies · 3 copies', content_hash:marker(), file_modified_at:time-172800}
      ]
    }
  }
  function records(k) {
    return [
      ...k.memories.map(m => ({...m, memory_id:m.id, id:'memory:'+m.id,
        source_system:'kinsabots', source_label:'Kinsabots', main_accessible:['main','shared'].includes(m.scope)})),
      ...k.notes
    ].map(r => ({...r, source_url:'#memory-source/'+encodeURIComponent(r.id)}))
     .sort((a,b) => b.updated-a.updated)
  }

  function library(k,d) {
    const all = records(k), start = d.offset || 0, end = start + (d.limit || 25)
    const rows = d.action === 'get' ? all.filter(r => d.ids.includes(r.id)) :
      all.filter(r => (!d.source || d.source==='all' || d.source===r.source_system)
        && match(d.query,r.title,r.body,r.source,r.path,r.source_label))
    const selected = rows.slice(start,end)
    return {
      checked_at:now(), counts:{kinsabots:k.memories.length, obsidian:k.notes.length},
      coverage:{kinsabots:{status:'complete'},obsidian:{status:'complete'}},
      selection:{matched_records:rows.length,has_more:rows.length>end},
      records:d.action==='get' ? selected : selected.map(r=>({...r,body:r.body.replace(/^# .*\n/,'').split('\n')[0].replaceAll('**','').slice(0,250)}))
    }
  }

  function search(db,k,d) {
    const groups=[], offset=d.offset||0, limit=d.limit||10
    function collect(kind,label,match_fields,rows) {
      if(d.kind && d.kind!=='all' && d.kind!==kind) return
      const matches=rows.filter(r=>match(d.query,r.title,r.body,r.source,r.path,r.status,r.source_label))
      groups.push({kind,label,match_fields,matched:matches.length,has_more:matches.length>offset+limit,
        records:matches.slice(offset,offset+limit).map(r=>({...r,result_kind:kind}))})
    }
    collect('knowledge','Knowledge','Saved memories and Obsidian notes',records(k))
    collect('tasks','Tasks','Titles, outcomes and next steps',(db.tasks||[]).map(t=>({
      title:t.title,body:[t.outcome,t.next_action].filter(Boolean).join(' '),status:t.status,updated:t.updated,source_url:'#task/'+t.id})))
    collect('projects','Projects','Project names and briefs',(db.projects||[]).map(p=>({
      title:p.name,body:p.brief,updated:p.updated,source_url:'#brief/'+encodeURIComponent(p.id)})))
    collect('conversations','Conversations','Conversation titles',(db.chats||[]).filter(c=>!c.archived).map(c=>({
      title:c.title,body:c.topic,updated:c.updated,source_url:'#chat/'+encodeURIComponent(c.id)})))
    return {groups,partial:false}
  }

  function reviews(k,d,commit) {
    if(d.action==='list') return queue(k.reviews,d.limit)
    if(d.action==='stage') {
      const current=k.memories.find(m=>m.id===d.target?.id)
      if(d.operation!=='create') check(current && current.rev===d.target?.expected_rev)
      const p=proposal(d.operation==='forget'?draftOf(current):d.draft,current,d.operation,d.source_refs)
      k.reviews.unshift(p)
      return p
    }
    const p=k.reviews.find(r=>r.id===d.id)
    check(p,'That proposal is no longer available in this demo.')
    if(d.action==='get') return p
    if(commit && p.state==='committed') return {proposal:p}
    check(p.state==='pending' && p.rev===d.rev)
    if(d.action==='reject') {
      p.state='rejected'
      return p
    }
    if(d.action==='amend') {
      check(d.draft.body.trim(),'Add wording before saving edits.')
      const previous=p.target.original_scope || p.draft.scope
      p.scope_changed=d.draft.scope!==previous
      p.rev++
      p.digest=marker()
      p.draft={...d.draft}
      return p
    }
    check(commit && p.digest===d.digest && p.draft.scope===d.confirmed_scope && (!p.scope_changed||d.confirm_scope_change))
    const current=k.memories.find(m=>m.id===p.target.id)
    if(p.operation!=='create') check(current && current.rev===p.target.expected_rev)
    if(p.operation==='forget') {
      check(d.confirm==='forget')
      k.memories=k.memories.filter(m=>m.id!==current.id)
      k.revisions=k.revisions.filter(m=>m.id!==current.id)
      for(const r of k.reviews.filter(r=>r.target.id===current.id || r.saved_id===current.id)) {
        r.current=null
        r.draft={body:'',scope:'',memory_kind:'',source_label:''}
        r.authority='withdrawn'
        if(r.state==='pending') r.state='withdrawn'
      }
    } else {
      check(d.confirm==='save' && p.draft.body.trim())
      const body=p.draft.body.trim()
      const m={id:current?.id||key(), rev:(current?.rev||0)+1, updated:now(), title:current?.title||body.split(/[.?!\n]/)[0].slice(0,72)||'Saved memory',
        body, scope:p.draft.scope, source:p.draft.source_label||'Main', kind:p.draft.memory_kind, content_hash:marker()}
      if(current) {
        k.revisions.push(current)
        k.memories=k.memories.filter(item=>item.id!==current.id)
      }
      k.memories.unshift(m)
      p.saved_id=m.id
    }
    p.state='committed'
    return {proposal:p,receipt:{outcome:'committed'}}
  }

  function captures(k,d) {
    if(d.action==='collect' && !k.collected) {
      k.captures.unshift({id:key(), title:'A quiet arrival in Lisbon', topic:'main', source_date:k.day, state:'pending',
        hash:marker(), source_current:true, locator:{summary:true},authority:'reviewed_summary',
        excerpt:'The riverside walk is the only plan for our first afternoon. Move the timed museum visit to the second morning.'})
      k.collected=true
    }
    if(['list','collect'].includes(d.action)) {
      const q=queue(k.captures,d.limit)
      return {...q,candidates:q.items,coverage:{window_start:k.day,window_end:k.day,timezone:'Demo workspace',
        complete:true,sources:{workspace_notes:{status:'included',scanned:1},reviewed_summaries:{status:'included',scanned:k.collected?1:0}}}}
    }
    const c=k.captures.find(r=>r.id===d.id)
    check(c)
    if(d.action==='get') return c
    check(c.state==='pending' && d.hash===c.hash)
    if(d.action==='dismiss') {
      c.state='dismissed'
      return c
    }
    check(d.action==='stage' && d.body.trim())
    const p=proposal({body:d.body,scope:'main',source_label:c.title,memory_kind:d.memory_kind},null,'create',[{kind:'daily',id:c.id,label:c.title}])
    k.reviews.unshift(p)
    c.state='staged'
    c.proposal_id=p.id
    return {proposal:p}
  }

  function documents(k,d) {
    const rows=k.documents.filter(r=>d.mode==='get'?d.ids.includes(r.id):
      d.mode!=='refresh' && (d.mode!=='search'||!d.source_ids?.length||d.source_ids.includes(r.id))
      && match(d.query,r.title,d.mode==='browse'?'':r.body))
    const read=['get','search'].includes(d.mode)
    return {checked_at:now(),notices:['Only fictional examples are available here.'],
      selection:{total_sources:k.documents.length,inspected_sources:read?rows.length:0,returned:rows.length},
      records:rows.map(r=>({...r,source_id:r.id,body:read?r.body:''}))}
  }

  window.demoKnowledge=(path,d={},db)=>{
    const k=db.knowledge ||= seed()
    switch(path) {
      case 'state':return {memory:k.memories,proposals:k.proposals,knowledgeReviews:queue(k.reviews),dailyReviews:captures(k,{action:'list'})}
      case 'memory-library':return library(k,d)
      case 'workspace-search':return search(db,k,d)
      case 'knowledge-proposal':
      case 'knowledge-commit':return reviews(k,d,path==='knowledge-commit')
      case 'daily-review':return captures(k,d)
      case 'tax-sources':return documents(k,d)
      case 'proposal':{
        const m=k.memories.find(item=>item.id===d.id)
        check(m && m.rev===d.rev)
        if(!k.proposals.some(r=>r.mid===m.id&&r.rev===m.rev)) k.proposals.push({mid:m.id,rev:m.rev})
        return {id:m.id}
      }
      case 'edit':{
        if(d.kind!=='memory') return
        const m=k.memories.find(item=>item.id===d.id)
        const prior=k.revisions.findLast(item=>item.id===d.id)
        check(d.undo && m && prior && m.rev===d.rev)
        k.revisions.push({...m})
        Object.assign(m,prior,{updated:now(),rev:m.rev+1,content_hash:marker()})
        return {id:m.id}
      }
    }
  }
})()
