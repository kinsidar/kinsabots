// Offline sample task board. The caller owns tab-local persistence.
(() => {
  'use strict'

  const states = ['suggested', 'open', 'doing', 'waiting', 'review', 'done', 'cancelled']
  const account = {alias:'personal', address:'alex@example.com', state:'connected'}
  const messages = [
    ['Paper Mill', 'Choose a paper stock for the Fieldnotes proof', '12 minutes ago'],
    ['Lantern Studio', 'Send the trailer script before soundcheck', '1 hour ago'],
    ['Casa da Luz', 'Confirm your arrival time in Lisbon', 'Yesterday']
  ].map(([sender, subject, date], i) => ({
    id:(i+1).toString().padStart(16,'0'), sender, subject, date,
    account:'personal', selection:(i+1).toString().padStart(24,'0')
  }))

  function day(offset = 0) {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
  }

  function sampleTasks(now) {
    const seed = [
      ['Approve the Fieldnotes cover', 'launch', 'review', day(),
        'The printer has a final cover to proof.', 'Choose blue dusk or orange streetlight for After Hours.'],
      ['Confirm studio time', 'studio', 'open', day(1),
        'A recording slot is on the calendar for the 30-second trailer.', 'Check whether the 3 pm slot works for the voice session.'],
      ['Plan the bookshop walk in Lisbon', 'trip', 'doing', day(4),
        'A flexible route leaves time for lunch by the river.', 'Check trains from Cais do Sodré to Alcântara.'],
      ['Get the print quote', 'launch', 'waiting', '',
        'Compare prices for 100 and 250 copies.', 'Wait for the print shop to confirm shipping costs.'],
      ['Make a weekend listening list', '', 'suggested', '',
        'Five new records to try.', 'Pick one album from each friend’s recommendations.'],
      ['Export the first mix', 'studio', 'done', day(-1),
        'The team can listen to the first trailer mix.', 'Check the levels on headphones.'],
      ['Review the mobile preview', 'launch', 'waiting', '',
        'Readers can see the cover and sign up on a phone.', 'Decide where to place the sign-up form.']
    ]
    return seed.map(([title,project,status,due,outcome,next_action], i) => {
      const id = String(i+1).repeat(24)
      const created = now - (i+1)*3600
      const completed = status === 'done'
      return {
        id, title, project, status, due, outcome, next_action, rev:1, created, updated:created,
        priority:i===0||completed?'important':'normal', url:'#task/'+id,
        source:{kind:'manual', label:status==='suggested'?'Suggested by Jarvis':'Demo task'},
        events:[{actor:status==='suggested'?'assistant':'owner', created, rev:1, from_status:'', to_status:status}],
        completion_note:completed?'First mix exported for the listening walk.':'',
        completed:completed?created:null, completion_authority:completed?'owner_attestation':''
      }
    })
  }

  function withDeadline(task, today) {
    const active = task.due && !['done','cancelled','suggested'].includes(task.status)
    const due_state = !active?'none':task.due<today?'overdue':task.due===today?'today':'upcoming'
    const report = task.agent ? {agent_progress:task.progress,agent_report:task.note} : {}
    return {...task, ...report, due_state, overdue:due_state==='overdue', due_today:due_state==='today'}
  }

  function list(db, d, today) {
    const rows = db.tasks.filter(t => d.project===undefined || t.project===d.project)
      .map(t => withDeadline(t,today))
    const counts = Object.fromEntries(states.map(s => [s,0]))
    const date_counts = {today:0, overdue:0, upcoming:0}
    for (const t of rows) {
      counts[t.status]++
      if (t.due_state !== 'none') date_counts[t.due_state]++
      if (t.overdue) date_counts.today++
    }
    const query = String(d.query || '').trim().toLowerCase()
    const status = d.status || 'active'
    const selected = rows.filter(t => {
      if (query && ![t.title,t.outcome,t.next_action].join(' ').toLowerCase().includes(query)) return false
      if (status==='all') return true
      if (status==='active') return !['done','cancelled'].includes(t.status)
      if (status==='today') return t.overdue || t.due_today
      return t.status===status || t.due_state===status
    }).sort((a,b) => Number(b.priority==='important') - Number(a.priority==='important')
      || (a.due||'9999').localeCompare(b.due||'9999') || b.updated-a.updated)
    const limit = Math.min(100,Math.max(1,Number(d.limit)||50))
    return {
      tasks:selected.slice(0,limit), total:selected.length, truncated:selected.length>limit,
      planning_date:today, counts, date_counts, revision:rows.map(t=>t.id+'-'+t.rev).join('.'),
      inbox_config:{account, read_only:true, scheduled:false}
    }
  }

  function sourceFor(source) {
    if (!source || source.kind==='manual') return {kind:'manual', label:'Created in this demo'}
    const item = messages.find(m => m.id===source.id && m.selection===source.selection)
    if (source.kind!=='gmail' || source.account!=='personal' || !item) throw Error('Select a sample email from the inbox.')
    return {kind:'gmail', account:'personal', id:item.id, label:item.subject}
  }

  function save(db, d, now) {
    const previous = db.taskRequests?.find(r => r.request===d.request)
    if (previous) return db.tasks.find(t=>t.id===previous.id)
    const updating = d.action==='update'
    const index = updating ? db.tasks.findIndex(t=>t.id===d.id) : -1
    if (updating && index<0) throw Error('This demo task is unavailable.')
    const old = db.tasks[index]
    if (old && old.rev!==d.rev) throw Error('The task has changed. Reopen it to see the latest version.')
    const task = old ? {...old} : {
      id:crypto.randomUUID().replaceAll('-','').slice(0,24), rev:0, created:now, events:[],
      project:'', priority:'normal', status:'open', due:'', title:'', outcome:'', next_action:'',
      completion_note:'', source:sourceFor(d.source)
    }
    for (const [field,max] of Object.entries({title:160,outcome:1800,next_action:500,completion_note:800,
        status:16,priority:15,project:80,due:10})) {
      if (d[field]!==undefined) task[field]=String(d[field]).trim().slice(0,max)
    }
    if (!task.title) throw Error('Give this task a title.')
    if (!states.includes(task.status) || !['normal','important'].includes(task.priority)) throw Error('Choose a task status and priority.')
    if (task.project && !db.projects.some(p=>p.id===task.project)) throw Error('Choose an existing project.')
    if (task.due && !/^\d{4}-\d{2}-\d{2}$/.test(task.due)) throw Error('Choose a due date.')
    task.updated=now
    task.url='#task/'+task.id
    task.rev++
    task.events=[{actor:'owner',created:now,rev:task.rev,from_status:old?.status||'',to_status:task.status}, ...task.events].slice(0,25)
    task.events_truncated=task.rev>25
    task.completed=task.status==='done' ? old?.completed||now : null
    task.completion_authority=task.completed?'owner_attestation':''
    if (old?.status==='done' && !task.completed && d.completion_note===undefined) task.completion_note=''
    if(old&&old.project!==task.project){
      delete task.original
      for(const g of db.plans||[])if(g.kind==='goal')g.steps=g.steps.filter(id=>id!==task.id)
    }else if(old&&['title','outcome','next_action'].some(k=>old[k]!==task[k])){
      task.original??={title:old.title,outcome:old.outcome,next_action:old.next_action}
    }
    if (old) db.tasks[index]=task
    else db.tasks.push(task)
    if (d.request) db.taskRequests=[{request:d.request,id:task.id}, ...db.taskRequests||[]].slice(0,100)
    return task
  }

  window.demoTasks = function demoTasks(path, d, db) {
    const now=Math.floor(Date.now()/1000)
    if (path==='gmail-connection') {
      if (!['status','check'].includes(d.action)) throw Error('Google sign-in is disabled in the demo.')
      db.sampleMailVerified ??= now-3600
      return {state:'verified', read_only:true, verified_at:db.sampleMailVerified, account,
        message:d.action==='check'?'The sample inbox is available. No Google account is connected.':'This inbox uses fictional messages. No Google account is connected.'}
    }
    if (path!=='tasks') throw Error('Unknown task route.')
    db.tasks ??= sampleTasks(now)
    const today=day()
    switch (d.action) {
      case 'list': return list(db,d,today)
      case 'get': {
        const task=db.tasks.find(t=>t.id===d.id)
        if (!task) throw Error('This demo task is unavailable.')
        return {...withDeadline(task,today),agent_request:db.agentRequests?.find(r=>r.task===task.id)?.kind}
      }
      case 'create':
      case 'update': return withDeadline(save(db,d,now),today)
      case 'inbox':
        return {account, read_only:true, scheduled:false, connection:'connected', checked_at:now,
          message:'Three sample emails. Choose one to try making a task.', counts:{unread:messages.length,total:messages.length},
          messages, truncated:false, coverage:'bounded_unread_threads'}
      case 'routines':
        return {state:'ready',checked_at:now,detail:'Example routines only. Nothing runs in the background.',
          items:[
            {title:'Morning briefing',enabled:true,schedule:{at:'Every morning at 8 am'},last_run_at:(now-7200)*1000,last_run_status:'Completed'},
            {title:'Weekly project review',enabled:false,schedule:{at:'Friday at 4 pm'}}
          ]}
      default: throw Error('Unknown task action.')
    }
  }
})()
