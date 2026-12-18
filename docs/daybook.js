import {mountAgenda} from './agenda.js'
import {mountAlerts} from './alerts.js'
import {prepareBrief} from './brief.js'
import {projectReference} from './workspace-routes.js'

const $=id=>document.getElementById(id)
function node(tag,text,cls){
 const n=document.createElement(tag)
 if(text!==undefined)n.textContent=text
 if(cls)n.className=cls
 return n
}
function button(text,action,cls='dayLink'){
 const b=node('button',text,cls)
 b.type='button'
 b.addEventListener('click',action)
 return b
}
export function mountDaybook({demo,request,openLibrary,goCalendar,openDraft,switchTab,toast}){
 const compactDay=matchMedia('(max-width:760px)')
 function placeAgenda(){
  if(compactDay.matches)document.querySelector('.dayHero').after($('agendaHome'))
  else document.querySelector('.dayAside').prepend($('agendaHome'))
 }
 compactDay.addEventListener('change',placeAgenda)
 placeAgenda()
 const calendar=mountAgenda({
  host:$('agendaHome'),page:$('calendarView'),demo,refresh:refreshAttention,
  onNavigate:goCalendar,onBrief:brief,
  onPrep:item=>openDraft('Help me prepare for '+item.title+'. Which project priorities should I check first?',
   {id:item.project,name:({launch:'Fieldnotes launch',studio:'Studio sessions',trip:'Lisbon trip'})[item.project]}),
  onProject:id=>openLibrary('brief/'+id),
  onTask:t=>openLibrary('task/'+t.id)
 })
 const alerts=mountAlerts({demo,openLibrary,goCalendar,refresh:refreshAttention})
 let events=[]
 let attentionChecking=false,attentionAgain=false,agenda=null,priorityFilter='focus',priorityLimit=3
 function dayLabel(value,format={month:'short',day:'numeric'}){
  const date=new Date(value+'T12:00:00')
  return isNaN(date)?'':date.toLocaleDateString(undefined,format)
 }
 const compactGreeting=matchMedia('(max-width:600px)')
 compactGreeting.addEventListener('change',dayHeading)
 function dayHeading(){
  const current=new Date()
  const date=agenda?.planning_date
  $('todayDate').textContent=date?dayLabel(date,{weekday:'long',month:'long',day:'numeric'}):current.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})
  const hour=current.getHours()
  $('greeting').textContent=compactGreeting.matches?(demo?'Hello, Alex':'Welcome back'):'Good '+(hour<12?'morning':hour<18?'afternoon':'evening')+(demo?', Alex':'')
  if(date)$('todayDate').dateTime=date
 }
 function needsOwner(t){return Boolean(t.question_id||t.agent_request||t.status==='review')}
 function grouped(tasks){
  const seen=new Set()
  return tasks.filter(item=>{
   if(!item.group_id)return true
   if(seen.has(item.group_id))return false
   seen.add(item.group_id)
   return true
  })
 }
 function goalRoute(project,id){
  return project?'brief/'+project+'?goal='+id:'skills?tab=goals'
 }
 function priorityRoute(t,specific=false){
  if(t.group_id&&!specific)return goalRoute(t.project,t.group_id)
  if(t.agent_request)return 'agents'
  return t.question_id?'brief/'+t.project+'?decision='+t.question_id:'task/'+t.id
 }
 function priorityScore(t){
  const decision=t.question_id||t.agent_request?150:needsOwner(t)?90:0
  return (t.overdue?180:t.due_today?110:0)+decision+(t.priority==='important'?35:0)+(t.status==='doing'?10:0)
 }
 function focusTasks(tasks){
  const urgent=tasks.filter(t=>t.overdue||t.due_today||needsOwner(t))
  if(urgent.length>=3)return urgent
  return urgent.concat(tasks.filter(t=>!urgent.includes(t))).slice(0,3)
 }
 function priorityState(task){
  if(task.question_id)return 'Decision needed'
  if(task.agent_request)return task.agent_request==='handoff'?'Review handoff':'Approval requested'
  if(task.status==='review')return 'Needs review'
  if(task.overdue)return 'Overdue · '+dayLabel(task.due)
  if(task.due_today)return 'Due today'
  if(task.due)return dayLabel(task.due)
  return task.status==='doing'?'In progress':task.status==='waiting'?'Waiting':task.priority==='important'?'Important':'To do'
 }
 function priorityHint(t){
  if(t.question_id)return t.detail
  if(t.agent_request)return t.agent_report||'Review the agent request.'
  if(t.group_title)return t.title
  return t.next_action&&t.next_action!==t.title?t.next_action:t.outcome
 }
 function drawPriorities(){
  if(!agenda)return
  const tasks=agenda.priorities
  const filters=$('priorityFilters'),list=$('priorities')
  const active=document.activeElement?.dataset.focusKey
  // Select a representative inside each filter. A review must not mask a different deadline.
  const groups={
   focus:focusTasks(tasks),
   due:grouped(agenda.sorted.filter(t=>t.overdue||t.due_today)),
   review:grouped(agenda.sorted.filter(needsOwner))
  }
  filters.replaceChildren()
  for(const [key,label] of [['focus','Focus'],['due','Due now'],['review','Needs you']]){
   const control=button(label,()=>{
    priorityFilter=key;priorityLimit=key==='focus'?3:6;drawPriorities()
   },'priorityFilter')
   control.dataset.focusKey=key
   control.append(node('span',groups[key].length))
   control.setAttribute('aria-pressed',String(key===priorityFilter));filters.append(control)
  }
  const group=groups[priorityFilter]
  list.replaceChildren()
  for(const t of group.slice(0,priorityLimit)){
   const row=button('',()=>openLibrary(priorityRoute(t)),'priorityRow')
   row.dataset.focusKey=t.id
   row.dataset.kind=t.overdue?'late':needsOwner(t)?'review':t.due_today?'due':'open'
   const copy=node('span',undefined,'priorityCopy')
   copy.append(node('strong',t.group_title||t.title))
   const line=node('small',undefined,'dayMeta')
   line.append(node('span',priorityState(t),'priorityState'))
   if(needsOwner(t)&&t.due)line.append(node('span',t.overdue?'Overdue · '+dayLabel(t.due):t.due_today?'Due today':'Due '+dayLabel(t.due)))
   if(t.project_name)line.append(node('span',t.project_name))
   copy.append(line)
   const hint=priorityHint(t)
   if(hint){
    const next=node('span',undefined,'dayNext')
    if(!t.question_id&&!needsOwner(t))next.append(node('span','Next ','dayNextLabel'))
    next.append(document.createTextNode(hint))
    copy.append(next)
   }
   const arrow=$('manageGoals').querySelector('svg').cloneNode(true)
   row.append(copy,arrow)
   list.append(row)
  }
  if(!group.length){
   const empty=node('div',undefined,'dayEmpty')
   empty.append(node('strong',priorityFilter==='focus'?'No active tasks':priorityFilter==='due'?'Nothing due today':'No decisions waiting'))
   if(priorityFilter==='focus')empty.append(node('p','Create a task to start planning your day.'))
   list.append(empty)
  }
  if(group.length>priorityLimit){
   const next=button('Show '+Math.min(6,group.length-priorityLimit)+' more',()=>{priorityLimit+=6;drawPriorities()},'dayLink')
   next.dataset.focusKey='expand';list.append(next)
  }
  const all=list.nextElementSibling
  all.classList.add('allTasksLink')
  all.querySelector('span')?.remove()
  if(agenda.tasks.length)all.append(node('span',agenda.tasks.length+' active'))
  if(active)Array.from(document.querySelectorAll('[data-focus-key]')).find(b=>b.dataset.focusKey===active)?.focus({preventScroll:true})
 }
 function drawAgenda(){
  dayHeading();drawPriorities()
  const host=$('attentionItems')
  host.replaceChildren()
  if(!agenda.priorities.length)host.append(node('p','No active tasks.','muted'))
  for(const task of focusTasks(agenda.priorities).slice(0,3)){
   const row=node('article',undefined,'attentionItem')
   row.append(node('span',priorityState(task),'attentionState'),button(task.group_title||task.title,()=>openLibrary(priorityRoute(task),undefined,{detail:true}),'attentionTitle'))
   if(task.project_name)row.append(node('p',task.project_name))
   host.append(row)
  }
  const goals=$('todayGoals');goals.replaceChildren()
  for(const g of agenda.goals){
   const link=button(g.title,()=>openLibrary(g.kind==='routine'?'skills?tab=routines':goalRoute(g.project,g.id)),'goalLink')
   const notes=[g.project_name,g.due?'Due '+dayLabel(g.due):''].filter(Boolean)
   if(notes.length)link.append(node('small',notes.join(' · ')))
   goals.append(link)
  }
  if(!agenda.goals.length)goals.append(button('Set your first goal',()=>openLibrary('skills?tab=goals'),'dayLink'))
 }

 function suggestions(){
  return prepareBrief({tasks:agenda?.priorities,events,day:agenda?.planning_date})
 }
 function brief(){
  const host=$('briefBody'),panel=$('briefPanel')
  panel.querySelector('.close').onclick=()=>panel.close()
  const follow=fn=>()=>{panel.close();fn()}
  host.replaceChildren()
  const cards=suggestions()
  const names={decision:'Decision',review:'Review',deadline:'Deadline',meeting:'Meeting prep',conflict:'Overlap',focus:'Focus'}
  const ids=new Set()
  const issue=node('p','','briefIssue')
  issue.setAttribute('role','status')
  if(cards.length)host.append(node('p','Choose a suggestion to review a draft. Nothing sends automatically.','fine'))
  for(const card of cards){
   const {task,event,kind}=card
   const project=task?.project||event?.project
   const name=task?.project_name||(demo&&{launch:'Fieldnotes launch',studio:'Studio sessions',trip:'Lisbon trip'}[project])
   const context=projectReference(project?{id:project,name}:null)
   if(task)ids.add(task.id)
   const row=node('details',undefined,'briefChoice')
   const summary=node('summary')
   const label=node('span',[names[kind],name].filter(Boolean).join(' · '),'briefKind')
   label.dataset.kind=kind
   summary.append(label,node('strong',card.title),node('small',card.why))
   const actions=node('div',undefined,'briefActions')
   const source=task?.question_id?'Open decision':task?.group_id?'Open goal':task?.agent_request?'Open agents':task?'Open task':'View calendar'
   const sourceAction=()=>task?openLibrary(priorityRoute(task)):goCalendar('week')
   actions.append(button('Review in Main',()=>{
    const valid=suggestions().some(other=>other.draft===card.draft&&other.task?.id===task?.id&&other.event?.id===event?.id&&
     other.task?.project===task?.project&&other.task?.rev===task?.rev)
    if(!valid){
     issue.textContent='Your plan changed. Reopen the brief to see the latest suggestions.'
     issue.scrollIntoView({block:'nearest'})
     return
    }
    panel.close()
    openDraft(card.draft,context??null)
   },'briefAsk'),button(source,follow(sourceAction)))
   row.append(summary,node('p',card.draft,'briefPrompt'),actions)
   host.append(row)
  }
  host.append(issue)
  const plans=focusTasks((agenda?.priorities||[]).filter(t=>!t.private)).slice(0,3).filter(t=>!ids.has(t.id))
  if(plans.length)host.append(node('h3',cards.length?'Also in focus':'Start here'))
  if(!plans.length&&!cards.length)host.append(node('p',agenda?'No active tasks.':'Couldn’t load your priorities.','fine'))
  for(const item of plans){
   const row=button(item.group_title||item.title,follow(()=>openLibrary(priorityRoute(item))),'digestRow')
   row.append(node('small',priorityHint(item)||priorityState(item)))
   host.append(row)
  }
  const now=Date.now()
  const meetings=events.filter(e=>!e.private&&Date.parse(e.end)>now&&!cards.some(c=>c.event===e)).slice(0,2)
  if(meetings.length)host.append(node('h3','Up next'))
  for(const meeting of meetings){
   const row=button(meeting.title,follow(()=>goCalendar('week')),'digestRow')
   row.append(node('small',new Date(meeting.start).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})))
   host.append(row)
  }
  host.append(button('View calendar',follow(()=>goCalendar('week')),'dayLink'))
  panel.scrollTop=0
  if(!panel.open)panel.showModal()
 }
 async function refreshAttention(){
  if(document.hidden)return
  if(attentionChecking){attentionAgain=true;return}
  attentionChecking=true
  try{
   const value=await request('today',{action:'list'})
   const questions=value.questions.map(t=>({...t,question_id:t.id}))
   const sorted=value.tasks.concat(questions).sort((a,b)=>priorityScore(b)-priorityScore(a)||(a.due||'9999').localeCompare(b.due||'9999'))
   agenda={...value,sorted,priorities:grouped(sorted)}
   drawAgenda()
   events=calendar.update(agenda)
   alerts.update({
    review:sorted.filter(needsOwner).map(t=>({...t,route:priorityRoute(t,true),label:priorityState(t)})),
    due:agenda.tasks.filter(t=>t.due_today||t.overdue),
    events,completed:agenda.completed||[]
   })
  }catch{
   agenda=null;calendar.update(null);events=[]
   alerts.update(null)
   $('priorityFilters').replaceChildren()
   $('priorities').replaceChildren(node('p','Your priorities couldn’t be refreshed.'),button('Try again',refreshAttention))
   document.querySelector('.allTasksLink span')?.remove()
   $('todayGoals').replaceChildren(button('View goals',()=>openLibrary('skills?tab=goals')))
   $('attentionItems').replaceChildren(node('p','Open Tasks to check current work.','muted'))
  }finally{
   $('priorities').setAttribute('aria-busy','false')
   attentionChecking=false
   if(attentionAgain){attentionAgain=false;refreshAttention()}
  }
 }
 let taskCapture=null
 $('newTodayTask').onclick=()=>{
  $('captureTask').hidden=false;$('captureTitle').focus()
 }
 $('captureCancel').onclick=()=>{taskCapture=null;$('captureTask').reset();$('captureError').textContent='';$('captureTask').hidden=true;$('newTodayTask').focus()}
 $('captureTask').onsubmit=async event=>{
  event.preventDefault()
  const form=event.currentTarget,title=$('captureTitle').value.trim()
  if(!title){$('captureTitle').focus();return}
  if($('captureDue').checked&&!agenda?.planning_date){$('captureError').textContent='Refresh your priorities before assigning today’s date.';refreshAttention();return}
  const due=$('captureDue').checked?agenda.planning_date:''
  if(!taskCapture||taskCapture.title!==title||taskCapture.due!==due)taskCapture={action:'create',request:crypto.randomUUID(),title,due}
  const controls=Array.from(form.elements)
  controls.forEach(el=>el.disabled=true);$('captureError').textContent=''
  try{
   const result=await request('tasks',taskCapture)
   if(!(result.task||result).id)throw Error()
   taskCapture=null;form.reset();form.hidden=true;priorityFilter='focus';priorityLimit=3
   if(!$('todayView').hidden)$('newTodayTask').focus()
   toast('Task saved.');refreshAttention()
  }catch{$('captureError').textContent='Couldn’t confirm the save. Retry with the same title and date to check it.'}
  finally{controls.forEach(el=>el.disabled=false)}
 }
 $('reviewToday').onclick=()=>openLibrary('reviews')
 $('askJarvis').onclick=()=>{switchTab('main');$('message').focus()}

 dayHeading()
 return {refresh:refreshAttention,open:calendar.open,brief,hasEdits:()=>Boolean(taskCapture||$('captureTitle').value.trim())}
}
