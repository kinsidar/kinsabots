// Browser-only simulation. There are no real agent connections or credentials.
(() => {
  'use strict'

  const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 24)
  const active = task => !['done','cancelled'].includes(task.status)
  const clear = {agent:'', agent_name:'', progress:null, note:''}
  const agentFor = (db, id) => db.agents.find(a => a.id === id)
  function log(db, agent, task, kind, note, created) {
    const event = {id:uid(), agent, agent_name:agentFor(db, agent)?.name || '', task:task?.id || '', title:task?.title || '', kind, note, created}
    db.agentEvents.unshift(event)
    db.agentEvents.length = Math.min(db.agentEvents.length, 80)
    return event
  }

  function seed(db, now) {
    db.agents = [
      ['Claude', 'launch', true, 'Opus', 0.36, 18410, 45],
      ['Codex', 'launch', false, 'GPT', 0.18, 9700, 30],
      ['Gemini', 'trip', true, 'Pro', 0.04, 2870, 10],
      ['Hermes', 'launch', false, 'Qwen', null, 4120, 90],
      ['Studio assistant', 'studio', true, 'Local', null, null, 7200]
    ].map(([name, project, memory, model, cost_usd, tokens, age]) =>
      ({id:uid(), name, project, memory, model, cost_usd, tokens, last_seen:now-age}))
    db.agentEvents = []
    db.agentRequests = []
    const [claude, codex, gemini, hermes] = db.agents
    function example(key, agent, progress, note, age, kind='report', target='') {
      const task = db.tasks.find(t => t.id === key.repeat(24))
      // Never overwrite an edited task when upgrading an older demo tab.
      if (!task || task.rev !== 1 || task.project !== agent.project) return
      Object.assign(task, {agent:agent.id, agent_name:agent.name, progress, note, updated:now-age})
      const event = log(db, agent.id, task, kind, note, now-age)
      if (kind !== 'report') db.agentRequests.unshift({...event, target})
    }
    example('1', claude, 100, 'Compared both covers at thumbnail size. Blue dusk keeps the white title legible.', 1120)
    example('4', claude, 40, 'Can Hermes compare the two quotes once shipping comes in?', 640, 'handoff', hermes.id)
    example('7', codex, 75, 'Move the sign-up form below the cover on small screens? The full title would fit.', 290, 'approval')
    example('3', gemini, 60, 'Mapped two bookshops in Chiado. Checking the tram connection to the river.', 70)
  }

  // Assignments follow the task revision. Moving or closing a task ends its share.
  function taskChanged(db, task, old) {
    const assigned = agentFor(db, task.agent)
    if (!assigned || !old || task.rev === old.rev) return
    if (!active(task) || task.project !== assigned.project) {
      Object.assign(task, clear)
      log(db, assigned.id, task, 'released', 'This task left the agent’s queue.', task.updated)
    } else if (task.status === 'waiting' && ['title','outcome','next_action'].every(k => task[k] === old[k])) return
    db.agentRequests = db.agentRequests.filter(r => r.task !== task.id)
  }

  function assign(db, task, agent, now) {
    if (agent && agent.project !== task.project) throw Error('Pick an agent for this project.')
    if ((agent?.id || '') === (task.agent || '')) throw Error('Choose a different assignment.')
    const old = task.agent
    const updated = window.demoTasks('tasks', {action:'update', id:task.id, rev:task.rev, status:'open'}, db)
    const saved = db.tasks.find(t => t.id === updated.id)
    Object.assign(saved, clear, agent ? {agent:agent.id, agent_name:agent.name} : {})
    db.agentRequests = db.agentRequests.filter(r => r.task !== task.id)
    log(db, agent?.id || old, saved, agent ? 'assigned' : 'unassigned',
      agent ? 'Assigned to ' + agent.name + '.' : 'Returned to your task list.', now)
  }

  function snapshot(db, now) {
    const tasks = db.tasks.filter(active).map(({id, title, project, status, rev, outcome, next_action,
      agent='', progress=null, note=''}) => ({id, title, project, status, rev, outcome, next_action, agent, progress, note}))
    const agents = db.agents.map(a => {
      const states = tasks.filter(t => t.agent === a.id).map(t => t.status)
      const status = now-a.last_seen > 300 ? 'offline' :
        states.some(s => ['waiting','review'].includes(s)) ? 'waiting' :
        states.includes('doing') ? 'working' : 'ready'
      return {...a, status}
    })
    return {agents, tasks, requests:db.agentRequests, activity:db.agentEvents, coordinator:'OpenClaw',
      port:8610, command:'', t3:[{title:'Fieldnotes mobile preview', status:'Plan ready', model:'Codex', url:''}]}
  }

  function request(db, d, now) {
    const agent = agentFor(db, d.agent)
    switch (d.action) {
      case 'list': break
      case 'connect': {
        const name = String(d.name || '').trim()
        if (!name || name.length > 50 || /[\x00-\x1f\x7f]/.test(name)) throw Error('Choose a short agent name.')
        if (db.agents.length >= 100 || db.agents.some(a => a.name.toLowerCase() === name.toLowerCase())) throw Error('This name is already in use.')
        if (d.project && !db.projects.some(p => p.id === d.project)) throw Error('Choose an existing project.')
        if (d.memory && !d.project) throw Error('Choose a project to share reviewed memory.')
        const added = {id:uid(), name, project:d.project || '', memory:!!d.memory,
          model:'', cost_usd:null, tokens:null, last_seen:now}
        db.agents.unshift(added)
        log(db, added.id, null, 'created', name + ' joined this demo.', now)
        break
      }
      case 'assign': {
        const task = db.tasks.find(t => t.id === d.id && active(t))
        if (!task || task.rev !== d.rev) throw Error('This task has changed. Refresh and try again.')
        if (d.agent !== '' && !agent) throw Error('Choose an available agent.')
        assign(db, task, agent, now)
        break
      }
      case 'decide': {
        const pending = db.agentRequests.find(r => r.id === d.id)
        const task = pending && db.tasks.find(t => t.id === pending.task && t.agent === pending.agent && active(t))
        if (!task || typeof d.approve !== 'boolean') throw Error('That decision is no longer pending.')
        if (d.approve && pending.kind === 'handoff') {
          const target = agentFor(db, pending.target)
          if (!target) throw Error('The receiving agent is unavailable.')
          assign(db, task, target, now)
        } else {
          window.demoTasks('tasks', {action:'update', id:task.id, rev:task.rev, status:'doing'}, db)
          db.agentRequests = db.agentRequests.filter(r => r.id !== d.id)
        }
        log(db, pending.agent, task, d.approve ? 'approved' : 'declined', pending.note, now)
        break
      }
      case 'revoke': {
        if (!agent) throw Error('That agent is already disconnected.')
        for (const r of db.agentRequests.filter(r => r.target === agent.id)) {
          request(db, {action:'decide',id:r.id,approve:false}, now)
        }
        for (const task of db.tasks) if (task.agent === agent.id) assign(db, task, null, now)
        log(db, agent.id, null, 'revoked', agent.name + ' disconnected from the demo.', now)
        db.agents = db.agents.filter(a => a.id !== agent.id)
        break
      }
      default: throw Error('Unknown demo agent action.')
    }
    return snapshot(db, now)
  }

  window.demoAgents = {seed, request, taskChanged}
})()
