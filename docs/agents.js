'use strict'

// The owner interface and MCP client have distinct APIs. No bearer tokens in view state.
const agentsUI = {
  data: null,
  busy: false,
  get demo(){ return document.documentElement.dataset.mode==='demo' },
  fetch(){ return api('agents',{action:'list'}) },
  scope(project){ return project ? (state.projects.find(p=>p.id===project)?.name || 'Unknown project') : 'Unfiled tasks' },
  who(id){ return this.data.agents.find(a=>a.id===id)?.name || (id?'Former agent':'You') },
  taskLink(t){
    return `<a class="agentLink" href="#task/${esc(t.task||t.id)}">${esc(t.title)}</a>`
  },
  taskControl(t){
    if(['done','cancelled'].includes(t.status))return ''
    const report=t.agent_report||t.note,progress=t.agent_progress??t.progress
    return `<section class="agentShare"><div class="agentOwner"><div>${icon('agents',20)} <span>${esc(t.agent_name||'Assigned to you')}</span></div>
      ${btn('agentAssign',t.agent_name?'Change assignment':'Assign to agent','','pill',t.id)}</div>
      ${t.agent_request?'<a href="#agents" class="agentLink">Review '+(t.agent_request==='handoff'?'handoff':'decision')+' in Agents →</a>':''}
      ${t.agent_name&&(report||Number.isInteger(progress))?`<div class="agentEvidence">
      <small>Agent report${Number.isInteger(progress)?' · '+esc(progress)+'%':''}</small>
      ${report?`<p class="agentNote">${esc(report)}</p>`:''}<a href="#agents" class="agentLink">Agent activity →</a>
      </div>`:''}</section>`
  },
  taskRow(t){
    const tracking=Number.isInteger(t.progress)
    return `<div class="agentJob">
      <div><small>${esc(t.agent?taskboardUI.labels[t.status]||t.status:this.scope(t.project))}</small>
      ${this.taskLink(t)}
      ${tracking?`<div class="agentProgress"><progress aria-label="Reported progress" max="100" value="${esc(t.progress)}"></progress>${esc(t.progress)}%</div>`:''}
      ${t.note?`<p class="agentNote">${esc(t.note)}</p>`:''}</div>
      ${btn('agentAssign',t.agent?'Reassign':'Assign','','pill',t.id)}
    </div>`
  },
  requestRow(r){
    const handoff=r.kind==='handoff'
    return `<article class="agentRequest">
      <small>${esc(this.who(r.agent))} ${handoff?'→ '+esc(this.who(r.target)):'· Decision needed'}</small>
      ${this.taskLink(r)}
      <p class="agentNote">${esc(r.note)}</p>
      <div class="agentActions">${btn('agentApprove',handoff?'Review handoff':'Approve','check','solid',r.id)}${btn('agentDecline','Decline','','pill',r.id)}</div>
    </article>`
  },
  card(a){
    const jobs=this.data.tasks.filter(t=>t.agent===a.id)
    const usage=[Number.isFinite(a.tokens)?a.tokens.toLocaleString()+' tokens':'',Number.isFinite(a.cost_usd)?a.cost_usd.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4}):''].filter(Boolean)
    const last=a.last_seen?'Last seen '+stamp(a.last_seen):'No check-in yet'
    const label=({ready:'Ready',working:'Working',waiting:'Waiting',offline:'Offline',unpaired:'Awaiting setup'})[a.status]||'Unknown'
    const initials=a.name.split(/\s+/).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase()
    return `<article class="agentCard" data-agent="${esc(a.id)}">
      <div class="agentFace"><span aria-hidden="true" class="agentMark">${esc(initials)}</span>
        <div><h3>${esc(a.name)}</h3><small>${esc(this.scope(a.project))}${a.memory?' · Memory enabled':''}</small></div>
        <span class="agentStatus" data-state="${esc(a.status)}">${esc(label)}</span>
      </div>
      ${jobs.map(t=>this.taskRow(t)).join('')}
      <div class="agentBottom"><div><small>${esc([a.model,last].filter(Boolean).join(' · '))}</small>
      ${usage.length?`<small>Reported · ${esc(usage.join(' · '))}</small>`:''}</div>
      ${btn('agentRevoke','Revoke','','text',a.id)}</div>
    </article>`
  },
  t3(){
    if(!this.data.t3?.length)return ''
    return `<section><h2>T3 Code</h2><p class="muted">Recent coding threads. Review permissions in T3.</p><div class="agentBox">
    ${this.data.t3.map(t=>`<div class="agentJob"><div><strong>${esc(t.title)}</strong><small>${esc([t.status,t.model].filter(Boolean).join(' · '))}</small></div>
    ${/^https:\/\/app\.t3\.codes\/threads\//.test(t.url)?`<a href="${esc(t.url)}" class="pill" target="_blank" rel="noopener noreferrer">Open ↗</a>`:''}</div>`).join('')}</div></section>`
  },
  timeline(){
    const events=this.data.activity
    return `<section class="agentHistory"><h2>Recent activity</h2>
      ${events.length?`<ol>${events.map(e=>`<li><small>${esc(stamp(e.created))}</small><b>${esc(e.agent_name||this.who(e.agent))}</b> · ${esc(e.kind.replaceAll('_',' '))}
      ${e.task&&e.title?this.taskLink(e):''}${e.note?`<p class="agentNote">${esc(e.note)}</p>`:''}</li>`).join('')}</ol>`:
      '<p class="muted">Assignments and progress reports will appear here.</p>'}</section>`
  },
  render(){
    const {coordinator,agents,tasks,requests}=this.data
    const mine=tasks.filter(t=>!t.agent)
    const working=agents.filter(a=>a.status==='working').length
    const lead=coordinator==='OpenClaw'?'Coordinated by OpenClaw':'Local notebook'
    return heading(lead,embeddedLibrary?'Overview':'Agents',btn('agentConnect','Connect agent','plus','solid'))+
      `<div class="agentSummary"><small role="status" id="agentSummary">${this.demo?'Demo · ':''}${agents.length} registered · ${working} working · ${requests.length} pending</small>
      ${btn('agentRefresh','Refresh','','text')}</div>
      ${requests.length?`<section class="agentRequests"><h2>Needs you</h2><div>${requests.map(r=>this.requestRow(r)).join('')}</div></section>`:''}
      <div class="agentColumns"><div><section>
        <h2>Your team</h2>
        ${agents.length?agents.map(a=>this.card(a)).join(''):`<div class="agentEmpty">${icon('agents',32)}<h3>Bring an agent into a project</h3>
          <p>Connect a client that supports MCP over stdio. Assign a task here, then ask the agent to check its queue.</p><small>Your Main conversation stays in place.</small></div>`}
      </section>
      <section><h2>Assigned to you · ${mine.length}</h2>
      ${mine.length?`<div class="agentBox">${mine.map(t=>this.taskRow(t)).join('')}</div>`:'<p class="muted">No unassigned tasks.</p>'}
      <a href="#tasks" class="agentLink">All tasks →</a></section></div>
      <div>${this.t3()}${this.timeline()}</div></div>`
  },
  async poll(version){
    if(this.busy)return
    try{
      const next=await this.fetch()
      if(version!==epoch||modal.open||!embeddedVisible||document.hidden||this.busy)return
      if(JSON.stringify(next)!==JSON.stringify(this.data)||$('#agentSummary')?.dataset.stale){
        const previous=document.activeElement?.dataset
        this.data=next
        main.innerHTML=this.render()
        if(previous?.act)main.querySelector(`[data-act="${CSS.escape(previous.act)}"][data-id="${CSS.escape(previous.id||'')}"]`)?.focus({preventScroll:true})
      }
    }catch{
      const summary=$('#agentSummary')
      if(summary&&version===epoch){
        summary.dataset.stale='true'
        summary.textContent='Showing earlier activity. Refresh to check for changes.'
      }
    }
  },
  dialog(title,body,action,label,id=''){
    showDialog(title,`<div class="agentDialog">${body}
      <div class="agentActions">${btn('close','Cancel','','pill')}${action?btn(action,label,'','solid',id):''}</div></div>`)
  },
  connect(project=''){
    this.dialog(this.demo?'Add a sample agent':'Connect an MCP agent',`
      <p>${this.demo?'Try assignments with a fictional teammate. No credentials or connections are created.':'Choose one trusted MCP client on the computer running Kinsabots. Give each agent its own connection.'}</p>
      <label class="field">Agent name<input id="agentName" autocomplete="off" maxlength="50" placeholder="Design reviewer"></label>
      <label class="field">Access<select id="agentProject"><option value="">Unfiled tasks only</option>
      ${state.projects.map(p=>`<option value="${esc(p.id)}"${p.id===project?' selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
      <small>Agents see assigned tasks, peer names and decisions within this scope. They can report progress and request a decision or handoff.</small>
      <label class="agentCheck"><input type="checkbox" id="agentMemory"><span>Read reviewed project memory<small>Optional for named projects. Includes approved notes even before you assign a task.</small></span></label>
      ${this.demo?'':'<p>Keep credentials in the client’s secret store. An agent’s existing access to files and tools still applies.</p>'}
      `,'agentCreate',this.demo?'Add sample agent':'Create connection')
    const selection=$('#agentProject'), memory=$('#agentMemory')
    selection.onchange=()=>{memory.checked=false;memory.disabled=!selection.value||selection.value==='shared'||Object.hasOwn(state.roles||{},selection.value)}
    selection.onchange()
    $('#agentName').focus()
  },
  setup(result,name){
    const title=this.demo?'Sample agent ready':'Finish connecting '+name
    const fields={command:'python3',args:['-I',result.command],env:{KINSABOTS_PORT:String(result.port)}}
    const content=this.demo?'<p>Open a task in this project and choose <b>Assign to agent</b>. This is a simulated connection.</p>':`
      <p>Add a local stdio server to your MCP client using the settings below. Save the token separately as a secret environment variable.</p>
      <pre id="agentConfig">${esc(JSON.stringify(fields,null,2))}</pre>
      ${btn('agentConfigCopy','Copy settings','','pill')}
      <label class="field">KINSABOTS_AGENT_TOKEN<input type="password" id="agentSecret" readonly autocomplete="off"></label>
      <div class="agentActions">${btn('agentTokenCopy','Copy token','','pill')}${btn('agentReveal','Show token','','text')}</div>
      <small>Shown once. Keep it out of chat, screenshots and source control. If lost, revoke this connection and create a new one.</small>
      <p>Restart the client session and ask the agent to call <code>kinsabots_list</code> to check in.</p>`
    showDialog(title,`<div class="agentDialog">${content}<div class="agentActions">${btn('agentDone','Done','check','solid')}</div></div>`)
    if(!this.demo)$('#agentSecret').value=result.token
  },
  assign(data,id){
    const t=data.tasks.find(t=>t.id===id)
    if(!t)throw Error('This task is no longer available for assignment.')
    const eligible=data.agents.filter(a=>a.project===t.project)
    this.dialog(t.agent?'Change assignment':'Assign a task',`
      <p><strong>${esc(t.title)}</strong><small>${esc(this.scope(t.project))}</small></p>
      ${eligible.length?`<label class="field">Assigned to<select id="agentChoice"><option value="">You</option>
        ${eligible.map(a=>`<option value="${esc(a.id)}"${a.id===t.agent?' selected':''}>${esc(a.name)} · ${esc(a.status)}</option>`).join('')}</select></label>
        <p>Changing the assignee resets progress to To do and clears pending requests. The agent sees the task title, outcome, next step, dates, priority, project and status. Linked emails and conversations stay private.</p>
        <small>Assignment adds work to the queue. Ask the agent to check in to begin.</small>`:'<p>No agents have access to this project yet.</p>'}
      ${btn('agentConnect','Connect another agent','plus','text',t.project)}`,eligible.length?'agentSave':'','Save assignment',id)
    if(eligible.length){
      const choice=$('#agentChoice'),save=modal.querySelector('[data-act=agentSave]')
      choice.dataset.rev=String(t.rev)
      choice.onchange=()=>{save.disabled=choice.value===t.agent}
      choice.onchange()
    }
  },
  decision(id,approve){
    const r=this.data.requests.find(r=>r.id===id)
    if(!r)throw Error('This decision is no longer pending.')
    const handoff=approve&&r.kind==='handoff'
    const label=handoff?'Confirm handoff':approve?'Approve':'Decline'
    this.dialog(label+'?',`<p><strong>${esc(r.title)}</strong></p><small>${esc(this.who(r.agent))} · ${esc(stamp(r.created))}</small>
      <p class="agentNote">${esc(r.note)}</p><p>${handoff?
        `This gives ${esc(this.who(r.target))} access to the task and removes it from the previous agent’s queue.`:
        'The agent can read your decision at its next check-in. This does not authorize commands or external actions.'}</p>`,'agentDecide',label,id)
    modal.querySelector('[data-act=agentDecide]').dataset.approve=String(approve)
  },
  async commit(body,message){
    const version=epoch,panel=modal.querySelector('.agentDialog')
    this.busy=true
    try{
      const result=await api('agents',body)
      if(version!==epoch||!modal.open||!panel?.isConnected){
        notify(body.action==='connect'?'Connection created. Revoke it in Agents if you missed setup.':message)
        return
      }
      if(body.action==='connect'){
        if(!this.demo&&!result.token)throw Error('No token received. Review your connections before retrying.')
        this.setup(result,body.name)
        modal.addEventListener('close',()=>{if(epoch===version&&view==='agents')load(false)},{once:true})
        return
      }
      close()
      notify(message)
      await load(false)
    }finally{this.busy=false}
  },
  async action(action,id){
    if(this.busy)return
    switch(action){
      case 'agentRefresh':return load(false)
      case 'agentConnect':return this.connect(id)
      case 'agentCreate':{
        const name=$('#agentName').value.trim(),project=$('#agentProject').value
        if(!name)throw Error('Enter a name for this agent.')
        return this.commit({action:'connect',name,project,memory:Boolean(project&&$('#agentMemory').checked)})
      }
      case 'agentDone':return close()
      case 'agentConfigCopy':return copy($('#agentConfig').textContent)
      case 'agentTokenCopy':
        try{
          await navigator.clipboard.writeText($('#agentSecret').value)
          const button=modal.querySelector('[data-act=agentTokenCopy]')
          if(button)button.textContent='Token copied'
        }catch{throw Error('Show the token and select it to copy manually.')}
        return
      case 'agentReveal':{
        const input=$('#agentSecret')
        input.type=input.type==='password'?'text':'password'
        modal.querySelector('[data-act=agentReveal]').textContent=input.type==='password'?'Show token':'Hide token'
        return
      }
      case 'agentAssign':{
        const version=epoch,data=await this.fetch()
        if(epoch===version&&!modal.open)this.assign(data,id)
        return
      }
      case 'agentSave':{
        const choice=$('#agentChoice')
        return this.commit({action:'assign',id,agent:choice.value,rev:Number(choice.dataset.rev)},'Assignment saved.')
      }
      case 'agentRevoke':
        return this.dialog('Revoke access?',`<p>${esc(this.who(id))} will lose MCP access. Its tasks will return to you. Earlier reports remain in activity.</p><p>This cannot recall information the agent has read or stop work already in progress.</p>`,'agentDisconnect','Revoke access',id)
      case 'agentDisconnect':return this.commit({action:'revoke',agent:id},'Agent access revoked.')
      case 'agentApprove':case 'agentDecline':return this.decision(id,action==='agentApprove')
      case 'agentDecide':return this.commit({action:'decide',id,approve:modal.querySelector('[data-act=agentDecide]').dataset.approve==='true'},'Decision recorded.')
    }
  }
}
