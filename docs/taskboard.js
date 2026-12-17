'use strict'
const taskboardUI={
 data:null,detail:null,filter:'active',query:'',projectFilter:null,routines:null,inbox:null,busy:false,editor:null,refreshing:false,presentationActive:true,transitionRequests:new Map(),
 labels:{suggested:'Suggested',open:'To do',doing:'In progress',waiting:'Waiting',review:'Needs review',done:'Done',cancelled:'Cancelled'},
 async fetch(page,id){return api('tasks',page==='task'?{action:'get',id}:{action:'list',status:this.filter,query:this.query,limit:100,...(this.projectFilter===null?{}:{project:this.projectFilter})})},
 fetchProject(id){return api('tasks',{action:'list',project:id,status:'active',limit:100})},
 renderProject(result,id){return `<section class="projectTasks"><div class="sub"><h2>Active outcomes${result?' · '+result.total:''}</h2>${btn('taskNewProject','New task','plus','pill',id)}</div>${result?this.cards(result.tasks||[])||'<p class="muted">No active tasks in this project.</p>':'<p class="note">Project tasks could not be checked.</p>'}${btn('taskProject','Open project tasks','next','text',id)}</section>`},
 openProject(id){this.projectFilter=id;this.filter='active';this.query='';return go('tasks')},
 reference(t){return {kind:'task',id:t.id,rev:t.rev,title:t.title,project:t.project?{id:t.project,name:nameFor(t.project)}:null,url:'#task/'+t.id}},
 dueLabel(t){const when=planningUI.day(t.due);return t.overdue?'Overdue · '+when:t.due_today?'Due today':'Due '+when},
 prepareRefresh(){return {safe:!this.busy&&!(modal.open&&$('#taskTitle')),reason:'Finish or close the task editor before refreshing.'}},
 setPresentation(active){this.presentationActive=active===true;if(this.presentationActive)this.refresh()},
 async refresh(){
  if(this.refreshing||this.busy||modal.open||document.hidden||!this.presentationActive||!['tasks','task'].includes(view)||document.activeElement?.matches('input,textarea,select'))return;
  const path=location.hash,generation=epoch,page=view,id=key,selection=JSON.stringify([this.filter,this.query,this.projectFilter]);this.refreshing=true;
  try{const result=await this.fetch(page,id);
   if(path!==location.hash||generation!==epoch||this.busy||modal.open||!this.presentationActive||document.hidden||selection!==JSON.stringify([this.filter,this.query,this.projectFilter])||document.activeElement?.matches('input,textarea,select'))return;
   const old=page==='task'?this.detail:this.data,next=page==='task'?(result.task||result):result;
   const changed=page==='task'?old?.rev!==next.rev||old?.due_state!==next.due_state||old?.group_id!==next.group_id||old?.group_title!==next.group_title:old?.revision!==next.revision||old?.planning_date!==next.planning_date;
   if(changed){const scroll=window.scrollY,focused=document.activeElement?.dataset;this.apply(page,result);main.innerHTML=page==='task'?this.renderDetail():this.render();if(focused?.act)main.querySelector('[data-act="'+CSS.escape(focused.act)+'"][data-id="'+CSS.escape(focused.id||'')+'"]')?.focus({preventScroll:true});window.scrollTo(0,scroll)}
   const note=$('#taskFreshness');if(note){note.hidden=true;note.textContent=''}
  }catch{const note=$('#taskFreshness');if(path===location.hash&&note){note.hidden=false;note.textContent='Updates could not be checked. The last loaded tasks are shown.'}}
  finally{this.refreshing=false}
 },
 apply(page,result){if(page==='task')this.detail=result.task||result;else this.data=result},
 cue(t){
  if(t.agent_request)return {label:t.agent_request==='handoff'?'Review handoff':'Decision needed',text:t.agent_request==='handoff'?'Check the proposed transfer in Agents.':'Approve or decline the agent’s request in Agents.'}
  if(t.status==='review')return {label:'Your review',text:t.next_action||(t.agent_report||t.completion_note?'Compare the result with the goal. Confirm it or discuss changes in Main.':'Check what was completed before confirming.')}
  if(t.status==='suggested')return {label:'Your choice',text:'Accept this task or dismiss the suggestion.'}
  if(t.status==='done')return {label:'Completed',text:t.completion_note||'Reopen this task if more work is needed.'}
  if(t.status==='cancelled')return {label:'Cancelled',text:'Reopen this task to continue.'}
  if(t.agent_name&&t.status==='doing')return {label:'In progress',text:t.agent_name+' is working on this. Review the result when it arrives.'}
  return {label:t.status==='waiting'?'Waiting':'Next',text:t.next_action||'Add the next step to move this forward.'}
 },
 line(t){
  const cue=this.cue(t)
  return `<a class="stepFocus" href="#task/${esc(t.id)}">
   <strong>${esc(t.title)}</strong>${icon('next',17)}
   <small>${esc([t.agent_name,t.due&&this.dueLabel(t),this.labels[t.status]].filter(Boolean).join(' · '))}</small>
   <span class="stepHint"><b>${esc(cue.label)}</b> ${esc(cue.text)}</span>
  </a>`
 },
 group(tasks,showTitle=true){
  const score=t=>t.status==='review'?0:t.agent_request?1:t.overdue?2:t.due_today?3:4
  const [focus,...rest]=[...tasks].sort((a,b)=>score(a)-score(b))
  const pending=tasks.filter(t=>t.status==='review'||t.agent_request).length
  return `<article class="taskCard groupedTasks" data-task="${esc(focus.id)}">
   ${showTitle?`<a class="planLink" href="${focus.project?'#brief/'+esc(focus.project)+'?goal='+esc(focus.group_id):'#skills?tab=goals'}">${esc(focus.project?nameFor(focus.project):'Main')}</a>
   <h3>${esc(focus.group_title)}</h3>`:''}
   <p class="planMeta">${tasks.length} ${tasks.length===1?'step':'steps'}${pending?' · '+pending+' need'+(pending===1?'s':'')+' you':''}</p>
   ${this.line(focus)}
   ${rest.length?`<details class="planHistory"><summary>Other steps · ${rest.length}</summary>${rest.map(t=>this.line(t)).join('')}</details>`:''}
  </article>`
 },
 cards(tasks){
  return tasks.map(t=>`<article class="taskCard" data-task="${esc(t.id)}">
    <div class="row spread"><small>${esc([t.project?nameFor(t.project):'Main',t.priority==='important'&&'Important',t.status==='suggested'&&t.source?.label].filter(Boolean).join(' · '))}</small></div>
    ${this.line(t)}</article>`).join('')
 },
 groups(items){
  const goals=new Map(),unlinked=[]
  for(const t of items){
   if(!t.group_id){unlinked.push(t);continue}
   if(!goals.has(t.group_id))goals.set(t.group_id,[])
   goals.get(t.group_id).push(t)
  }
  const sets=[...[...goals.values()].map(steps=>({steps,status:steps.some(t=>t.agent_request||t.status==='review')?'review':steps[0].status})),
   ...unlinked.map(t=>({status:t.agent_request?'review':t.status,t}))]
  return ['review','waiting','doing','open','suggested','done','cancelled'].map(status=>{
   const rows=sets.filter(s=>s.status===status)
   return !rows.length?'':`<section class="taskGroup"><div class="sub"><h2>${status==='review'?'Needs you':this.labels[status]}</h2><span class="tag">${rows.length}</span></div>
    ${rows.map(s=>s.steps?this.group(s.steps):this.cards([s.t])).join('')}</section>`
  }).join('')
 },
 render(){
 const d=this.data,items=d?.tasks||[];
 return heading('What you want to get done','Tasks',btn('taskNew','New task','plus','solid'))+`<p class="lead">Outcomes, next steps, and what needs you.</p><div class="workspaceTabs" role="group" aria-label="Task filters">${[['active','Active'],['today','Today'],['upcoming','Upcoming'],['waiting','Waiting'],['review','Needs review'],['suggested','Suggested'],['done','Completed'],['all','All']].map(([v,l])=>`<button class="pill ${this.filter===v?'selected':''}" data-act="taskFilter" data-id="${v}" aria-pressed="${this.filter===v}">${l}</button>`).join('')}</div><div class="taskFilters">${select('Project','taskProjectFilter',opt('*','All projects',this.projectFilter===null?'*':this.projectFilter)+opt('','Main',this.projectFilter)+state.projects.map(p=>opt(p.id,p.name,this.projectFilter)).join(''))}${this.data?.date_counts?.overdue?btn('taskFilter',this.data.date_counts.overdue+' overdue','','text','overdue'):''}</div><p id="taskFreshness" class="note" role="status" hidden></p><form id="taskSearch" class="find">${icon('search')}<input id="taskQuery" maxlength="200" value="${esc(this.query)}" placeholder="Search your tasks" aria-label="Search tasks"><button aria-label="Search tasks">${icon('next')}</button></form><div id="taskGroups">${!d?'<p class="note">Tasks could not be loaded. Refresh to try again.</p>':items.length?this.groups(items):'<div class="workspaceEmpty"><h2>A clear place for your next steps</h2><p>Add an outcome you want to finish. Conversations and coding sessions stay in their own history.</p>'+btn('taskNew','Add a task','plus','solid')+'</div>'}</div>${d?.truncated||d?.selection?.truncated?'<p class="muted">Showing a bounded set of tasks. Narrow your search for more.</p>':''}${this.inboxCard()}<details class="workspaceDetails"><summary>Routines and activity</summary><a class="pill" href="#skills?tab=routines">Recurring check-ins ${icon('next',15)}</a><a class="pill" href="#history">Conversations ${icon('next',15)}</a></details>`
 },
 inboxCard(){
 if(!window.demoCall)return ''
 const account=this.inbox?.account||this.data?.inbox_config?.account||{},messages=this.inbox?.messages||[];
 const saved=typeof gmailConnectionUI!=='undefined'?gmailConnectionUI.value?.state:null;
 const connected=this.inbox?account.state==='connected'||this.inbox.status==='ok':saved==='verified';
 const unavailable=this.inbox?account.state==='unavailable':saved==='unavailable';
 return `<section class="inboxCard"><div class="row spread"><div><span class="eyebrow">Sample inbox</span><h2>Review your inbox</h2></div><span class="tag">${esc(connected?'Read-only connection':unavailable?'Connection unavailable':'Connection needs checking')}</span></div><p>Find messages that need a reply, a decision, or a follow-up. Add the next step to your task list.</p><small>${esc(account.address||account.email||'Personal account · separate from Jarvis’s mailbox')}</small><div class="tools">${btn('taskInbox','Check personal inbox','search','solid')}${typeof gmailConnectionUI!=='undefined'?btn('gmailConnect',connected||saved==='verified'?'Manage connection':'Connect personal Gmail','','pill'):''}</div><div id="inboxResult">${this.inbox?`<p class="note">${esc(this.inbox.message||this.inbox.detail||(connected?'Current inbox metadata loaded.':'Personal Gmail is not connected. Complete its read-only Google connection on the hub.'))}</p>${this.inbox.counts?`<p class="muted">${Object.entries(this.inbox.counts).map(([k,v])=>esc(k.replaceAll('_',' '))+': '+esc(v)).join(' · ')}</p>`:''}${messages.map(m=>`<article class="inboxMessage"><h3>${esc(m.subject||'(No subject)')}</h3><small>${esc(m.from||m.sender||'')} · ${esc(m.date||'')}</small>${btn('taskFromMail','Make a task','plus','pill',m.id)}</article>`).join('')}<p class="muted">This check reads mailbox counts and a bounded set of message headers. It does not send, archive, mark read, or infer every message requiring action.</p>`:''}</div></section>`},
 statusActions(t){
  const buttons=[];
  if(t.agent_request)return btn('taskDiscuss','Discuss in Main','main','pill',t.id)
  if(t.status==='suggested')buttons.push(btn('taskAccept','Accept task','check','solid',t.id),btn('taskDismiss','Dismiss suggestion','','text',t.id));
  else if(t.status==='done'||t.status==='cancelled'){
   if(t.status==='done'&&t.completion_authority==='assistant_report')buttons.push(btn('taskDone','Confirm done','check','solid',t.id));
   buttons.push(btn('taskReopen','Reopen task','back','pill',t.id));
  }else{
   if(t.status==='open')buttons.push(btn('taskStart','Mark in progress','','pill',t.id));
   if(t.status==='waiting')buttons.push(btn('taskResume','Resume task','','solid',t.id));
   if(t.status==='doing')buttons.push(btn('taskReview','Ready for review','check','solid',t.id),btn('taskWait','Waiting on something','','pill',t.id));
   buttons.push(btn('taskDone',t.status==='review'?'Confirm done':'Mark done','check',t.status==='review'?'solid':'pill',t.id));
  }
  buttons.push(btn('taskDiscuss','Discuss with Jarvis','main','pill',t.id));return buttons.join('')
 },
 renderDetail(){const t=this.detail;if(!t?.id)return heading('Tasks','Task unavailable');
  const events=t.events||[],cue=this.cue(t)
  return `<div class="chattop"><a href="#tasks">${icon('back',16)} All tasks</a>
    <div class="tools">${btn('taskExplain','Explain this task','','text',t.id)}${btn('taskEdit','Edit','edit','pill',t.id)}</div>
   </div>
   ${t.group_title?`<a class="planLink" href="${t.project?'#brief/'+esc(t.project)+'?goal='+esc(t.group_id):'#skills?tab=goals'}">${icon('tasks',16)} ${esc(t.group_title)}</a>`:''}`+
   heading(t.project?nameFor(t.project):'Your task',t.title)+`<p id="taskFreshness" class="note" role="status" hidden></p>
   <p class="planMeta">${esc([this.labels[t.status],t.priority==='important'&&'Important',t.due&&this.dueLabel(t)].filter(Boolean).join(' · '))}</p>
   <section class="taskDetail">
    <h2>Goal</h2><p>${esc(t.outcome||t.title)}</p>
    <div class="taskCue"><strong>${esc(cue.label)}</strong><p>${esc(cue.text)}</p></div>
    ${!t.next_action&&!t.agent_request&&['waiting','doing','open'].includes(t.status)&&!t.agent_name?btn('taskEdit','Add next step','plus','text',t.id):''}
    ${t.completion_note&&t.completion_note!==cue.text?`<h2>Result</h2><p id="taskEvidence">${esc(t.completion_note)}</p>`:''}
    ${agentsUI.taskControl(t)}
    ${t.next_action&&t.next_action!==cue.text?`<details class="planHistory"><summary>Step instructions</summary><p>${esc(t.next_action)}</p></details>`:''}
    ${t.original?`<details class="planHistory"><summary>How it started</summary><p>${esc([t.original.title,t.original.outcome,t.original.next_action].filter(Boolean).join('\n'))}</p></details>`:''}
   </section><div class="sourceActions">${this.statusActions(t)}${t.source?.url&&/^(#(?:chat|thread)\/[A-Za-z0-9._:%-]+|https:\/\/mail\.google\.com\/)/.test(t.source.url)?`<a class="text" href="${esc(t.source.url)}"${t.source.url.startsWith('https://mail.google.com/')?' target="_blank" rel="noopener noreferrer"':''}>Open source ${icon('arrow',15)}</a>`:''}</div><p class="muted">${esc(t.source?.label||'Owner-created task')} · Updated ${esc(stamp(t.updated))}${t.completion_authority?'<br>Completion: '+esc(t.completion_authority.replaceAll('_',' ')):''}</p><details class="taskActivity"><summary>Task activity${events.length?' · '+events.length:''}</summary>${events.map(e=>`<p><b>${e.actor==='owner'?'You':e.actor==='agent'?'MCP agent':'Jarvis'}</b> · ${esc(e.from_status?(e.from_status===e.to_status?'Updated task':(this.labels[e.from_status]||e.from_status)+' → '+(this.labels[e.to_status]||e.to_status)):'Created task')}<br><small>${esc(stamp(e.created))} · Revision ${esc(e.rev)}</small></p>`).join('')||'<p>No activity records are available.</p>'}${t.events_truncated?'<p class="muted">Latest 25 changes shown.</p>':''}</details><p class="muted">Task status records progress. It does not independently verify an email, payment, or deployment. Discussing a task opens a Main draft for you to review.</p>`
 },
 draftKey(task,source,project=''){return 'task-editor:'+(task?.id||(!source||source.kind==='manual'?(project?'new:project:'+project:'new'):'new:'+JSON.stringify([source.kind,source.account||'',source.id||''])))},
 edit(task=null,source=null,sourceLabel='',initialProject=this.projectFilter||''){
 const key=this.draftKey(task,source,initialProject),legacy=drafts.get('task-editor:new');
 // Older versions shared one draft across all new tasks. Recover it only for its actual source.
 if(!task&&legacy?.source&&legacy.source.kind!=='manual'){
  const legacyKey=this.draftKey(null,legacy.source);if(!drafts.has(legacyKey))setDraft(legacyKey,legacy);deleteDraft('task-editor:new');
 }
 let saved=drafts.get(key);if(!task&&source?.kind==='gmail'&&saved?.source?.selection!==source.selection&&!saved?.uncertain&&saved){saved={...saved,source,sourceLabel,request:uid()};setDraft(key,saved)}
 const base=saved||{title:task?.title||'',outcome:task?.outcome||'',next_action:task?.next_action||'',status:task?.status||'open',priority:task?.priority||'normal',due:task?.due||'',project:task?task.project:initialProject,completion_note:task?.completion_note||'',request:uid(),source:source||task?.source,id:task?.id,rev:task?.rev};
 this.editor={...base,id:task?.id,key,token:uid(),currentTask:task,stale:!!(task&&saved&&saved.rev!==task.rev),sourceLabel:base.sourceLabel||sourceLabel||task?.source?.label||'Your task'};
 const stale=this.editor.stale;
 showDialog(task?'Edit task':'New task',`<p>Give the task a clear outcome and a next action. Adding it keeps it on your list; discuss it with Jarvis when you want help.</p><p id="taskEditorSource" class="muted">Source: ${esc(this.editor.sourceLabel)}</p>${this.editor.source?.kind==='gmail'?btn('taskDetachSource','Save without this email link','','text'):''}${stale?`<section id="taskRevisionNotice" class="note"><p>The task changed since this draft was saved. Review the current version before applying your wording.</p><details><summary>Current saved version</summary><p><b>${esc(task.title)}</b></p><p>${esc(task.outcome||'No outcome yet.')}</p><p>Next: ${esc(task.next_action||'No next step yet.')}</p><p>${esc(this.labels[task.status]||task.status)} · ${esc(task.priority)} · ${esc(task.project?nameFor(task.project):'Main')}${task.due?' · Due '+esc(task.due):''}</p></details>${btn('taskKeepDraft','Apply my wording to this version','','pill')}${btn('taskUseCurrent','Use current wording','','text')}</section>`:''}${field('Task','taskTitle',base.title,false,160)}${field('Done looks like','taskOutcome',base.outcome,true,1800)}${field('Next step','taskNext',base.next_action,true,500)}${field('Result or evidence (optional)','taskCompletion',base.completion_note||'',true,800)}<div class="taskEditGrid">${select('Status','taskStatus',Object.entries(this.labels).map(([k,v])=>opt(k,v,base.status)).join(''))}${select('Priority','taskPriority',['normal','important'].map(k=>opt(k,title(k),base.priority)).join(''))}${select('Project','taskProject',opt('','Main',base.project)+state.projects.map(p=>opt(p.id,p.name,base.project)).join(''))}<label class="field">Due date<input id="taskDue" type="date" value="${esc(base.due)}"></label></div><p id="taskProblem" class="note" hidden></p>${btn('taskSave','Save task','check','solid')}${btn('close','Cancel','','text')}`);
 $('[data-act=taskSave]').disabled=stale;const detach=$('[data-act=taskDetachSource]');if(detach)detach.disabled=base.uncertain===true
 },
 draft(){const e=this.editor;return {id:e.id,rev:e.rev,request:e.request,source:e.source,sourceLabel:e.sourceLabel,uncertain:e.uncertain===true,completion_note:$('#taskCompletion').value,title:$('#taskTitle').value,outcome:$('#taskOutcome').value,next_action:$('#taskNext').value,status:$('#taskStatus').value,priority:$('#taskPriority').value,project:$('#taskProject').value,due:$('#taskDue').value}},
 async action(a,id){
 if(this.busy)return;
 const current=()=>this.detail?.id===id?this.detail:this.data?.tasks?.find(t=>t.id===id);
 if(a==='taskProject')return this.openProject(id);if(a==='taskNewProject')return this.edit(null,null,'',id);
 if(a==='taskNew')return this.edit();if(a==='taskOpen')return go('task/'+id);
 if(a==='taskFilter'){this.filter=id;return load(false)}
 if(a==='taskEdit')return this.edit(current());
 if(a==='taskFromMail'){const m=this.inbox?.messages?.find(x=>x.id===id);if(m)return this.edit(null,{kind:'gmail',id:m.id,account:'personal',selection:m.selection},'Personal Gmail · '+(m.subject||'(No subject)'))}
 if(a==='taskDetachSource'){const e=this.editor;if(e?.uncertain)return;const d={...this.draft(),source:undefined,sourceLabel:'Your task',request:uid()};const nextKey=this.draftKey(null,null,d.project);setDraft(nextKey,d);deleteDraft(e.key);return this.edit(null,null,'',d.project)}
 if(a==='taskKeepDraft'||a==='taskUseCurrent'){const e=this.editor;if(!e?.stale)return;const task=e.currentTask;if(a==='taskKeepDraft')setDraft(e.key,{...this.draft(),rev:task.rev,request:uid()});else deleteDraft(e.key);return this.edit(task)}
 if(a==='taskExplain'){
  const t=current();if(!t)return
  if(!embeddedLibrary)throw Error('Open Tasks in your workspace to draft in Main.')
  const text='Explain the goal of “'+t.title+'”, what you need from me and the next step. Give advice only.'+
    (t.outcome?'\n\nGoal: '+t.outcome:'')+(t.next_action?'\nCurrent step: '+t.next_action:'')
  libraryMessage('kinsabots:skill-draft',{text,project:this.reference(t).project})
  return
 }
 if(a==='taskDiscuss'){const t=current();if(!t)return;const text=`${t.project?'Project: '+nameFor(t.project)+' (Kinsabots project ID: '+t.project+').\n\n':''}Help me with Kinsabots task ${t.id} (revision ${t.rev}): ${t.title}. Read its current outcome and next action before starting. Keep progress attached to this task.`;if(embeddedLibrary){libraryMessage('kinsabots:task',{task:this.reference(t)});return}await copy(text);if(state.chiefOfStaff?.url)location.href=state.chiefOfStaff.url;notify('Task request copied. Paste it into Main when ready.');return}
 let saveContext=null;try{this.busy=true;
 if(a==='taskSave'){
  if(this.editor?.stale)return;
  const e=this.editor; e.uncertain=true;const d=this.draft(),fieldNode=$('#taskTitle'),path=location.href,token=e.token,serialized=JSON.stringify(d);
  saveContext={controls:[...modal.querySelectorAll('input,textarea,select,[data-act=taskSave],[data-act=taskDetachSource]')],same:()=>this.editor?.token===token&&modal.open&&$('#taskTitle')===fieldNode&&location.href===path};
  setDraft(e.key,d);for(const control of saveContext.controls)control.disabled=true;
  const payload={action:d.id?'update':'create',request:d.request,title:d.title,outcome:d.outcome,next_action:d.next_action,status:d.status,priority:d.priority,due:d.due,project:d.project,completion_note:d.completion_note};if(d.id){Object.assign(payload,{id:d.id,rev:d.rev});if(d.status===e.currentTask?.status)delete payload.status;if(d.completion_note===(e.currentTask?.completion_note||''))delete payload.completion_note;}else if(d.source)payload.source=d.source;
  const r=await api('tasks',payload),t=r.task||r;
  // A receipt belongs to the submitted snapshot, even if another dialog or route is now open.
  if(JSON.stringify(drafts.get(e.key))===serialized)deleteDraft(e.key);
  if(saveContext.same()){this.editor=null;close();return go('task/'+t.id)}
  notify('Task saved.');return
 }
 if(['taskDone','taskReopen','taskAccept','taskDismiss','taskStart','taskResume','taskReview','taskWait'].includes(a)){
  const t=current();if(!t)return;const status=({taskDone:'done',taskReopen:'open',taskAccept:'open',taskDismiss:'cancelled',taskStart:'doing',taskResume:'open',taskReview:'review',taskWait:'waiting'})[a];
  const token=[t.id,t.rev,status].join(':'),request=this.transitionRequests.get(token)||uid(),path=location.hash;this.transitionRequests.set(token,request);
  await api('tasks',{action:'update',request,id:t.id,rev:t.rev,status});this.transitionRequests.delete(token);if(path===location.hash)return load(false);return
 }
 if(a==='taskInbox'){
  const generation=epoch,version=gmailConnectionUI.version;
  const result=await api('tasks',{action:'inbox'});
  if(view==='tasks'&&generation===epoch&&version===gmailConnectionUI.version){
   this.inbox=result;const el=$('.inboxCard');if(el)el.outerHTML=this.inboxCard()
  }
  return
 }

 }catch(ex){if(a==='taskSave'&&this.editor&&saveContext?.same()&&Number.isInteger(ex.status)&&ex.status<500){this.editor.uncertain=false;setDraft(this.editor.key,this.draft())}if(a==='taskSave'&&saveContext?.same()&&$('#taskProblem')){$('#taskProblem').hidden=false;$('#taskProblem').textContent=ex.message+' Your wording is still here. Reopen the task to reconcile its current version.'}else fail(ex)}finally{this.busy=false;if(saveContext)for(const control of saveContext.controls)if(control.isConnected)control.disabled=control.dataset.act==='taskDetachSource'&&this.editor?.uncertain===true}
 },
 init(){
  document.addEventListener('submit',e=>{if(e.target.id==='taskSearch'){e.preventDefault();this.query=$('#taskQuery').value.trim();load(false)}});
  document.addEventListener('change',e=>{if(e.target.id==='taskProjectFilter'){this.projectFilter=e.target.value==='*'?null:e.target.value;load(false)}});
  for(const type of ['input','change'])document.addEventListener(type,e=>{if(this.editor&&['taskTitle','taskOutcome','taskNext','taskCompletion','taskStatus','taskPriority','taskProject','taskDue'].includes(e.target.id)){setDraft(this.editor.key,this.draft())}});
  addEventListener('focus',()=>this.refresh());document.addEventListener('visibilitychange',()=>this.refresh());setInterval(()=>this.refresh(),30000)
 }
}
