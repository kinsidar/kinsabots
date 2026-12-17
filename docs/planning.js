'use strict'

// Skills produce drafts. Only an explicit send in Main can contact the configured assistant.
const planningUI={
 data:null,editor:null,busy:false,
 builtins:[
  {id:'review',title:'Project check-in',detail:'Help me review this project. What have we decided, what is blocked, and what should I do next? Ask for missing context before making assumptions.'},
  {id:'decision',title:'Compare two options',detail:'Compare my options using cost, reversibility and impact on the deadline. State your recommendation and the strongest objection. Wait for my decision.'},
  {id:'week',title:'Plan the week',detail:'Help me choose three priorities for this week. Use the deadlines and available time I share, flag conflicts and suggest a first step for each priority.'}
 ],
 tab(){
  const query=new URLSearchParams(location.hash.split('?')[1])
  const tab=query.get('tab')
  return ['goals','routines'].includes(tab)?tab:'skills'
 },
 fetch(view,id){
  return api('planning',{action:'list',...(view==='brief'?{project:id}:{})})
 },
 items(kind,state='open'){
  return (this.data?.items||[]).filter(r=>r.kind===kind&&r.state===state)
 },
 stats(id){
  const count=kind=>this.items(kind).filter(r=>r.project===id).length
  const goals=count('goal'),decisions=count('decision')
  return [goals?goals+(goals===1?' goal':' goals'):'',decisions?decisions+(decisions===1?' decision':' decisions'):''].filter(Boolean).join(' · ')
 },
 unavailable(){
  return '<p class="note">Couldn’t load this plan. '+btn('reload','Try again','','text')+'</p>'
 },
 day(date){
  const d=new Date(date+'T12:00:00')
  if(!Number.isFinite(d.getTime()))return date
  return d.toLocaleDateString(undefined,{month:'short',day:'numeric',...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})})
 },
 focus(){
  if(view!=='brief')return
  const params=new URLSearchParams(location.hash.split('?')[1])
  const kind=params.has('decision')?'decision':'goal', id=params.get(kind)
  if(!id)return
  const item=document.getElementById(kind+'-'+id)
  if(!item){notify('This '+kind+' is unavailable in this project.');return}
  if(item.closest('details'))item.closest('details').open=true
  if(kind==='goal')item.querySelectorAll('details').forEach(d=>{d.open=true})
  item.focus({preventScroll:true})
  item.scrollIntoView({block:item.offsetHeight>innerHeight*.8?'start':'center'})
 },
 board(tasks){
  const questions=this.items('decision'),answered=this.items('decision','resolved')
  const goals=this.items('goal'),finished=this.items('goal','done')
  const steps=tasks?.tasks||[]
  const loose=steps.filter(t=>!goals.some(g=>g.id===t.group_id))
  const decision=r=>`<article class="planRow" tabindex="-1" id="decision-${esc(r.id)}">
   <h3>${esc(r.title)}</h3>${r.detail?`<p>${esc(r.detail)}</p>`:''}
   ${r.state==='open'?`<div class="tools">${btn('planResolve','Record decision','check','solid',r.id)}${btn('planDraft','Discuss in Main','main','text',r.id)}${btn('planEdit','Edit','','text',r.id)}</div>`:
    `<p class="planAnswer"><strong>Decided</strong> ${esc(r.answer)}</p><small>${esc(stamp(r.updated))}</small>`}
   </article>`
  return `<section class="planPanel">
   <div class="sub"><h2>Decisions${questions.length?' · '+questions.length:''}</h2>${btn('planNew','Add decision','plus','text','decision')}</div>
   ${questions.map(decision).join('')||'<p class="muted">No open decisions.</p>'}
   ${answered.length?`<details class="planHistory"><summary>Decision history · ${answered.length}</summary>${answered.map(decision).join('')}</details>`:''}
   <section class="projectTasks">
    <div class="sub"><h2>Goals${goals.length?' · '+goals.length:''}</h2>${btn('planNew','New goal','plus','text','goal')}</div>
    ${goals.map(r=>this.entry(r,steps.filter(t=>t.group_id===r.id))).join('')||'<p class="muted">Group tasks under a shared goal to review them together.</p>'}
    ${finished.length?`<details class="planHistory"><summary>Finished goals · ${finished.length}</summary>${finished.map(r=>`<p>${esc(r.title)}</p>`).join('')}</details>`:''}
    <div class="sub"><h2>${goals.length?'Other tasks':'Tasks'}</h2>${btn('taskNewProject','New task','plus','text',key)}</div>
    ${!tasks?'<p class="note">Task details unavailable.</p>':taskboardUI.cards(loose)||'<p class="muted">No other active tasks.</p>'}
    ${tasks?.truncated?'<p class="note">Only the first 100 tasks are shown. Open the full list to search.</p>':''}
    ${btn('taskProject','All project tasks','next','text',key)}
   </section>
  </section>`
 },
 entry(r,steps){
  const goal=r.kind==='goal',routine=r.kind==='routine',open=r.state==='open'
  const meta=[view!=='brief'&&r.project&&nameFor(r.project),routine&&title(r.cadence),
   r.due&&(routine?(r.due<=this.data.planning_date?'Due now':'Next check-in '+this.day(r.due)):'Target '+this.day(r.due)),
   routine&&r.checked&&'Last checked '+stamp(r.checked),!open&&'Paused'].filter(Boolean)
  return `<article class="planRow" tabindex="-1" id="${esc(r.kind)}-${esc(r.id)}">
   <h3>${esc(r.title)}</h3>
   ${meta.length?`<small>${esc(meta.join(' · '))}</small>`:''}
   ${r.detail?`<p>${esc(r.detail)}</p>`:''}
   ${steps?.length?taskboardUI.group(steps,false):''}
   <div class="tools">
    ${routine&&open&&r.due<=this.data.planning_date?btn('planCheck','Check in','check','solid',r.id):''}
    ${open?btn('planDraft',goal?'Discuss in Main':'Draft in Main','main','pill',r.id)+btn('planEdit',goal?'Edit goal & steps':'Edit','','text',r.id):''}
    ${goal?btn('planFinish','Finish goal','check','text',r.id):btn(open?'planPause':'planResume',open?'Pause':'Resume','','text',r.id)}
   </div>
  </article>`
 },
 render(){
  const tab=this.tab(), kind=tab.slice(0,-1)
  const descriptions={
   skills:'Save instructions you use often. Preview a draft in Main and decide when to send it.',
   routines:'Due check-ins appear on Today. Checking in advances the date. Nothing is sent automatically.',
   goals:'Set a target and choose the tasks that belong together. Each project keeps its own goals.'
  }
  const entries=this.items(kind),paused=this.items(kind,'paused'),done=this.items(kind,'done')
  const samples=this.builtins.map(r=>`<article class="planRow"><h3>${esc(r.title)}</h3>
    <p>${esc(r.detail)}</p><div class="tools">${btn('planDraft','Draft in Main','main','pill',r.id)}
    ${btn('planCopy','Customize','edit','text',r.id)}</div></article>`).join('')
  return heading('Your workspace','Skills & routines',btn('planNew','New '+kind,'plus','solid',kind))+
   `<section class="planPanel"><nav class="planTabs" aria-label="Skills and routines">${['skills','routines','goals'].map(t=>`<a href="#skills?tab=${t}" ${t===tab?'aria-current="page"':''}>${title(t)}</a>`).join('')}</nav>
   <p class="planIntro">${esc(descriptions[tab])}</p>
   ${!this.data?this.unavailable():entries.map(r=>this.entry(r)).join('')||(!samples||tab!=='skills'?`<p class="muted">No active ${tab}.</p>`:'')}
   ${tab==='skills'?`<h2 class="planGroup">Starter skills</h2>${samples}`:''}
   ${paused.length?`<h2 class="planGroup">Paused</h2>${paused.map(r=>this.entry(r)).join('')}`:''}
   ${done.length?`<h2 class="planGroup">Finished</h2>${done.map(r=>`<p>${esc(r.title)}</p>`).join('')}`:''}
   </section>`
 },
 drawSteps(){
  const project=$('#planProject')?.value||''
  const host=$('#planSteps')
  if(!host)return
  const {tasks,row}=this.editor
  const choices=tasks.filter(t=>t.project===project&&(!t.group_id||t.group_id===row?.id))
  host.innerHTML=`<legend>Steps in this goal</legend>${choices.map(t=>`<label><input type="checkbox" value="${esc(t.id)}" ${row?.steps?.includes(t.id)?'checked':''}>${esc(t.title)}</label>`).join('')||'<p class="muted">No ungrouped tasks here. You can add steps later.</p>'}`
 },
 async edit(kind,row=null,copy=null){
  const version=epoch
  const tasks=kind==='goal'?(await api('today',{action:'list'})).tasks:[]
  if(version!==epoch||modal.open)return
  const project=row?.project??(view==='brief'?key:'')
  const projectOptions=opt('','Main',project)+state.projects.map(p=>opt(p.id,p.name,project)).join('')
  this.editor={row,kind,tasks,action:row?'edit':'create'}
  const prompt=kind==='decision'?'Question':kind==='goal'?'Goal':'Name'
  const description={decision:'Context (optional)',goal:'What does success look like? (optional)',skill:'Instructions',routine:'Check-in instructions'}[kind]
  showDialog((row?'Edit ':'New ')+kind,`${field(prompt,'planTitle',row?.title||copy?.title||'',false,160)}
    ${select('Project','planProject',projectOptions)}
    ${field(description,'planDetail',row?.detail||copy?.detail||'',true,1800)}
    ${kind==='routine'?select('Repeat','planCadence',opt('daily','Daily',row?.cadence)+opt('weekly','Weekly',row?.cadence)):''}
    ${['routine','goal'].includes(kind)?`<label class="field">${kind==='goal'?'Target date (optional)':'First check-in'}<input type="date" id="planDue" value="${esc(row?.due??(kind==='routine'?this.data.planning_date:''))}"></label>`:''}
    ${kind==='goal'?'<fieldset id="planSteps"></fieldset>':''}
    ${btn('planSave','Save '+kind,'check','solid')}${btn('close','Cancel','','text')}`)
  $('#planProject').disabled=!!row||view==='brief'
  $('#planProject').onchange=()=>this.drawSteps()
  this.drawSteps()
  $('#planTitle').focus()
 },
 async save(d){
  const version=epoch,dialog=modal.open?modal.firstElementChild:null
  const memo=JSON.stringify(d)
  if(memo!==this.memo){this.memo=memo;this.token=uid()}
  this.busy=true
  const controls=dialog?[...dialog.querySelectorAll('input:enabled,textarea:enabled,select:enabled')]:[]
  controls.forEach(b=>b.disabled=true)
  try{
   await api('planning',{...d,request:this.token})
   this.memo=this.token=null
   if(version!==epoch||(modal.firstElementChild!==dialog&&modal.open)){notify('Plan saved.');return}
   if(dialog&&modal.open)close()
   if(embeddedLibrary)libraryMessage('kinsabots:plan-changed')
   await load(false)
  }finally{this.busy=false;controls.forEach(b=>b.disabled=false)}
 },
 async action(a,id){
  if(this.busy)return
  const row=this.data?.items.find(r=>r.id===id)
  const ref=row?{id:row.id,rev:row.rev}:{}
  if(a==='planNew')return this.edit(id)
  if(a==='planCopy')return this.edit('skill',null,this.builtins.find(r=>r.id===id))
  if(a==='planEdit')return this.edit(row.kind,row)
  if(a==='planResolve'||a==='planFinish'){
   const decision=a==='planResolve'
   this.editor={row,action:decision?'resolve':'finish'}
   showDialog(decision?'Record decision':'Finish goal',`<p>${esc(row.title)}</p>
    ${decision?field('What did you decide?','planAnswer','',true,1200):'<p>Tasks return to your task list and keep their individual statuses.</p>'}
    ${btn('planSave',decision?'Save decision':'Finish goal','check','solid')}${btn('close','Cancel','','text')}`)
   $('#planAnswer')?.focus()
   return
  }
  if(a==='planSave'){
   const {action,row,kind}=this.editor
   const d={action,...(row?{id:row.id,rev:row.rev}:{})}
   if(action==='resolve')d.answer=$('#planAnswer').value
   if(['create','edit'].includes(action))Object.assign(d,{
    title:$('#planTitle').value,kind,project:$('#planProject').value,detail:$('#planDetail').value,
    due:$('#planDue')?.value||'',cadence:$('#planCadence')?.value||'',
    steps:[...modal.querySelectorAll('#planSteps input:checked')].map(t=>t.value)
   })
   return this.save(d)
  }
  if(a==='planDraft'){
   const r=row||this.builtins.find(r=>r.id===id)
   const p=r.project?projectBy(r.project):null
   if(r.project&&!p)throw Error('This project changed. Reload before drafting.')
   if(!embeddedLibrary)throw Error('Open Skills from your workspace to draft in Main.')
   const question=r.kind==='decision'?'Compare the options and wait for my decision.':r.kind==='goal'?'Suggest the next step and how to verify it.':''
   const text=[r.kind==='goal'||r.kind==='decision'?r.title:'',r.detail,question].filter(Boolean).join('\n\n')
   libraryMessage('kinsabots:skill-draft',{text,project:p?{id:p.id,name:p.name}:null})
   return
  }
  if(['planPause','planResume','planCheck'].includes(a))return this.save({action:a.slice(4).toLowerCase(),...ref})
 }
}
