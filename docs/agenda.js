// Civil task dates come from the workspace. Fictional appointments are in browser time.
const localDate=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'})
const localTime=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit'})
const dateKey=(instant=Date.now())=>localDate.format(instant)
const hour=instant=>localTime.format(instant).replace(':00','').replace(/\s/g,' ')
const iso=date=>date.toISOString().slice(0,10)
const at=date=>new Date(date+'T00:00:00Z')
function add(date,n){
 const d=at(date)
 d.setUTCDate(d.getUTCDate()+n)
 return iso(d)
}
function month(date,offset=0){
 const d=at(date)
 d.setUTCMonth(d.getUTCMonth()+offset,1)
 return iso(d)
}
const formatDate=(day,options)=>at(day).toLocaleDateString('en-US',{timeZone:'UTC',...options})
const shortDay=day=>formatDate(day,{month:'short',day:'numeric'})
const fullDay=day=>formatDate(day,{weekday:'long',month:'short',day:'numeric'})
const count=(n,word)=>n+' '+word+(n===1?'':'s')
const paths={
 clock:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Zm0 4v5l3 2',
 arrow:'M5 12h14m-6-6 6 6-6 6',
 prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6',
 brief:'M3 13q7-1 8-8 1 7 8 8-7 1-8 8-1-7-8-8ZM19 2v6m-3-3h6',
 sync:'M3 10a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 14a9 9 0 0 1-16 4l-2-3m0 6v-6h6'
}
function icon(name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 const path=document.createElementNS(svg.namespaceURI,'path')
 svg.setAttribute('viewBox','0 0 24 24')
 svg.setAttribute('aria-hidden','true')
 path.setAttribute('d',paths[name])
 svg.append(path)
 return svg
}
function el(tag,cls='',...children){
 const node=document.createElement(tag)
 node.className=cls
 node.append(...children)
 return node
}
function button(text,cb,cls='agLink',symbol=''){
 const node=el('button',cls,text)
 node.type='button'
 if(symbol)node.prepend(icon(symbol))
 node.addEventListener('click',cb)
 return node
}
function arrowButton(symbol,label,cb){
 const node=button('',cb,'agIcon',symbol)
 node.setAttribute('aria-label',label)
 node.title=label
 return node
}
// Sample dates move with the demo. Local mode never seeds a real workspace.
function sampleEvents(today){
 const rows=[
  [0,11,30,'Paper and binding review','The print room','launch'],
  [0,16,45,'Cover proof with the designer','Video call','launch'],
  [1,15,0,'Record the trailer','Lantern Studio','studio'],
  [3,10,0,'Walk the bookshop route','Lisbon','trip'],
  [5,13,0,'Listen to the first mix','Lantern Studio','studio'],
  [9,10,0,'Pick up the journals','The print room','launch'],
  [15,18,0,'After Hours launch','The bookshop','launch'],
  [22,12,30,'Choose next month’s theme','The café','launch']
 ]
 return rows.map(([offset,h,m,title,location,project])=>{
  const start=new Date(add(today,offset)+'T00:00:00')
  start.setHours(h,m)
  return {id:project+'-'+start.getTime(),title,location,project,start:start.toISOString(),end:new Date(start.getTime()+30*60000).toISOString()}
 })
}

