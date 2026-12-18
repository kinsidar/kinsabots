// Alerts in the static preview never request OS permissions or access a provider.
// Local desktop notifications require an explicit click and an active workspace.
export function mountAlerts({demo,openLibrary,goCalendar,refresh}){
 const $=id=>document.getElementById(id)
 const panel=$('alertsPanel'),open=$('openAlerts'),test=$('testNotification')
 const options=[...panel.querySelectorAll('input')]
 const status=$('alertsStatus'),key='kinsabots-community-alerts-v1'
 const supported=!demo&&window.isSecureContext&&typeof window.Notification==='function'&&typeof Notification.requestPermission==='function'
 let previous=new Set(),items=[],seen='',started=false,enabled=false,offline=false
 function restore(){
  if(demo)return
  try{
   const stored=JSON.parse(localStorage.getItem(key))
   enabled=stored?.enabled===true&&supported&&Notification.permission==='granted'&&Array.isArray(stored.categories)
   for(const input of options)input.checked=!Array.isArray(stored?.categories)||stored.categories.includes(input.value)
  }catch{enabled=false}
 }
 restore()
 if(!demo)window.addEventListener('storage',event=>{
  if(event.key!==null&&event.key!==key)return
  restore()
  status.textContent=''
  paint()
 })
 function save(){
  if(demo)return
  const categories=options.filter(input=>input.checked).map(input=>input.value)
  try{localStorage.setItem(key,JSON.stringify({enabled,categories}))}
  catch{enabled=false;status.textContent='Couldn’t save the settings. Desktop alerts are off in this tab.'}
 }
 function selected(){
  const categories=new Set(options.filter(input=>input.checked).map(input=>input.value))
  // If one task has both a review and a deadline, show its first enabled reason.
  const seen=new Set()
  return items.filter(item=>{
   if(!categories.has(item.category)||seen.has(item.routeKey))return false
   if(item.routeKey)seen.add(item.routeKey)
   return true
  })
 }
 function follow(item){
  if(panel.open)panel.close()
  if(item.route==='calendar')goCalendar('week')
  else openLibrary(item.route)
 }
 function paint(){
  const list=$('alertsList')
  const focused=document.activeElement?.dataset.alertKey
  const offset=list.scrollTop
  list.replaceChildren()
  const current=selected()
  $('alertCount').textContent=current.length||''
  if(panel.open)seen=current.map(entry=>entry.key).join(',')
  $('alertsDot').hidden=!current.length||current.map(entry=>entry.key).join(',')===seen
  if(!current.length)list.textContent=offline?'Notifications are unavailable. Refresh your day to retry.':'You’re all caught up.'
  for(const item of current){
   const row=document.createElement('button'),note=document.createElement('small')
   row.className='digestRow'
   row.dataset.alertKey=item.key
   row.textContent=item.title
   note.textContent=item.label
   row.append(note)
   row.onclick=()=>follow(item)
   list.append(row)
   if(focused===item.key)row.focus({preventScroll:true})
  }
  list.scrollTop=offset
  $('alertsMode').textContent=demo?'Sample notifications only. No device permission needed.':
   supported?'Show private alerts while viewing this page. Task names stay inside Kinsabots.':
   'Your browser supports the in-app list only.'
  test.textContent=demo?'Preview alert':enabled?'Disable desktop alerts':'Enable desktop alerts'
  test.hidden=!demo&&!supported
  if(!demo&&!enabled&&supported&&Notification.permission==='denied')status.textContent='Allow notifications in your browser settings to enable desktop alerts.'
 }
 function notify(item){
  if(!enabled||!supported)return
  restore()
  if(!enabled||item.category!=='test'&&!options.some(input=>input.checked&&input.value===item.category))return
  try{
   const alert=new Notification('Kinsabots',{body:item.label,tag:'kinsabots-'+item.category})
   alert.onclick=()=>{window.focus();follow(item);alert.close()}
  }catch{
   enabled=false
   status.textContent='Desktop alerts are unavailable here. Check your notifications inside Kinsabots.'
   save()
  }
 }
 open.onclick=()=>{panel.showModal();paint();refresh()}
 panel.querySelector('.close').onclick=()=>panel.close()
 for(const input of options)input.onchange=()=>{status.textContent='';save();paint()}
 test.onclick=async()=>{
  if(demo){
   const next=selected()[0]
   status.textContent=next?'Preview · Kinsabots · '+next.label:'There are no matching alerts to preview.'
   status.scrollIntoView({block:'nearest'})
   return
  }
  if(enabled){
   enabled=false
   status.textContent='Desktop alerts off.'
  }else{
   test.disabled=true
   try{enabled=await Notification.requestPermission()==='granted'}catch{enabled=false}
   test.disabled=false
   status.textContent=enabled?'Desktop alerts on.':'Allow notifications in your browser to enable alerts.'
  }
  save()
  if(enabled)notify({category:'test',label:'Desktop alerts on.',route:'calendar'})
  paint();status.scrollIntoView({block:'nearest'})
 }
 function update(value){
  offline=!value
  if(!value){items=[];paint();return}
  const {review,events,due,completed}=value,now=Date.now()
  const upcoming=events.find(e=>Date.parse(e.start)>now)
  const rows=review.map(t=>({...t,routeKey:t.id,key:'r'+t.id+t.label,category:'decisions'}))
  if(upcoming)rows.push({
   key:'e'+upcoming.id,category:'calendar',route:'calendar',title:upcoming.title,
   label:'Up next · '+new Date(upcoming.start).toLocaleString(undefined,{weekday:'short',hour:'numeric',minute:'2-digit'})
  })
  for(const task of due)rows.push({
   routeKey:task.id,key:'d'+task.id+task.due+task.overdue,category:'calendar',route:'task/'+task.id,title:task.title,
   label:task.overdue?'Overdue':'Due today'})
  for(const task of completed)rows.push({
   key:'c'+task.id+task.completed,category:'completed',route:'task/'+task.id,
   title:task.title,label:'Important task completed'})
  items=rows
  // Ignore historical work on open, and at most one new item of each kind per refresh.
  if(started&&enabled){
   const sent=new Set()
   for(const item of selected()){
    if(previous.has(item.key)||sent.has(item.category))continue
    notify(item)
    sent.add(item.category)
   }
  }
  started=true;previous=new Set(rows.map(r=>r.key));paint()
 }
 return {update}
}