function calendarDays(feed,tasks,start,end){
 const days=new Map()
 for(let d=start;d<end;d=add(d,1))days.set(d,{date:d,events:[],deadlines:[]})
 for(const task of tasks||[]){
  if(!['completed','done','dismissed','cancelled','archived'].includes(task.status))days.get(task.due)?.deadlines.push(task)
 }
 for(const event of feed?.events||[]){
  const from=event.all_day?event.start:Date.parse(event.start)
  const until=event.all_day?event.end:Date.parse(event.end)
  if(!(from<until))continue
  const first=event.all_day?from:dateKey(from)
  const last=event.all_day?event.end:add(dateKey(until-1),1)
  for(let day=first<start?start:first;day<last&&day<end;day=add(day,1)){
   const title=event.private?'Busy':event.title||'Untitled event'
   days.get(day).events.push({event,title,from,until,first,last,day})
  }
 }
 for(const day of days.values()){
  day.events.sort((a,b)=>Number(b.event.all_day)-Number(a.event.all_day)||a.from-b.from||a.title.localeCompare(b.title))
 }
 return days
}
function previewCopy(days,today,ready){
 if(!ready)return ['Calendar','Open schedule']
 const now=Date.now()
 const item=[...days.values()].flatMap(d=>d.events).find(e=>e.until>now)
 const due=[...days.values()].find(d=>d.deadlines.length)
 const when=day=>day===today?'Today':day===add(today,1)?'Tomorrow':shortDay(day)
 if(item){
  const detail=item.from<=now?'Now · Until '+hour(item.until):when(item.day)+' · '+hour(item.from)
  return [item.title,detail]
 }
 if(due){
  const n=due.deadlines.length
  return [n>1?count(n,'deadline'):due.deadlines[0].title,'Due '+(due.date<=add(today,1)?when(due.date).toLowerCase():when(due.date))]
 }
 return ['Calendar','No deadlines in 30 days']
}

export function mountAgenda({host,page,demo,onNavigate,onPrep,onProject,onBrief,onTask,refresh}){
 let today=dateKey(),selected=today,view='week',tasks=null
 let feed={events:[]},zone='',loaded=false
 const briefToday=()=>onBrief({start:today,end:add(today,1)})
 const brief=button('Brief',briefToday,'agLink','brief')
 brief.setAttribute('aria-label','Today’s brief')
 brief.title='Open today’s brief'
 const controls=el('div','agViews')
 controls.setAttribute('role','group')
 controls.setAttribute('aria-label','Calendar view')
 const header=el('header','agHeader',controls,brief)
 const body=el('div','agBody')
 const status=el('div','agStatus')
 status.setAttribute('role','status')
 const period=el('span')
 const sync=arrowButton('sync','Refresh calendar',()=>refresh())
 const foot=el('footer','agFooter',period,sync)
 const scroller=el('div','agScroller',status,body,foot)
 page.classList.add('agWindow')
 page.replaceChildren(header,scroller)
 const homeCopy=el('span','agHomeCopy')
 const teaser=button('',()=>onNavigate('week'),'agNext')
 teaser.append(icon('clock'),homeCopy,icon('arrow'))
 const homeBrief=button('Brief',briefToday,'agLink','brief')
 homeBrief.title=brief.title
 const week=button('7 days',()=>onNavigate('week'))
 const grid=button('Month',()=>onNavigate('month'))
 host.replaceChildren(teaser,el('div','agHomeLinks',week,grid,homeBrief))
 for(const [key,label] of [['week','7 days'],['30','30 days'],['month','Month']]){
  const tab=button(label,()=>onNavigate(key),'agView')
  tab.dataset.view=key
  controls.append(tab)
 }
 function paintHome(){
  const days=calendarDays(feed,tasks,today,add(today,30))
  const [summary,subtitle]=previewCopy(days,today,Boolean(tasks))
  homeCopy.replaceChildren(el('strong','',summary),el('span','',subtitle))
  teaser.setAttribute('aria-label','Open calendar. '+summary+'. '+subtitle)
 }
 function eventRow(item){
  const {event,title,from,until,first,last,day}=item
  const time=event.all_day?'All day':first<day?'Ongoing':hour(from)
  const desc=el('span','agCopy',el('strong','',title))
  const flags=[]
  if(!event.all_day)flags.push('Ends '+(dateKey(until)>day?shortDay(dateKey(until))+' ':'')+hour(until))
  else if(last>add(first,1))flags.push(shortDay(first)+' – '+shortDay(add(last,-1)))
  if(event.location&&!event.private)flags.push(event.location)
  if(flags.length)desc.append(el('span','',flags.join(' · ')))
  if(event.conflict)desc.append(el('span','agWarning','Overlaps another event'))
  const line=el('div','agRow',el('span','agTime',time),desc)
  const details=el('details','agEvent')
  const summary=el('summary','agRow',...line.childNodes,icon('next'))
  const prep=button('Prep with Jarvis',()=>onPrep(event),'agPrep','brief')
  const actions=el('div','agActions',prep)
  actions.append(button('View project',()=>onProject(event.project)))
  details.append(summary,actions)
  details.dataset.event=day+'-'+event.id
  return details
 }
 function renderDay({date,events,deadlines},feed,range){
  const heading=el('h3','',fullDay(date))
  if(date===today)heading.append(el('span','','Today'))
  else if(date===add(today,1))heading.append(el('span','','Tomorrow'))
  const group=el('section','agDay',heading)
  for(const entry of events)group.append(eventRow(entry))
  if(deadlines.length){
   group.append(el('h4','','Deadlines'))
   for(const task of deadlines){
    const copy=el('span','agCopy',el('strong','',task.title))
    if(task.project_name)copy.append(el('span','',task.project_name))
    const row=button('',()=>onTask(task),'agRow agDue')
    row.dataset.task=task.id
    row.append(el('span','agTime','Due'),copy,icon('next'))
    group.append(row)
   }
  }
  if(!events.length&&!deadlines.length)group.append(empty(feed,false))
  return group
 }
 function empty(feed,list){
  let text=tasks?'No deadlines':'Deadlines unavailable'
  if(demo)text=tasks?'No events or deadlines':'No events · Deadlines unavailable'
  return el('p','agEmpty',text+(list?' in the next '+(view==='week'?7:30)+' days.':'.'))
 }
 function monthGrid(days,feed,range){
  const {start,end}=range
  const title=el('h3','',formatDate(start,{month:'long',year:'numeric'}))
  const prev=arrowButton('prev','Previous month',()=>choose(month(start,-1),'prev'))
  const next=arrowButton('next','Next month',()=>choose(end,'next'))
  prev.disabled=start<=month(today,-11)
  next.disabled=end>month(today,11)
  prev.dataset.nav='prev'
  next.dataset.nav='next'
  const jump=button('Today',()=>choose(today),'agJump')
  jump.setAttribute('aria-label','Jump to today')
  const bar=el('div','agMonthBar',title,jump,prev,next)
  const dates=el('div','agDates')
  dates.setAttribute('role','group')
  dates.setAttribute('aria-label',title.textContent)
  for(const letter of 'SMTWTFS'){
   const label=el('span','',letter)
   label.setAttribute('aria-hidden','true')
   dates.append(label)
  }
  for(let i=0;i<at(start).getUTCDay();i++)dates.append(el('span'))
  for(const {date,events,deadlines} of days.values()){
   const day=button(String(Number(date.slice(-2))),()=>choose(date),'agDate')
   day.dataset.date=date
   const label=[fullDay(date)]
   if(date===today)day.setAttribute('aria-current','date')
   day.setAttribute('aria-pressed',String(selected===date))
   day.tabIndex=selected===date?0:-1
   const marks=el('span','agMarks')
   if(events.length){label.push(count(events.length,'event'));marks.append(el('i','agMark'))}
   if(deadlines.length){label.push(count(deadlines.length,'deadline'));marks.append(el('i','agMark agDeadline'))}
   if(events.some(item=>item.event.conflict))label.push('overlap')
   day.setAttribute('aria-label',label.join(', '))
   day.append(marks)
   dates.append(day)
  }
  dates.addEventListener('keydown',e=>{
   const delta={ArrowLeft:-1,ArrowRight:1,ArrowDown:7,ArrowUp:-7}[e.key]
   if(!delta||!e.target.dataset.date)return
   e.preventDefault()
   choose(add(e.target.dataset.date,delta))
  })
  const legend=el('div','agLegend',el('span','',el('i','agMark agDeadline'),'Deadlines'))
  if(demo)legend.prepend(el('span','',el('i','agMark'),'Events'))
  const chosen=renderDay(days.get(selected),feed,range)
  if(!days.get(selected).events.length&&!days.get(selected).deadlines.length){
   const nextDay=[...days.values()].find(day=>day.date>selected&&(day.events.length||day.deadlines.length))
   if(nextDay){
    const jump=button('Next up · '+shortDay(nextDay.date),()=>choose(nextDay.date))
    jump.append(icon('arrow'))
    chosen.append(jump)
   }
  }
  const schedule=el('div','agSchedule',chosen)
  schedule.setAttribute('aria-live','polite')
  body.append(el('div','agMonth',el('div','agPicker',bar,dates,legend),schedule))
 }
 function choose(date,nav){
  if(month(date)<month(today,-11)||month(date)>month(today,11))return
  selected=date
  render()
  const active=body.querySelector('[aria-pressed=true]')
  const control=nav&&body.querySelector('[data-nav="'+nav+'"]:enabled')
  const target=control||active
  target.focus({preventScroll:true})
  if(nav)scroller.scrollTop=0
  else{
   const area=scroller.getBoundingClientRect()
   const schedule=body.querySelector('.agSchedule').getBoundingClientRect()
   const rect=active.getBoundingClientRect()
   // Reveal the start of day details on small phones, keeping the chosen date in view.
   if(schedule.top>area.bottom-130&&rect.top>=area.top)scroller.scrollTop+=Math.min(rect.top-area.top,schedule.top-area.bottom+130)
   if(rect.bottom>area.bottom||rect.top<area.top)active.scrollIntoView({block:'nearest'})
  }
 }
 function render(){
  if(page.hidden)return
  const isMonth=view==='month'
  const start=isMonth?month(selected):today
  const end=isMonth?month(selected,1):add(today,view==='30'?30:7)
  const days=calendarDays(feed,tasks,start,end)
  const range={start,end}
  // Keep focus and expanded actions stable during background refreshes.
  const expanded=new Set([...body.querySelectorAll('details[open]')].map(el=>el.dataset.event))
  const focused=page.contains(document.activeElement)?document.activeElement:page
  const ref=focused.closest('details')?.dataset.event
  const scroll=scroller.scrollTop
  for(const tab of controls.children)tab.setAttribute('aria-pressed',String(tab.dataset.view===view))
  status.replaceChildren()
  if(!loaded)status.append(el('span','','Loading calendar…'))
  else if(!tasks)status.append(el('span','agWarning','Deadlines unavailable.'),button('Try again',refresh))
  body.replaceChildren()
  if(isMonth)monthGrid(days,feed,range)
  else{
   const dates=shortDay(start)+' – '+shortDay(add(end,-1))
   const eventCount=new Set(),dueCount=new Set()
   const list=el('div','agList')
   for(const day of days.values()){
    if(!day.events.length&&!day.deadlines.length)continue
    day.events.forEach(entry=>eventCount.add(entry.event.id))
    day.deadlines.forEach(task=>dueCount.add(task.id))
    list.append(renderDay(day,feed,range))
   }
   const totals=[dates]
   if(eventCount.size)totals.push(count(eventCount.size,'event'))
   if(dueCount.size)totals.push(count(dueCount.size,'deadline'))
   body.append(el('p','agTotals',totals.join(' · ')),list)
   if(!list.childElementCount)body.append(empty(feed,true),button('See month',()=>onNavigate('month')))
  }
  period.textContent=(demo?'Sample events':'Task deadlines')+(zone?' · '+zone.replaceAll('_',' '):'')
  for(const item of body.querySelectorAll('details')){
   if(expanded.has(item.dataset.event))item.open=true
   if(ref===item.dataset.event){
    const action=focused.matches('a')?[...item.querySelectorAll('a')].find(a=>a.href===focused.href):null
    const target=action||item.querySelector(focused.matches('button')?'button':'summary')
    target.focus({preventScroll:true})
   }
  }
  if(focused.dataset.task)body.querySelector('[data-task="'+CSS.escape(focused.dataset.task)+'"]')?.focus({preventScroll:true})
  if(focused.dataset.date)body.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
  if(focused.dataset.nav)body.querySelector('[data-nav="'+focused.dataset.nav+'"]')?.focus({preventScroll:true})
  scroller.scrollTop=scroll
 }
 function update(value){
  const next=value?.planning_date||today
  if(next!==today&&selected===today)selected=next
  today=next
  loaded=true
  tasks=value?.tasks||null
  feed={events:demo?sampleEvents(today):[]}
  zone=demo?Intl.DateTimeFormat().resolvedOptions().timeZone:value?.timezone
  paintHome();render()
  return feed.events
 }
 function open(mode='week'){
  const previous=view
  view=['week','30','month'].includes(mode)?mode:'week'
  render()
  if(previous!==view)scroller.scrollTop=0
 }
 paintHome()
 return {open,update}
}
