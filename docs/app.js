'use strict'
const embeddedLibrary=location.pathname.endsWith('/library.html')&&window.parent!==window
if(embeddedLibrary)document.documentElement.classList.add('embeddedLibrary')
function libraryMessage(type,extra={}){if(embeddedLibrary)window.parent.postMessage({type,...extra},location.origin)}
function validLibraryRoute(route){
 if(typeof route!=='string'||route.length>1800)return false
 if(/^skills(?:\?tab=(?:skills|goals|routines))?$/.test(route))return true
 if(/^brief\/[A-Za-z0-9_-]{1,60}\?(?:goal|decision)=[a-f0-9]{24}$/.test(route))return true
 const parts=route.split('?');if(parts.length>2)return false
 if(parts[1]){const params=new URLSearchParams(parts[1]);if(!['memory','memory-source','tasks','search'].includes(parts[0].split('/')[0])||[...params].some(([k,v])=>!['q','source','page','raw','project','status','kind'].includes(k)||v.length>300))return false;route=parts[0]}
 if(typeof route==='string'&&route.startsWith('memory-source/')){try{const id=decodeURIComponent(route.slice(14));return id.length<=500&&!/[\x00-\x1f\\]/.test(id)&&(/^(?:memory:[A-Za-z0-9_-]{1,64}|vault:(?:People|Projects|Areas|References|Ideas|Meetings)\/.+\.[mM][dD])$/.test(id))&&!/(?:^|\/)\.\.(?:\/|$)/.test(id)}catch{return false}}
 if(typeof route!=='string'||!/^(?:(?:project|memory|search|history|agents|tasks|t3|hub|home|reviews)|(?:task|review|daily)\/[a-f0-9]{24}|sources\/tax|source\/[A-Za-z0-9_%.-]{1,540}|(?:brief|chat|thread|list)\/[A-Za-z0-9_%.-]{1,180}|topic\/(?:music|code|health|work|culture|finance)(?:\/[a-f0-9]{32})?)$/.test(route))return false
 try{const key=route.split('/')[1];return key===undefined||/^[A-Za-z0-9._:-]+$/.test(decodeURIComponent(key))}catch{return false}
}
const $=x=>document.querySelector(x), main=$('#main'), modal=$('#modal')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const svg={
main:'M21 11.5a9 9 0 0 1-9 9c-1 0-2-.2-3-.5l-6 1 1.3-5A9 9 0 1 1 21 11.5Z M8 11h.3m3.6 0h.3m3.6 0h.3',
home:'M3 10 12 3 21 10v10H3Z M9 20v-6h6v6',
project:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z',
memory:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
music:'M9 17V6l11-3v12M9 17a3.3 2.8 0 1 1-6.6 0 3.3 2.8 0 1 1 6.6 0M20 15a3.3 2.8 0 1 1-6.6 0 3.3 2.8 0 1 1 6.6 0',
code:'M7 6 1.5 12 7 18m10-12 5.5 6L17 18M14 4l-4 16',
work:'M8 7V4h8v3M3 7h18v13H3ZM3 11q9 5 18 0M12 12v3',
culture:'M12 1q1 10 10 11-9 1-10 11-1-10-10-11Q11 11 12 1ZM19 2v5m-2.5-2.5h5',
health:'M2 11h5l2-5 4 12 3-7h6M3 6q4-6 9-1 6-5 9 1M4 15l8 7 8-7',
finance:'M3 20h18M5 16v-4m7 4V8m7 8V4',
hub:'M2 4h20v13H2zM8 21h8m-4-4v4',
agents:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
tasks:'M9 5h12M9 12h12M9 19h12M2 5l1 1 2-3M2 12l1 1 2-3M2 19l1 1 2-3',
t3:'M3 5h18v14H3zM6.5 9l3 3-3 3M13 15h4',
plus:'M12 5v14M5 12h14',next:'M5 12h14M13 6l6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',
send:'M12 20V4m-7 7 7-7 7 7',stop:'M6 6h12v12H6z',close:'M6 6l12 12M18 6 6 18',
search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
mic:'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 11a7 7 0 0 0 14 0M12 18v4',
sound:'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6m3-9q6 6 0 12',
copy:'M9 8h11v13H9ZM15 5V3H4v13h2',save:'M6 4h12v17l-6-4-6 4z',check:'M4 12l5 5 11-11',
list:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',dots:'M5 12h1m6 0h1m6 0h1',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
arrow:'M6 18 18 6M7 6h11v11',menu:'M4 6h16M4 12h16M4 18h16',edit:'M4 16 17 3l4 4L8 20H4zM14 6l4 4',
studio:'M3 9v6M7.5 5v14M12 2v20M16.5 7v10M21 10v4',food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 3v18m0-18q-6 4-5 11h5',kinsabots:'M5 3v18M19 3 10 12l9 9M5 12h5'}
const icon=(name,size=19)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${svg[name]||svg.project}"/></svg>`
const topics=['main','music','code','health','work','culture','finance']
const title=s=>s? s[0].toUpperCase()+s.slice(1):''
const stamp=t=>new Date(typeof t==='number'?t*1000:t).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const nameFor=id=>topics.includes(id)?title(id):state.projects.find(p=>p.id===id)?.name||'Shared'
const badge=(id,n=19)=>`<span class="badge ${esc(id)}">${icon(id,n)}</span>`
const opt=(v,label,x)=>`<option value="${esc(v)}" ${v===x?'selected':''}>${esc(label)}</option>`
const btn=(a,t,i='',k='',id='')=>`<button type="button" data-act="${a}" data-id="${esc(id)}" class="${k}">${i?icon(i,17):''}${esc(t)}</button>`
const mini=(a,i,t,id='')=>`<button type="button" class="mini" data-act="${a}" data-id="${esc(id)}" aria-label="${esc(t)}" title="${esc(t)}">${icon(i)}</button>`
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
let expiryTimer, permissionStep
let state,chat,view,key,toastTimer,epoch=0,online=false,draft='',topic='main',route='codex',project='',selected=null,options={},works=[],challenge=null,sending=false
const drafts=new Map()
const macDrafts=new Map()
const macActivity=()=>state.activity.find(x=>x.route==='computer')
const liveTurn=t=>['pending','running','stopping'].includes(t.status)
let macPending=null,macStarting=false,macDeciding=false,lastDecision='',serverOffset=0
// Drafts and unsubmitted images are private to this browser, persisted across reloads.
let attachmentDraft=[],sourceTurnForDraft='',messageRequest='',deviceState=[],imageAdding=false,sendingPath=''
const imageUploads=new Map()
let preferredRoute='codex'
try{preferredRoute=localStorage.getItem('kinsabots.route')==='jarvis'?'jarvis':'codex'}catch{}
let draftDatabase=null,draftStorageFailed=false
const imageFiles=new Map()
function storageError(){if(!draftStorageFailed){draftStorageFailed=true;notify('Draft storage is unavailable in this browser. Keep this window open until you send.')}}
const draftReady=new Promise(resolve=>{
 if(window.demoCall){resolve();return}
 try{
  const req=indexedDB.open('kinsabots-community-drafts',1)
  req.onupgradeneeded=()=>{req.result.createObjectStore('drafts');req.result.createObjectStore('images')}
  req.onerror=()=>{storageError();resolve()}
  req.onsuccess=()=>{
   draftDatabase=req.result
   const tx=draftDatabase.transaction(['drafts','images'],'readonly')
   const a=tx.objectStore('drafts').openCursor(),b=tx.objectStore('images').openCursor()
   a.onsuccess=()=>{const c=a.result;if(c){drafts.set(c.key,c.value);c.continue()}}
   b.onsuccess=()=>{const c=b.result;if(c){imageFiles.set(c.key,c.value);c.continue()}}
   tx.oncomplete=()=>resolve();tx.onerror=()=>{storageError();resolve()}
  }
 }catch{storageError();resolve()}
})
function writeLocal(store,key,value,remove=false){
 if(!draftDatabase)return
 try{const tx=draftDatabase.transaction(store,'readwrite');tx.onerror=storageError
  const bucket=tx.objectStore(store);if(remove)bucket.delete(key);else bucket.put(value,key)
 }catch{storageError()}
}
function setDraft(path,value){drafts.set(path,value);writeLocal('drafts',path,value)}
function deleteDraft(path){
 const d=drafts.get(path)
 for(const a of d?.attachments||[]){imageFiles.delete(a.id);writeLocal('images',a.id,null,true)}
 drafts.delete(path);writeLocal('drafts',path,null,true)
}
function attachmentPreviews(){
 return attachmentDraft.length?`<div class="attachmentTray">${attachmentDraft.map(a=>`<div class="attachmentTile">
 <img src="${esc(imageFiles.get(a.id)||a.url||'')}" alt="${esc(a.name)}"><div><b>${esc(a.name)}</b><small>${esc(a.error||({uploaded:'Ready to send',uploading:'Uploading…'})[a.status]||'Ready to upload')}</small>
 ${a.status==='error'?btn('retryImage','Retry upload','','text',a.id):''}${mini('removeImage','close','Remove '+a.name,a.id)}</div></div>`).join('')}</div>`:''
}
function renderAttachmentDrafts(){
 if($('#attachmentDrafts'))$('#attachmentDrafts').innerHTML=attachmentPreviews()
 if($('#scope'))$('#scope').innerHTML=hint()
}
async function addImages(files){
 if((sending&&sendingPath===location.hash)||imageAdding)throw Error('Wait until the current image or message has finished.')
 if(!$('#prompt'))throw Error('Open a conversation to attach an image.')
 const path=location.hash,items=Array.from(files)
 if(attachmentDraft.length+items.length>4)throw Error('Attach up to 4 images per message.')
 for(const f of items){
  if(!['image/png','image/jpeg'].includes(f.type))throw Error('Choose PNG or JPEG images.')
  if(f.size>8388608||!f.size)throw Error('Each image must be between 1 byte and 8 MiB.')
 }
 imageAdding=true
 try{
 rememberDraft()
 const current=drafts.get(path)
 for(const f of items){
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read this image. Try selecting it again.'));r.readAsDataURL(f)})
  const id=uid(),a={id,name:f.name||'Screenshot.png',mime:f.type,size:f.size,status:'pending'}
  imageFiles.set(id,data);writeLocal('images',id,data)
  current.attachments.push(a);setDraft(path,current)
 }
 if(path===location.hash){attachmentDraft=current.attachments;messageRequest=uid();rememberDraft();renderAttachmentDrafts()}
 }finally{imageAdding=false}
}
function uploadDraftImages(path){
 if(imageUploads.has(path))return imageUploads.get(path)
 const job=performImageUpload(path).finally(()=>imageUploads.delete(path));imageUploads.set(path,job);return job
}
async function performImageUpload(path){
 const d=drafts.get(path),list=d?.attachments||[]
 for(const a of list){
  if(a.status==='uploaded')continue
  a.status='uploading';a.error='';if(drafts.get(path)===d)setDraft(path,d);if(path===location.hash)renderAttachmentDrafts()
  try{
   const data=imageFiles.get(a.id)
   if(!data)throw Error('This local image is unavailable. Remove it and select it again.')
   const result=await api('attachment',{action:'upload',id:a.id,name:a.name,mime:a.mime,data:data.slice(data.indexOf(',')+1)})
   a.status='uploaded';a.url=result.url
  }catch(e){a.status='error';a.error=e.message;throw e}
  finally{if(drafts.get(path)===d)setDraft(path,d);if(path===location.hash)renderAttachmentDrafts()}
 }
 return list.map(a=>a.id)
}
function sentAttachments(t){
 return (t.attachments||[]).length?`<div class="sentImages">${t.attachments.map(a=>a.deleted?`<small>Image deleted · ${esc(a.name)}</small>`:`<button type="button" data-act="viewImage" data-id="${esc(a.id)}"><img src="${esc(a.url)}" alt="${esc(a.name)}" loading="lazy"><span>${esc(a.name)}</span></button>`).join('')}</div>`:''
}
function sourceReference(r){
 return `<div class="sourceRef"><b>${esc(r.label||r.kind||'Source')}</b><small>${r.updated?esc(stamp(r.updated))+' · ':''}${r.rev?'Revision '+esc(r.rev):''}</small>${r.excerpt?`<p>${esc(r.excerpt)}</p>`:''}${r.chat?`<a href="#chat/${encodeURIComponent(r.chat)}">Inspect source conversation ${icon('next',14)}</a>`:''}${r.thread?`<a href="#thread/${encodeURIComponent(r.thread)}">Inspect T3 review ${icon('next',14)}</a>`:''}${r.project?`<a href="#brief/${encodeURIComponent(r.project)}">Inspect project brief ${icon('next',14)}</a>`:''}${r.mid?btn('inspectMemory','Inspect memory','','text',r.mid):''}</div>`
}
function deviceCards(){
 const devices=Array.isArray(deviceState)?deviceState:[]
 return `<div class="deviceCards">${devices.map(d=>`<article class="note"><div class="row spread"><h2>${esc(d.name)}</h2><span class="tag ${esc(d.state)}">${esc(d.state)}</span></div><p>${esc(d.detail)}</p><small>${d.checked_at?'Checked '+esc(stamp(d.checked_at)):''}${d.observed_at?' · Evidence from '+esc(stamp(d.observed_at)):''}</small>${(d.unknown||[]).map(x=>`<p class="muted">${esc(x)}</p>`).join('')}</article>`).join('')||'<p class="muted">Device status is unavailable. Try refreshing.</p>'}</div>`
}
function showPreferences(){
 showDialog('Assistant preferences',`<p>Codex handles conversation and images. Jarvis can use the broader OpenClaw workspace and asks for review before each message.</p>${select('Assistant for this conversation','assistantPreference',opt('codex','Codex',route)+opt('jarvis','Jarvis',route))}<label class="macScreens"><input type="checkbox" id="defaultAssistant"><span>Use for new conversations on this device</span></label>${actionbar('savePreferences','Save preferences')}`)
}
function showContextMenu(){
 showDialog('Add to this conversation',`${btn('pickImage','Add images','plus','pill')}${btn('chooseProject','Project context','project','pill')}${btn('mac','Mac task','hub','pill')}<p class="muted">PNG or JPEG · Up to 4 images, 8 MiB each. Unsent images stay on this device until you send.</p>`)
}
function deviceWarning(suggestion){
 dismissMacOffer()
 $('#compose').insertAdjacentHTML('beforeend',`<section id="macOffer" aria-live="polite"><div class="row spread"><h3>Check the destination</h3>${mini('dismissDestination','close','Keep draft')}</div><p>${esc(suggestion.detail||'Name the computer you want to use.')}</p><small>No Mac task started. Edit your message to choose a supported destination.</small></section>`)
}

const navItems=[['home','Main'],['project','Projects'],['history','Conversations'],['memory','Knowledge'],['tasks','Tasks'],['agents','Agents'],['hub','Devices']]
function notify(msg){
 const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,5400)
}
async function api(path,body={},signal){
 let r
 try{r=await window.workspaceRequest('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Kinsabots':'1'},body:JSON.stringify(body),cache:'no-store',signal})}
 catch{online=false;statusLine();throw Error(signal?.aborted?'The OpenClaw hub took too long to reply. Check the hub before retrying.':'Lost contact with the OpenClaw hub. Check Tailscale and whether the hub is awake. No automatic retry.')}
 const d=await r.json().catch(()=>({error:'Unable to verify access. Open the private Tailscale address.'}))
 if(!r.ok||d.error){const error=Error(d.error||'Please reconnect.');error.status=r.status;throw error}
 online=true;statusLine();return d
}
function statusLine(){document.querySelectorAll('.live').forEach(x=>{x.classList.toggle('off',!online);x.textContent=online?'Hub online':'Offline'})}
function showDialog(name,content){
 clearInterval(expiryTimer)
 modal.innerHTML=`<section class="panel"><div class="row spread"><h2 id="workspaceDialogTitle">${esc(name)}</h2>${mini('close','close','Close')}</div>${content}</section>`
 modal.setAttribute('aria-labelledby','workspaceDialogTitle')
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function close(){modal.close()}
function fail(e){notify(e.message||String(e))}
let embeddedVisible=!embeddedLibrary
let routedLocation=location.href
function go(p,scroll=true,fromParent=false){
 if(!fromParent&&p.startsWith('memory-source/')&&['search','memory'].includes(view))memoryLibraryUI.rememberOrigin(location.hash.slice(1),p)
 if(embeddedLibrary&&(p==='home'||p==='topic/main')){libraryMessage('kinsabots:main');return}
 if(modal.open)close()
 const hash='#'+p
 if(location.hash!==hash)history[embeddedLibrary?'replaceState':'pushState'](null,'',hash)
 routedLocation=location.href
 return load(scroll)
}
function routeFromHistory(){
 // A traversal can emit both popstate and hashchange for the same destination.
 if(location.href===routedLocation)return
 routedLocation=location.href
 load()
}
function routeSection(v=view){return ['memory','memory-source','reviews','review','daily','sources','source'].includes(v)?'memory':['project','brief'].includes(v)?'project':['tasks','task'].includes(v)?'tasks':['history','chat','topic','thread','t3'].includes(v)?'history':v}
function routeTitle(){return ({home:'Main',skills:'Skills & routines',agents:'Agents',memory:'Knowledge',search:'Search workspace','memory-source':'Source',reviews:'Knowledge reviews',review:'Review proposal',daily:'Review captured source',sources:'Tax documents',source:'Tax source',project:'Projects',brief:state.projects.find(p=>p.id===key)?.name,history:'Conversations',chat:chat?.title,task:'Task',tasks:'Tasks',hub:'Connections & devices',topic:title(topic),t3:'T3 Code',thread:'Coding activity',list:'Groceries'})[view]||'Kinsabots'}
const nav=(x,label)=>`<a class="nav ${routeSection()===x?'current':''}" ${routeSection()===x?'aria-current="page"':''} href="#${x}">${icon(x)}<span>${label}</span></a>`
function chrome(){
 const task=macActivity()
 const mark=`<a class="brand" href="#home"><img src="./icon.svg" width="38" height="38" alt="">Kinsabots</a>`
 const reviewsCount=state.knowledgeReviews?.count||0
 const links=navItems.map(x=>nav(x[0],x[1]+(x[0]==='reviews'&&reviewsCount?' · '+reviewsCount:''))).join('')
 $('#sidebar').innerHTML=mark+`<nav>${links}</nav>
 <div class="label">Specialists</div>${topics.slice(1).map(x=>`<a href="#topic/${x}" class="nav ${topic===x&&['topic','chat'].includes(view)?'current':''}">${badge(x,16)}${title(x)}</a>`).join('')}
 <div class="push"></div><a class="hubline" href="#hub">${icon('hub',20)}<span>OpenClaw hub<small class="live">Hub online</small></span></a>`
 $('#phone').innerHTML=links
 $('#header').innerHTML=`<div class="row"><a class="mobilemark" href="#home"><img src="./icon.svg" alt="Kinsabots" width="32" height="32"></a><span class="crumb">${esc(({chat:chat?.title,topic:title(topic),brief:nameFor(key),history:'Conversations',list:'Groceries',thread:'Coding activity',task:'Task', 'memory-source':'Memory source',review:'Knowledge review',daily:'Daily source review',sources:'Tax documents',source:'Original source'})[view]||navItems.find(i=>i[0]===view)?.[1]||'Main')}</span></div>
 <div class="row">${btn('reviews',reviewsCount?'Review '+reviewsCount:'Reviews','check','pill')}${task?btn('chat',task.needsApproval?'Review step':'Mac task','hub',task.needsApproval?'pill approvalLink':'pill',task.chat):state.activity.length?btn('history',state.activity.length+' active','clock','pill'):''}${mini('history','clock','Conversations')}${mini('search','search','Search workspace')}<a class="avatar" href="#hub" aria-label="Open devices">K</a></div>`
 statusLine()
}
function heading(k,h,button=''){return `<div class="heading"><div><div class="eyebrow">${esc(k)}</div><h1 tabindex="-1">${esc(h)}</h1></div>${button}</div>`}
function row(a,id,k,h,sub='',after=''){
 return `<button type="button" data-act="${a}" data-id="${esc(id)}" class="item">${badge(k)}<span class="fill"><b>${esc(h)}</b><small>${esc(sub)}</small></span>${after||icon('next',17)}</button>`
}
function recent(chats,limit=6){
 return `<div class="rows">${chats.slice(0,limit).map(x=>{
  const task=state.activity.find(a=>a.chat===x.id)
  return row('chat',x.id,x.topic,x.title,[x.project&&nameFor(x.project),stamp(x.updated)].filter(Boolean).join(' · '),task?.needsApproval?'<span class="tag approval">Review step</span>':task?'<span class="tag">Working</span>':'')
 }).join('')||'<p class="empty">Your conversations will appear here.</p>'}</div>`
}
let specialistContinuation=''
const prompts={main:'What would you like to do?',music:'What would you like to hear or make?',code:'What are we building or debugging?',health:'Plan a meal, a trip to the store or a workout…',finance:'What are you trying to reconcile?',work:'Draft a reply or think through a decision…',culture:'What are you in the mood for?'}
function composer(){
 if(embeddedLibrary&&(topic==='main'||(view==='chat'&&specialistContinuation!==chat?.id)))return `<div class="note"><p>Keep the conversation going in Main, or explicitly continue this specialist conversation.</p>${btn('mobileMain','Open Main','main','solid')}${topic!=='main'&&chat?btn('specialistContinue','Continue specialist chat',topic,'pill',chat.id):''}</div>`
 const active=chat?.turns.find(t=>['running','pending','stopping'].includes(t.status))
 return `<form id="compose" class="compose">
 <textarea id="prompt" aria-label="Your message" rows="2" maxlength="16000" placeholder="${esc(chat?'Ask a follow-up…':prompts[topic])}">${esc(draft)}</textarea>
 <div id="attachmentDrafts">${attachmentPreviews()}</div>
 ${sourceTurnForDraft?`<div class="contextChip">${icon('next',15)} Continuing from a specialist ${btn('clearSource','Remove','','text')}</div>`:''}
 <div class="bar">
 ${mini('addContext','plus','Add project, image or Mac task')}
 ${project?`<span class="contextChip">${icon('project',15)}${esc(nameFor(project))}${chat?'':mini('clearProject','close','Remove project')}</span>`:''}
 <div class="push"></div>${mini('preferences','dots','Assistant preferences')}${mini('mic','mic','Dictate a message')}
 ${active?mini('stop','stop','Stop request',active.id):`<button type="submit" class="send" aria-label="Send">${icon('send',20)}</button>`}
 </div><input id="imagePicker" type="file" accept="image/png,image/jpeg" multiple hidden></form><div id="scope" class="scope">${hint()}</div>`
}
function hint(){
 if(route==='jarvis')return 'Jarvis uses the OpenClaw workspace and personal tools. Review before sending.'
 if(attachmentDraft.length)return 'PNG or JPEG · Up to 4 images, 8 MiB each · Codex reads images.'
 if(chat&&chat.turns.length&&(chat.turns.at(-1).topic!==topic||chat.turns.at(-1).route!==route))return 'Only matching topic and assistant history is reused. Add anything else you want to share.'
 return topic==='main'?'Ask here. Relevant project context stays with this conversation.':title(topic)+' · Your focused conversation.'
}
function needsAttention(){
 const waiting=state.reviewsWaiting||[]
 const backup=state.backup
 const offline=state.probes.find(x=>['search','vault'].includes(x.key)&&x.status==='unavailable')
 const late=!backup||Date.now()-Date.parse(backup.at)>86400000
 const issues=waiting.map(x=>row('thread',x.id,'t3',x.title,x.status==='approval'?'Review permission in T3':'T3 needs an answer'))
 if(late||offline)issues.push(row('hub','','hub',offline?'Check memory search':'Check your backup',offline?.detail||'The latest verified copy is more than one day old.'))
 return macAttention()+(issues.length?`<div class="sub"><h2>Needs you</h2></div><div class="rows">${issues.join('')}</div>`:'')
}
function macAttention(){
 const task=macActivity()
 if(!task)return ''
 const text=state.chats.find(c=>c.id===task.chat)?.title||'Open task'
 return `<div id="macAttention">${row('chat',task.chat,'hub',task.needsApproval?'Mac task needs your approval':'Working on the OpenClaw hub',text,task.needsApproval?'<span class="tag approval">Review step</span>':'<span class="tag running">View task</span>')}</div>`
}
function home(){
 const hour=new Date().getHours(),part=hour<12?'morning':hour<18?'afternoon':'evening'
 const date=new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})
 const chief=state.chiefOfStaff
 const phoneApp=/iPhone|iPad|Android|Mobile/i.test(navigator.userAgent)&&location.port==='8474'&&/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(location.hostname)
 const ongoing=chief?(phoneApp?`<section class="note"><h2>Your mobile Kinsabots app</h2><p>Jarvis, Projects and Memory now share one app. Open it in Safari and add it to your Home Screen.</p><a class="solid" href="https://${esc(location.hostname)}:8444/">Open Kinsabots mobile ${icon('next',16)}</a></section>`:`<section class="note"><h2>Your ongoing Main conversation</h2><p>Talk with Jarvis, pick up unfinished work and ask what needs you. Task updates and follow-ups stay in OpenClaw.</p><a class="solid" href="${esc(chief.url)}" target="_blank" rel="noopener noreferrer">Open Main chat ${icon('arrow',16)}</a><p class="muted">${esc(chief.detail)}</p></section>`):''
 return `${ongoing}<section class="hero"><div class="today"><span class="live">Hub online</span><span>${esc(date)}</span></div><h1>${chief?'Kinsabots conversations':`Good ${part}, User<span>.</span>`}</h1>
 ${composer()}</section>
 <nav class="topicbar" aria-label="Specialists">${topics.slice(1).map(t=>`<a href="#topic/${t}">${badge(t,18)}${title(t)}</a>`).join('')}</nav>
 ${needsAttention()}
 <div class="sub"><h2>Pick up where you left off</h2><a href="#project">Projects ${icon('next',15)}</a></div>
 <div class="cards">${state.projects.slice(0,3).map(p=>card(p)).join('')}</div>
 <div class="sub"><h2>Recent chats</h2><a href="#history">View all ${icon('next',15)}</a></div>${recent(state.chats.filter(x=>!x.archived),4)}`
}
function card(p){
 const chats=state.chats.filter(x=>!x.archived&&x.project===p.id)
 const theme=({launch:'kinsabots',trip:'food',studio:'studio'})[p.id]||'custom'
 return `<a class="card ${theme}" href="#brief/${p.id}"><div class="row spread">${icon(theme,25)}${icon('arrow',17)}</div><h3>${esc(p.name)}</h3><div>${esc(chats.length?chats.length+' chat'+(chats.length===1?'':'s'):'Open brief')}</div></a>`
}
function specialty(){
 const c=state.chats.filter(x=>!x.archived&&x.topic===topic)
 return heading(topic==='main'?'New chat':'Specialist',title(topic),badge(topic,22))+`<p class="lead">${esc(state.roles[topic].split('. ')[0])}.</p>${composer()}<div class="quick">${btn('role','Role & memory','memory','pill',topic)}${topic==='health'?btn('groceries','Shopping lists','list','pill'):''}${topic==='code'?btn('t3','T3 Code','t3','pill'):''}${btn('mac','Mac task','hub','pill')}</div><div class="sub"><h2>Conversations</h2></div>${recent(c,25)}`
}
// Grouping is a display preference. Only individual tasks and plans have deadlines.
let projectWeek=null
const projectDemo=document.documentElement.dataset.mode==='demo'
const projectTypes=[['project','Longer project','Longer projects'],['area','Ongoing area','Ongoing areas'],['','Unsorted','Unsorted']]
function readProjectTypes(){
 const sample=projectDemo?{launch:'project',trip:'project',studio:'area',...window.demoRead().projectTypes}:null
 return id=>{
  try{
   const value=sample?sample[id]:localStorage.getItem('kinsabots.projectType.'+id)
   return projectTypes.some(([type])=>type===value)?value:''
  }catch{return ''}
 }
}
function projectTypeControl(id){
 const current=readProjectTypes()(id)
 return `<div class="projectType"><div><label for="projectType">Project type</label>
 <small id="projectTypeHint">Groups this brief in Projects. Saved only in this ${projectDemo?'demo tab':'browser'}.</small></div>
 <select id="projectType" aria-describedby="projectTypeHint">${projectTypes.map(([v,label])=>opt(v,label,current)).join('')}</select></div>`
}
main.addEventListener('change',event=>{
 const select=event.target
 if(view!=='brief'||select.id!=='projectType'||!projectTypes.some(([type])=>type===select.value))return
 try{
  if(projectDemo){
   const db=window.demoRead()
   db.projectTypes={...db.projectTypes,[key]:select.value}
   window.demoWrite(db)
  }else if(select.value)localStorage.setItem('kinsabots.projectType.'+key,select.value)
  else localStorage.removeItem('kinsabots.projectType.'+key)
 }catch{
  select.value=readProjectTypes()(key)
  notify('Couldn’t save the project type in this browser.')
 }
})
function projectIndex(){
 const typeFor=readProjectTypes()
 const projects=new Map(state.projects.map(p=>[p.id,{...p,type:typeFor(p.id),counts:{}}]))
 const week=[]
 if(projectWeek){
  const {planning_date,tasks,goals,questions}=projectWeek
  const start=Date.parse(planning_date)
  for(const [kind,items] of [['task',tasks],['goal',goals.filter(g=>g.kind==='goal')],['decision',questions]]){
   for(const item of items){
    const p=projects.get(item.project)
    if(!p)continue
    p.counts[kind]=(p.counts[kind]||0)+1
    // Both dates are calendar days supplied by the workspace. Ignore device offsets and DST.
    const day=(Date.parse(item.due)-start)/86400000
    if(day>=0&&day<7)week.push({item,kind,p,day})
   }
  }
 }
 const due=week.sort((a,b)=>a.day-b.day).map(({item,kind,p,day})=>{
  const link=kind==='task'?'task/'+item.id:'brief/'+p.id+'?'+kind+'='+item.id
  const date=day===0?'Today':day===1?'Tomorrow':planningUI.day(item.due)
  return `<a class="projectDeadline" href="#${esc(link)}"><time datetime="${esc(item.due)}">${esc(date)}</time>
   <span><strong>${esc(item.title)}</strong><small>${esc(p.name)} · ${title(kind)}</small></span>${icon('next',16)}</a>`
 })
 const agenda=!projectWeek?planningUI.unavailable():!due.length?'<p class="muted">No project deadlines in the next seven days.</p>':
  `<div class="projectAgenda">${due.slice(0,4).join('')}${due.length>4?`<details><summary>${due.length-4} more deadline${due.length===5?'':'s'}</summary>${due.slice(4).join('')}</details>`:''}</div>`
 const collections=projectTypes.map(([type,,label])=>{
  const group=[...projects.values()].filter(p=>p.type===type)
  if(!group.length)return ''
  const links=group.map(p=>{
   const counts=Object.entries(p.counts).map(([kind,n])=>n+' '+kind+(n===1?'':'s')).join(' · ')
   return `<a class="projectLink" href="#brief/${esc(p.id)}"><span class="projectMark">${icon(type==='area'?'clock':'project',19)}</span>
    <span><strong>${esc(p.name)}</strong><small>${counts||'Open brief'}</small></span>${icon('next',16)}</a>`
  })
  return `<section class="projectGroup" data-group="${type}"><div class="sub"><h2>${label}</h2></div>
   ${type?'':'<p class="muted">Open a brief to choose its project type.</p>'}<div class="projectCollection">${links.join('')}</div></section>`
 }).join('')
 return heading(projects.size?'Projects':'Shared briefs',projects.size?'Next 7 days':'Projects',btn('newproject','New project','plus','solid'))+
  (projects.size?agenda+collections:
   '<p class="muted">Create a project to gather its tasks, goals and decisions here.</p>')+trips()
}
function projectView(){
 if(view==='project')return projectIndex()
 const p=state.projects.find(p=>p.id===key)
 if(!p)throw Error('Project unavailable.')
 return `<div class="chattop"><a href="#project">${icon('back',16)} Projects</a>${btn('projectRefresh','Refresh','clock','text',key)}</div>
 ${heading('Project',p.name,btn('projectedit','Edit brief','edit','pill',key))}
 <p class="planIntro">${esc(p.brief||'Add a shared brief for this project.')}</p>
 <div class="tools">${btn('discussProject','Use in Main','main','solid',key)}${btn('memorize','Add memory','plus','text',key)}</div>
 ${projectTypeControl(p.id)}
 ${planningUI.data?planningUI.board(projectTasks):planningUI.unavailable()+taskboardUI.renderProject(projectTasks,key)}
 ${reviewLinks(linked)}${p.id==='food'?trips():''}<div class="sub"><h2>Conversations</h2></div>${recent(state.chats.filter(x=>x.project===key&&!x.archived),50)}`
}

function pretty(s){
 const code=String.fromCharCode(96)
 const inline=x=>esc(x).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/&#96;([^&]+)&#96;/g,'<code>$1</code>').replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>')
 return String(s).split(code.repeat(3)).map((x,i)=>i%2?'<pre>'+esc(x.replace(/^\w*\n/,''))+'</pre>':inline(x).replace(/^#{1,5}\s+(.+)$/gm,'<b>$1</b>').replace(/^[-*] /gm,'• ').replace(/^---$/gm,'')).join('')
}
let linked=[],sourceTurn=''
function reviewLinks(items=[]){
 if(!items.length)return ''
 return `<div class="sub"><h2>Linked reviews</h2></div><div class="rows">${items.map(x=>row(x.thread?'thread':'t3',x.thread,'t3',x.title||'Check T3 for the latest result',stamp(x.created)+' · '+(x.model||'Supervised review'),`<span class="tag ${esc(x.status)}">${esc(x.status)}</span>`)).join('')}</div>`
}
const turn=id=>chat.turns.find(x=>x.id===id)
function transcript(){
 const lines=chat.turns.map(t=>{
  const refs=JSON.parse(t.links)
  const model=t.route==='computer'?(t.model||'Codex').replace(/ · (Hub|OpenClaw hub)$/,''):t.model||title(t.route)
  const active=liveTurn(t)
  return `<div class="question">${esc(t.id.startsWith('brief-')?chat.title:t.prompt)}${sentAttachments(t)}</div><div class="reply"><div class="by">${badge(t.topic,16)} ${title(t.topic)} <small>${esc(model)} · ${stamp(t.updated)}</small></div>
  ${t.route==='computer'?macRun(t):active?'<div class="thinking">Working on the hub<span>…</span></div>':''}
  ${active?'':`<div class="answer">${pretty(t.answer)}</div>`}
  ${t.status==='done'?`<div class="tools">${mini('copy','copy','Copy reply',t.id)+mini('save','save','Save to memory',t.id)+btn('share',embeddedLibrary?'Continue with Jarvis':t.topic==='main'?'Share with a specialist':'Continue in Kinsabots','next','text',t.id)}
  ${t.topic==='health'||t.answer.includes('- [ ]')?btn('makeList','Make list','list','text',t.id):''}
  ${btn('t3send','T3 review','t3','text',t.id)}</div>`:''}
  ${refs.length&&t.route!=='computer'?`<details><summary>Context used · ${refs.length}</summary>${refs.map(r=>sourceReference(r)).join('')}</details>`:''}</div>`
 }).join('')
 return `<div class="chattop"><a href="#${chat.project?'brief/'+chat.project:'history'}">${icon('back',16)} ${esc(chat.project?nameFor(chat.project):'Chats')}</a><span class="push"></span>${btn('mac','Mac task','hub','text')}${mini('rename','dots','Chat options',chat.id)}</div><section id="posts">${lines}${reviewLinks(chat.reviews)}</section>${chat.archived?btn('restore','Restore conversation','back','solid',chat.id):`<div class="dock">${composer()}</div>`}`
}
function memoryRows(items){
 return items.map(m=>`<div class="memoryline"><div class="row spread"><span class="tag">${esc(nameFor(m.scope))} · ${esc(m.kind||'reference')}</span><small>${stamp(m.updated)} · v${m.rev}</small></div><p>${esc(m.body)}</p><small>${esc(m.source)}</small>
 <div class="tools">${btn('correct','Edit','edit','text',m.id)}
 ${m.rev>1?btn('undo','Undo','back','text',m.id):''}
 ${state.proposals.some(z=>z.mid===m.id&&z.rev===m.rev)?'<small>Staged in 00 Inbox</small>':btn('propose','Propose to vault','project','text',m.id)}
 ${btn('forget','Forget','','text',m.id)}</div></div>`).join('')||'<div class="empty">Save a preference here or use the bookmark beneath any reply. You decide which topics can recall it.</div>'
}
function memoryView(){return memoryLibraryUI.render()}

let skipProposalCapture=false,projectTasks=null
let knowledgeReview=null,knowledgeBusy=false,knowledgeProblem=''
const proposalKey=id=>'knowledge-review:'+id
const proposalFields=p=>({body:p?.body||'',scope:p?.scope||'',memory_kind:p?.memory_kind||'',source_label:p?.source_label||''})
const proposalLocal=()=>knowledgeReview?drafts.get(proposalKey(knowledgeReview.id)):null
const proposalConflict=()=>{const d=proposalLocal();return !!d&&(d.base_rev!==knowledgeReview.rev||d.base_digest!==knowledgeReview.digest)}
function saveProposalDraft(){
 if(view!=='review'||!knowledgeReview||!$('#reviewBody')||knowledgeReview.state!=='pending')return
 const old=proposalLocal(),fields=knowledgeDraft()
 if(!old&&JSON.stringify(fields)===JSON.stringify(proposalFields(knowledgeReview.draft)))return
 setDraft(proposalKey(knowledgeReview.id),{base_rev:old?.base_rev??knowledgeReview.rev,base_digest:old?.base_digest??knowledgeReview.digest,...fields})
}
function retainedProposal(p){
 const d=proposalLocal();if(!d)return ''
 if(p.state!=='pending')return `<section class="note"><h2>Your retained draft</h2><p>This proposal is ${esc(p.state)}. Your wording is retained locally and has not been applied.</p><pre class="reviewWording">${esc(d.body)}</pre>${btn('knowledgeUseCurrent','Discard retained draft','','text')}</section>`
 if(!proposalConflict())return '<p class="muted" role="status">Your unsaved edits are kept on this device.</p>'
 return `<section class="note reviewConflict" role="status"><h2>The proposal changed</h2><p>Your edits are preserved below. Compare the current saved wording before choosing which version to continue with.</p><h3>Current saved wording · revision ${p.rev}</h3><p class="reviewWording">${esc(p.draft?.body)}</p><p>Audience: ${esc(knowledgeScope(p.draft?.scope))} · ${esc(p.draft?.memory_kind)} · ${esc(p.draft?.source_label)}</p>${btn('knowledgeKeepLocal','Keep my wording for this version','','pill')}${btn('knowledgeUseCurrent','Use current proposal','','text')}</section>`
}
const knowledgeScope=scope=>!scope?'Audience removed':scope==='shared'?'All topics':topics.includes(scope)?title(scope)+' only':'Project · '+nameFor(scope)
function reviewEntry(){const count=state.knowledgeReviews?.count||0;return `<a class="reviewEntry" href="#reviews">${icon('check')}<span>Review sources and proposed knowledge<small>${count===undefined?'Open the queue to check':count?count+' waiting for your review':'Nothing waiting'}</small></span>${icon('next',16)}</a>`}
function knowledgeQueue(){
 const queue=state.knowledgeReviews
 return heading('Review before saving','Knowledge reviews',btn('reload','Refresh','clock','pill'))+`<div class="sub"><h2>Needs your approval <span class="tag">${queue?.count||0}</span></h2></div><p class="muted">Check wording and audience before it becomes current knowledge.</p>`+(!queue?'<div class="note">The approval queue is unavailable. Refresh to check again.</div>':`<div class="rows">${queue.items.map(p=>row('knowledgeReview',p.id,'memory',p.operation==='forget'?'Forget a memory':p.operation==='update'?'Correct a memory':'Remember something',String(p.draft?.body||'Review this proposal').slice(0,180),'<span class="tag">Approve or revise</span>')).join('')||'<div class="empty">No proposals need your approval.</div>'}</div>${queue.truncated?'<p class="muted">More proposals remain. Review these, then refresh.</p>':''}`)+dailyQueueView()
}
function knowledgeDraft(){return {body:$('#reviewBody').value,scope:$('#reviewScope').value,memory_kind:$('#reviewKind').value,source_label:$('#reviewSource').value}}
function knowledgeDirty(){return knowledgeReview?.operation!=='forget'&&$('#reviewBody')&&JSON.stringify(knowledgeDraft())!==JSON.stringify({body:knowledgeReview.draft.body,scope:knowledgeReview.draft.scope,memory_kind:knowledgeReview.draft.memory_kind,source_label:knowledgeReview.draft.source_label})}
function updateKnowledgeControls(){
 const dirty=knowledgeDirty(),scope=$('#reviewScope')?.value||knowledgeReview?.draft?.scope
 const scopeChanged=scope!==(knowledgeReview?.target?.original_scope||knowledgeReview?.draft?.scope)||knowledgeReview?.scope_changed
 if($('#reviewScopeConfirm'))$('#reviewScopeConfirm').hidden=!scopeChanged
 if($('#reviewDirty'))$('#reviewDirty').hidden=!dirty
 const save=$('[data-act=knowledgeSaveEdits]'),commit=$('[data-act=knowledgeCommit]')
 if(save)save.disabled=knowledgeBusy||!dirty||proposalConflict()
 for(const el of main.querySelectorAll('#reviewBody,#reviewScope,#reviewKind,#reviewSource'))el.disabled=knowledgeBusy
 if(commit)commit.disabled=knowledgeBusy||!!dirty||proposalConflict()
}
function knowledgeReviewView(){
 if(!knowledgeReview)return heading('Knowledge','Review unavailable')
 const saved=knowledgeReview,local=proposalLocal()
 const p={...saved,draft:local&&saved.state==='pending'?proposalFields(local):proposalFields(saved.draft)}
 const pending=p.state==='pending',forget=p.operation==='forget',source=p.authority==='withdrawn'?'Content withdrawn':p.authority==='unverified_suggestion'?'Unverified assistant suggestion':p.authority==='owner_statement'?'Owner statement':'Source recorded; review its evidence'
 const terminal=p.state==='committed'?(forget?'Forgotten from current app knowledge.':'Saved to Kinsabots.'):`This proposal is ${p.state}. It cannot be saved. Refresh the source and start a new review if needed.`
 return `<div class="chattop"><a href="#reviews">${icon('back',16)} All reviews</a>${btn('knowledgeRefresh','Refresh','clock','text')}</div>`+heading('Knowledge review',forget?'Forget this memory?':p.operation==='update'?'Correct a memory':'Remember this')+`<div id="reviewProblem" class="note reviewProblem" role="alert" ${knowledgeProblem?'':'hidden'}>${esc(knowledgeProblem)}</div><div class="reviewMeta"><span class="tag">${esc(source)}</span><span class="tag">${esc(knowledgeScope(p.draft.scope))}</span><span class="tag">Kinsabots only</span></div>${!pending?`<div class="note" role="status">${esc(terminal)}</div>`:''}${retainedProposal(saved)}<div class="reviewColumns">${p.current?`<section><h2>Current · revision ${esc(p.current.rev)}</h2><p class="reviewWording">${esc(p.current.body)}</p><small>${esc(knowledgeScope(p.current.scope))}</small></section>`:''}<section><h2>${forget?'To be withdrawn':'Proposed wording'}</h2>${pending&&!forget?field('What should be remembered?','reviewBody',p.draft.body,true,2000):`<p class="reviewWording">${esc(p.draft.body||'Content removed after withdrawal.')}</p>`}</section></div>${pending&&!forget?`<div class="reviewFields">${select('Audience','reviewScope',topics.map(t=>opt(t,title(t)+' only',p.draft.scope)).join('')+state.projects.map(x=>opt(x.id,'Project · '+x.name,p.draft.scope)).join('')+opt('shared','All topics',p.draft.scope))}${select('Record type','reviewKind',['idea','decision','action','question','reference'].map(k=>opt(k,title(k),p.draft.memory_kind)).join(''))}${field('Source label','reviewSource',p.draft.source_label,false,180)}</div>`:''}<details class="reviewDetails"><summary>Source and destination</summary><p>Destination: Kinsabots current knowledge. Publishing to the vault is a separate action.</p><p>${esc(source)}. Approval saves the wording; it does not independently verify an external event.</p>${(p.source_refs||[]).map(r=>`<p>${esc(r.label||r.kind)}${r.rev?' · revision '+esc(r.rev):''}${r.kind==='daily'&&/^[a-f0-9]{24}$/.test(r.id)?` · <a href="#daily/${r.id}">Inspect dated source</a>`:''}</p>`).join('')}${p.vault_copies?.length?`<h3>Separately published vault copies</h3><p>These copies remain after forgetting from Kinsabots.</p><ul>${p.vault_copies.map(copy=>`<li>${esc(copy.filename)} · revision ${esc(copy.rev)}</li>`).join('')}</ul>`:''}<small>Proposal revision ${esc(p.rev)} · ${esc(p.id)}</small></details>${forget?'<p class="note">All app-memory revisions and tracked dependent proposals are withdrawn. Historical chats, existing backups and separately published vault copies remain.</p>':''}${pending?`<label id="reviewScopeConfirm" class="reviewConfirm" ${p.scope_changed?'':'hidden'}><input id="reviewScopeChecked" type="checkbox">I approve changing the audience to the one shown above.</label>${forget?'<label class="reviewConfirm"><input id="reviewForgetChecked" type="checkbox">I want to forget this memory from current app knowledge.</label>':''}<p id="reviewDirty" class="muted" hidden>Save your edits, then review the updated wording before approving.</p><div class="reviewActions">${!forget?btn('knowledgeSaveEdits','Save edits','','pill'):''}${btn('knowledgeCommit',forget?'Forget memory':'Save to memory','check','solid')}${btn('knowledgeReject','Cancel proposal','','text')}</div>`:''}`
}
function showKnowledgeProblem(text){knowledgeProblem=text;const box=$('#reviewProblem');if(box){box.textContent=text;box.hidden=false}}
async function knowledgeAction(action){
 if(knowledgeBusy||!knowledgeReview)return
 const p=knowledgeReview,path=location.hash
 if(action==='knowledgeRefresh'){saveProposalDraft();knowledgeProblem='';return load(false)}
 if(action==='knowledgeUseCurrent'){deleteDraft(proposalKey(p.id));skipProposalCapture=true;return load(false)}
 if(action==='knowledgeKeepLocal'){const d=proposalLocal();if(!d||p.state!=='pending')return;setDraft(proposalKey(p.id),{...d,base_rev:p.rev,base_digest:p.digest});return load(false)}
 if(['knowledgeSaveEdits','knowledgeCommit'].includes(action)&&proposalConflict())throw Error('Compare the changed proposal before continuing.')
 if(p.state!=='pending')throw Error('This proposal is no longer pending. Refresh the review.')
 const scopeChanged=($('#reviewScope')?.value||p.draft.scope)!==(p.target?.original_scope||p.draft.scope)||p.scope_changed
 if(['knowledgeSaveEdits','knowledgeCommit'].includes(action)&&scopeChanged&&!$('#reviewScopeChecked')?.checked)throw Error('Confirm the audience change before continuing.')
 if(action==='knowledgeCommit'&&knowledgeDirty())throw Error('Save your edits and review them before approving.')
 if(action==='knowledgeCommit'&&p.operation==='forget'&&!$('#reviewForgetChecked')?.checked)throw Error('Confirm that you want to forget this memory.')
 knowledgeBusy=true;updateKnowledgeControls()
 try{
  let result
  if(action==='knowledgeSaveEdits')result=await api('knowledge-proposal',{action:'amend',id:p.id,rev:p.rev,draft:knowledgeDraft(),confirm_scope_change:!!scopeChanged})
  else if(action==='knowledgeReject')result=await api('knowledge-proposal',{action:'reject',id:p.id,rev:p.rev})
  else if(action==='knowledgeCommit')result=await api('knowledge-commit',{id:p.id,rev:p.rev,digest:p.digest,request:'review-'+p.id+'-'+p.rev+'-'+p.digest.slice(0,20),confirm:p.operation==='forget'?'forget':'save',confirmed_scope:p.draft.scope,confirm_scope_change:!!scopeChanged})
  if(result){deleteDraft(proposalKey(p.id));if(path===location.hash&&knowledgeReview?.id===p.id&&!modal.open){knowledgeProblem='';knowledgeReview=result.proposal||result;await load(false)}notify(action==='knowledgeSaveEdits'?'Edits saved. Review the updated proposal.':action==='knowledgeReject'?'Proposal cancelled.':p.operation==='forget'?'Forgotten from current app knowledge.':'Saved to Kinsabots.')}
 }catch(error){const message=error.status===409?'This review or its source changed. Refresh and review the current version; nothing will be merged automatically. Your local edits are still shown.':error.message;if(path===location.hash&&knowledgeReview?.id===p.id)showKnowledgeProblem(message);else notify('The previous proposal could not be saved. Its local wording is retained.')}
 finally{knowledgeBusy=false;updateKnowledgeControls()}
}
main.addEventListener('input',event=>{if(view==='review'&&event.target.matches('input,textarea,select')){saveProposalDraft();updateKnowledgeControls()}})
main.addEventListener('change',event=>{if(view==='review'&&event.target.matches('input,textarea,select')){saveProposalDraft();updateKnowledgeControls()}})

let dailyQueue=null,dailyCandidate=null,dailyBusy=false,dailyProblem=''
let taxState=null,taxSource=null,taxBusy=false,taxProblem='',taxMode='refresh',taxOffset=0,taxQuery=''
const taxSelection=new Set()
const sourceID=value=>typeof value==='string'&&/^[A-Za-z0-9_:.-]{1,180}$/.test(value)
function locatorText(value={}){
 if(typeof value==='string')return value
 if(value.kind==='pdf')return 'Page '+value.page+(value.page_count?' of '+value.page_count:'')
 if(value.kind==='xlsx')return [value.sheet,'rows '+value.start_row+'–'+value.end_row,value.hidden?'Hidden sheet':'',value.epoch?'Workbook date system: '+value.epoch:''].filter(Boolean).join(' · ')
 if(value.line_start)return 'Lines '+value.line_start+'–'+value.line_end
 if(value.turn)return 'Completed Kinsabots reply'
 if(value.summary)return 'Reviewed summary'
 return 'Original document'
}
function dailyCoverage(coverage){
 if(!coverage)return '<p class="muted">Collection coverage is unavailable.</p>'
 const sources=coverage.sources||{}
 return `<details class="sourceCoverage"><summary>${coverage.complete?'Collection completed for its stated sources':'Partial collection — some sources were not checked'}</summary><p>${esc(coverage.window_start||'')} – ${esc(coverage.window_end||'')} · ${esc(coverage.timezone||'America/Los_Angeles')}</p><ul>${Object.entries(sources).map(([name,x])=>`<li>${esc(({workspace_notes:'Dated workspace notes',kinsabots_turns:'Eligible Kinsabots replies',reviewed_summaries:'Reviewed summaries',private_topics:'Private specialist conversations',grok:'Grokbot'})[name]||name)}: ${esc(String(x.status||'unknown').replaceAll('_',' '))}${Number.isInteger(x.scanned)?' · '+x.scanned+' checked':''}${x.truncated?' · truncated':''}${x.missing_dates?.length?' · missing '+esc(x.missing_dates.join(', ')):''}</li>`).join('')}</ul></details>`
}
function dailyQueueView(){
 const q=dailyQueue,groups=new Map()
 for(const c of q?.candidates||[]){const date=c.digest_date||c.source_date||'Date unavailable',topic=c.topic||'main',id=date+'|'+topic;if(!groups.has(id))groups.set(id,{date,topic,items:[]});groups.get(id).items.push(c)}
 return `<section class="dailyQueue"><div class="sub"><h2>Captured for review <span class="tag">${q?.count||0}</span></h2>${btn('dailyCollect','Collect recent notes','clock','pill')}</div><p class="muted">Candidates are source material, not proposed or approved memory. Topic groups do not change who can recall a saved record.</p><div id="dailyProblem" class="note reviewProblem" role="alert" ${dailyProblem?'':'hidden'}>${esc(dailyProblem)}</div>${!q?'<p class="note">Daily review is unavailable. Refresh to check again.</p>':`${[...groups.values()].map(g=>`<section class="digestGroup"><h3>${esc(g.date)} · ${esc(title(g.topic))}</h3><div class="rows">${g.items.map(c=>row('dailyOpen',c.id,'memory',c.title||'Review source',locatorText(c.locator),' <span class="tag">Source candidate</span>')).join('')}</div></section>`).join('')||'<p class="empty">No source candidates are waiting. Collection covers completed Pacific days only.</p>'}${q.truncated?'<p class="muted">Showing part of the candidate queue. Review these, then refresh.</p>':''}${(q.digests||[]).length?`<details class="sourceCoverage"><summary>Collection windows and coverage</summary>${q.digests.map(d=>`<h3>${esc(d.date)}</h3>${dailyCoverage(d.coverage)}`).join('')}</details>`:dailyCoverage(q.coverage)}`}</section>`
}
function dailyDraftKey(id){return 'daily-review:'+id}
function dailyDraft(){const c=dailyCandidate;return drafts.get(dailyDraftKey(c.id))||{text:'',kind:'reference',hash:c.hash,request:uid()}}
function saveDailyDraft(){if(!dailyCandidate||!$('#dailyBody'))return;const old=dailyDraft(),next={...old,text:$('#dailyBody').value,kind:$('#dailyKind').value};if(next.text!==old.text||next.kind!==old.kind)next.request=uid();setDraft(dailyDraftKey(dailyCandidate.id),next)}
function dailyCandidateView(){
 const c=dailyCandidate;if(!c)return heading('Daily review','Source unavailable')
 const d=dailyDraft();if(!drafts.has(dailyDraftKey(c.id)))setDraft(dailyDraftKey(c.id),d)
 const current=c.source_current!==false&&c.state!=='unavailable',pending=c.state==='pending',changed=d.hash!==c.hash
 return `<div class="chattop"><a href="#reviews">${icon('back',16)} All reviews</a>${btn('reload','Refresh source','clock','text')}</div>`+heading('Daily source review',c.title||'Inspect this source')+`<div class="reviewMeta"><span class="tag">Source candidate · not saved</span><span class="tag">${esc(title(c.topic||'main'))} topic</span><span class="tag">Main only if approved</span></div><div id="dailyProblem" class="note reviewProblem" role="alert" ${dailyProblem?'':'hidden'}>${esc(dailyProblem)}</div><p>${esc(c.source_date||'Date unavailable')} · ${esc(locatorText(c.locator))}</p><p class="muted">${esc(({dated_workspace_note:'Dated workspace observation; not a verified native message.',completed_assistant_reply:'Completed assistant reply; check its evidence.',reviewed_summary:'Previously reviewed summary; approval does not independently verify an event.'})[c.authority]||'Source material; not independently verified.')}</p>${current?`<pre class="sourceExcerpt">${esc(c.excerpt||'No readable excerpt was returned.')}</pre>`:`<p class="note">${esc(c.unavailable_reason||'This source changed or is unavailable. It cannot be staged from this review.')}</p>`}${pending?`<section class="sourceProposal"><h2>What deserves remembering?</h2><p class="muted">Write only the useful wording. Preparing a proposal does not save memory or publish a vault note.</p>${field('Proposed compact wording','dailyBody',d.text,true,2000)}${select('Record type','dailyKind',['idea','decision','action','question','reference'].map(k=>opt(k,title(k),d.kind)).join(''))}${changed?`<p class="note">The source version changed. Your wording is preserved. Inspect the current excerpt before continuing.</p>${btn('dailyAcceptSource','I reviewed this source version','','pill')}`:''}<div class="reviewActions">${btn('dailyStage','Prepare memory proposal','check','solid')}${btn('dailyDismiss','Dismiss this candidate','','text')}</div></section>`:`<p class="note">This candidate is ${esc(c.state)}.</p>${c.proposal_id?`<a class="solid" href="#review/${esc(c.proposal_id)}">Open memory proposal ${icon('next',16)}</a>`:''}`}${!pending&&d.text?`<label class="field">Your retained wording<textarea id="dailyRetained" readonly rows="5">${esc(d.text)}</textarea></label><p class="muted">This wording remains a local draft. Copy it if useful; an unavailable source cannot support a new proposal.</p>`:''}`
}
function dailyControls(){const c=dailyCandidate,d=c?dailyDraft():null;for(const b of document.querySelectorAll('[data-act^=daily]'))b.disabled=dailyBusy;const stage=$('[data-act=dailyStage]');if(stage)stage.disabled=dailyBusy||c.source_current===false||c.state!=='pending'||d.hash!==c.hash||!$('#dailyBody')?.value.trim()}
function sourceProblem(id,message){const el=$(id);if(el){el.textContent=message;el.hidden=false}}
async function dailyAction(action,id){
 if(action==='dailyOpen')return go('daily/'+id)
 if(dailyBusy)return
 if(action==='dailyAcceptSource'){saveDailyDraft();setDraft(dailyDraftKey(dailyCandidate.id),{...dailyDraft(),hash:dailyCandidate.hash,request:uid()});return load(false)}
 dailyBusy=true;dailyControls();const path=location.hash,c=dailyCandidate
 try{
  if(action==='dailyCollect'){await api('daily-review',{action:'collect',window:'daily'});dailyProblem='';if(path===location.hash)await load(false);return}
  if(!c||c.state!=='pending')throw Error('Refresh this candidate before continuing.')
  saveDailyDraft();const d=dailyDraft()
  if(d.hash!==c.hash)throw Error('Review the current source before continuing.')
  const result=await api('daily-review',action==='dailyDismiss'?{action:'dismiss',id:c.id,hash:c.hash}:{action:'stage',id:c.id,hash:c.hash,request:d.request,body:d.text,memory_kind:d.kind})
  dailyProblem=''
  if(path===location.hash){if(result.proposal?.id)go('review/'+result.proposal.id);else await load(false)}
 }catch(error){dailyProblem=error.status===409?'This source or candidate changed. Your wording is kept. Refresh the source and review it again.':error.message;if(path===location.hash)sourceProblem('#dailyProblem',dailyProblem)}
 finally{dailyBusy=false;dailyControls()}
}
function taxCoverage(value){
 if(!value)return ''
 const s=value.selection||{},labels=[]
 if(Number.isInteger(s.total_sources))labels.push(s.total_sources+' source documents')
 if(Number.isInteger(s.inspected_sources))labels.push(s.inspected_sources+' inspected in this read')
 if(Number.isInteger(s.returned))labels.push(s.returned+' results shown')
 if(s.source_incomplete||s.truncated)labels.push('Partial or bounded results')
 if(value.checked_at)labels.push('Read '+stamp(value.checked_at))
 return `<section class="sourceCoverage" aria-label="Source coverage"><p>${esc(labels.join(' · ')||'Coverage was not reported.')}</p>${(value.notices||[]).map(n=>`<p class="muted">${esc(typeof n==='string'?n:n.message||n.detail||n.code||'Source coverage notice')}</p>`).join('')}<p class="muted">No matching result is not proof that a record does not exist. File modification dates are not evidence dates. These documents are not automatically sent to Main.</p></section>`
}
function taxBrowserView(){
 const records=taxState?.records||[]
 return `<div class="chattop"><a href="#memory">${icon('back',16)} Memory</a></div>`+heading('Original sources · read only','Tax documents',btn('taxRefresh','Refresh coverage','clock','pill'))+`<p class="lead">Choose documents to inspect. Reading does not save a fact or change a file.</p><div id="taxProblem" class="note reviewProblem" role="alert" ${taxProblem?'':'hidden'}>${esc(taxProblem)}</div>${taxCoverage(taxState)}<form id="taxFind" class="find">${icon('search')}<input id="taxQuery" maxlength="300" value="${esc(taxQuery)}" placeholder="Document name or words to find" aria-label="Tax source search"><button aria-label="Search tax source content">${icon('next')}</button></form><div class="sourceActions">${btn('taxBrowse','Browse document names','list','pill')}${btn('taxSearch','Search document content','search','solid')}<span id="taxSelected" class="muted">${taxSelection.size} selected · at most 4</span>${taxSelection.size?btn('taxClear','Clear selection','','text'):''}</div><p class="muted">Browse shows names only. Select up to four documents for content search; without a selection, only a bounded filename-ranked subset can be inspected.</p><div id="taxResults">${taxMode==='refresh'?'<p class="empty">Documents stay closed until you browse or search.</p>':records.length?`<div class="sourceResults">${records.map(r=>`<article class="sourceCard">${taxMode==='browse'?`<label class="sourceSelect"><input type="checkbox" data-tax-select="${esc(r.source_id||r.id)}" ${taxSelection.has(r.source_id||r.id)?'checked':''}><span>Select for content search</span></label>`:''}<h2><a href="#source/${encodeURIComponent(r.id)}">${esc(r.title||'Source document')}</a></h2><p>${esc(locatorText(r.locator))}${r.file_modified_at?' · File modified '+esc(stamp(r.file_modified_at)):''}</p>${r.body?`<p class="sourceSnippet">${esc(r.body)}</p>`:''}<a class="text" href="#source/${encodeURIComponent(r.id)}">Inspect source ${icon('next',14)}</a></article>`).join('')}</div>`:'<p class="empty">No matching source was found in this read. Try another query or document selection.</p>'}</div>${taxMode==='browse'?`<div class="sourceActions">${taxOffset>0?btn('taxPrevious','Previous documents','back','pill'):''}${records.length===25?btn('taxNext','More documents','next','pill'):''}</div>`:''}`
}
function taxSourceView(){
 const r=taxSource?.records?.[0]
 if(!r)return `<div class="chattop"><a href="#sources/tax">${icon('back',16)} Tax documents</a></div>`+heading('Original source','Source unavailable')+`<p class="note">This source could not be read. It may have changed, be unsupported or require a text layer.</p>${taxCoverage(taxSource)}`
 const metadata=[...(r.warnings||[]),...(r.extraction_warnings||[])],details=[...(r.cells||[]),...(r.form_values||[])]
 return `<div class="chattop"><a href="#sources/tax">${icon('back',16)} Tax documents</a>${btn('reload','Read current source','clock','text')}</div>`+heading('Original source · not an approved fact',r.title||'Source document')+`<div class="reviewMeta"><span class="tag">${esc(locatorText(r.locator))}</span><span class="tag">Read only</span></div>${taxCoverage(taxSource)}${r.coverage?`<details class="sourceCoverage"><summary>Extraction coverage for this document</summary><dl class="coverageFacts">${Object.entries(r.coverage).map(([k,v])=>`<dt>${esc(k.replaceAll('_',' '))}</dt><dd>${esc(typeof v==='object'?JSON.stringify(v):v)}</dd>`).join('')}</dl></details>`:''}${metadata.map(w=>`<p class="note">${esc(typeof w==='string'?w:w.message||w.detail||w.code||'Extraction is incomplete.')}</p>`).join('')}<pre class="sourceExcerpt">${esc(r.body||'No readable text was extracted. A scanned page may need OCR, which is not available here.')}</pre>${details.length?`<details class="sourceCoverage"><summary>Cell and form evidence · ${details.length}</summary><p class="muted">Formula text is not executed. Cached values may be missing or outdated; hidden rows and formatting do not establish a tax conclusion.</p><div class="sourceCells">${details.map(cell=>`<dl>${Object.entries(cell).map(([k,v])=>`<dt>${esc(k.replaceAll('_',' '))}</dt><dd>${esc(typeof v==='object'?JSON.stringify(v):v)}</dd>`).join('')}</dl>`).join('')}</div></details>`:''}<details class="sourceCoverage"><summary>Source identity</summary><p>Content hash <code>${esc(r.content_hash||'Unavailable')}</code></p>${r.file_modified_at?`<p>File modified ${esc(stamp(r.file_modified_at))}; this is not an evidence date.</p>`:''}<p>Source ID <code>${esc(r.id)}</code></p></details><div class="sourceActions">${sourceID(r.previous_id)?`<a class="pill" href="#source/${encodeURIComponent(r.previous_id)}">${icon('back',16)} Previous page or rows</a>`:''}${sourceID(r.next_id)?`<a class="pill" href="#source/${encodeURIComponent(r.next_id)}">Next page or rows ${icon('next',16)}</a>`:''}</div>`
}
async function taxAction(action){
 if(taxBusy)return
 if(action==='taxClear'){taxSelection.clear();main.innerHTML=taxBrowserView();return}
 const mode=action==='taxRefresh'?'refresh':action==='taxSearch'?'search':'browse',query=$('#taxQuery')?.value.trim()||'',offset=action==='taxNext'?taxOffset+25:action==='taxPrevious'?Math.max(0,taxOffset-25):0
 if(mode==='search'&&!query){sourceProblem('#taxProblem','Enter words to search for.');return}
 taxBusy=true;for(const b of main.querySelectorAll('[data-act^=tax],#taxFind button'))b.disabled=true
 const path=location.hash
 try{const result=await api('tax-sources',mode==='refresh'?{mode}:mode==='browse'?{mode,query,offset,limit:25}:{mode,query,source_ids:[...taxSelection],limit:12});if(path!==location.hash)return;taxState=result;taxMode=mode;taxOffset=offset;taxQuery=query;taxProblem='';main.innerHTML=taxBrowserView()}
 catch(error){taxProblem=error.message;if(path===location.hash)sourceProblem('#taxProblem',taxProblem)}
 finally{taxBusy=false;if(path===location.hash)for(const b of main.querySelectorAll('[data-act^=tax],#taxFind button'))b.disabled=false}
}
main.addEventListener('input',event=>{if(view==='daily'&&['dailyBody','dailyKind'].includes(event.target.id)){saveDailyDraft();dailyControls()}})
main.addEventListener('change',event=>{if(view==='daily'&&event.target.id==='dailyKind'){saveDailyDraft();dailyControls()}if(event.target.matches('[data-tax-select]')){const id=event.target.dataset.taxSelect;if(event.target.checked&&taxSelection.size>=4){event.target.checked=false;sourceProblem('#taxProblem','Choose at most four documents for one content search.');return}event.target.checked?taxSelection.add(id):taxSelection.delete(id);$('#taxSelected').textContent=taxSelection.size+' selected · at most 4'}})
main.addEventListener('submit',event=>{if(event.target.id==='taxFind'){event.preventDefault();taxAction('taxSearch')}})

function trips(){
 return `<div class="sub"><h2>Shopping lists</h2>${btn('trip','New trip','plus','pill')}</div><div class="rows">${state.lists.map(l=>row('list',l.id,'food',l.title,[l.store||'Choose a store',l.done?'Finished':l.items.filter(i=>!i.checked).length+' left',stamp(l.updated)].join(' · '))).join('')||'<div class="empty">Choose a store for each trip. Your next list starts fresh.</div>'}</div>`
}
const currentList=()=>state.lists.find(l=>l.id===key)
function listView(){
 const l=currentList()
 if(!l)return heading('Health','Groceries')+trips()
 return heading(l.store||'Choose a store',l.title,btn('edittrip','Edit','edit','pill'))+`<p class="muted">${l.items.filter(i=>!i.checked).length} item${l.items.filter(i=>!i.checked).length===1?'':'s'} left · This trip only</p><div class="rows">${l.items.map((i,j)=>`<label class="item check"><input type="checkbox" data-item="${j}" ${i.checked?'checked':''}><span>${esc(i.text)}</span></label>`).join('')}</div>
 <div class="sub">${btn('doneList',l.done?'Reopen trip':'Finish trip','check','solid')}${btn('groceries','All trips','list','pill')}</div>`
}
function t3view(){
 const pending=works.filter(x=>['input','approval'].includes(x.status))
 const unconfirmed=state.launches.filter(x=>['starting','check'].includes(x.status))
 return heading('OpenClaw hub','T3 Code',btn('review','New review','plus','solid'))+`<div class="note">${pending.length?pending.length+' waiting for input. Review the exact request in T3.':'No pending questions or approvals in the visible threads.'} ${works.length} visible threads. ${btn('reload','Refresh','','text')}</div>
 ${unconfirmed.length?'<p>One or more launches are unconfirmed. Check T3 before starting again.</p>':''}
 <div class="find">${icon('search')}<input id="filter" type="search" placeholder="Filter threads, projects or models" aria-label="Filter T3 threads"></div>
 <div class="rows" id="threads">${[...pending,...works.filter(x=>!pending.includes(x))].map(x=>row('thread',x.id,'t3',x.title||'Untitled',[x.project,x.model,stamp(x.updated)].filter(Boolean).join(' · '),`<span class="tag ${esc(x.status)}">${esc(x.status)}</span>`)).join('')}</div>`
}
function detail(x){
 const origin=state.launches.find(l=>l.thread===x.id)
 const back=origin?.chat?'chat/'+origin.chat:origin?.brief?'brief/'+origin.brief:'t3'
 return `<div class="chattop"><a href="#${esc(back)}">${icon('back',16)} ${back==='t3'?'All threads':'Back to request'}</a>${btn('reload','Refresh','clock','text')}</div>`+heading(x.project,x.title||'Untitled')+`<p>${esc(x.model)} · ${esc(x.status)} · ${stamp(x.updated)}</p><div class="tools">${x.url?`<a class="solid" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open in T3 ${icon('arrow',15)}</a>`:''}${origin?.chat?btn('continue','Continue in chat','next','pill',origin.chat):''}${btn('threadcopy','Copy result','copy','pill')+btn('threadask','Ask Code','code','pill')+btn('threadsave','Save memory','save','pill')}</div><div class="answer">${pretty(x.result||'No visible result yet. Check the original T3 thread for additional details.')}</div>`
}
const days=['Daily','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
function scheduleView(){
 return `<div class="sub"><h2>Personal briefings</h2>${btn('newRoutine','Add briefing','plus','pill')}</div><p class="muted">Optional, private summaries from one specialist. Each run uses one Codex subscription turn and stays in the app. Times use the hub’s local clock.</p>${state.briefs.map(r=>`<div class="note"><b>${esc(r.name)}</b><small>${title(r.topic)} · ${days[r.weekday+1]} · ${String(Math.floor(r.minute/60)).padStart(2,'0')}:${String(r.minute%60).padStart(2,'0')} · ${r.enabled?'Enabled':'Paused'}</small><p>${esc(r.prompt)}</p><div class="row">${r.chat?btn('chat','Last brief','main','text',r.chat):''}${btn('toggleRoutine',r.enabled?'Pause':'Resume','','text',r.id)}${btn('endRoutine','Remove','','text',r.id)}</div></div>`).join('')}`
}
function hub(){return devicesUI.render()}

async function load(scroll=true,loadedState=null){
 if(!skipProposalCapture)saveProposalDraft();skipProposalCapture=false
 const active=document.activeElement,focus={id:active?.id,action:active?.dataset?.act,identity:active?.dataset?.id,start:active?.selectionStart,end:active?.selectionEnd},samePath=main.dataset.path?.split('?')[0]===location.hash.split('?')[0]
 main.setAttribute('aria-busy','true')
 dismissMacOffer()
 const ver=++epoch
 if(main.dataset.path!==location.hash)main.inert=true
 if(modal.open)modal.close()
 ;[view,key]=location.hash.slice(1).split('?')[0].split('/');view=view||'home';key=decodeURIComponent(key||'');if(view==='topic'&&key==='main')view='home'
 if(!['home','skills','topic','brief','project','history','chat','memory','memory-source','search','tasks','task','agents','hub','t3','thread','list','reviews','review','daily','sources','source'].includes(view))view='home'
 try{
  await draftReady
  const a=loadedState||await api('state')
  if(ver!==epoch)return
  const gmailStatus=['hub','tasks'].includes(view)?gmailConnectionUI.status():null
  let result=null
  const plans=['brief','skills'].includes(view)?await planningUI.fetch(view,key).catch(()=>null):null
  if(ver!==epoch)return
  let tasks=null
  if(view==='project')result=await api('today',{action:'list'}).catch(()=>null)
  if(view==='agents')result=await agentsUI.fetch()
  if(view==='search')result=await workspaceSearchUI.fetch()
  if(['memory','memory-source'].includes(view))result=await memoryLibraryUI.fetch(view,key)
  if(['tasks','task'].includes(view))result=await taskboardUI.fetch(view,key)
  if(view==='reviews')dailyQueue=await api('daily-review',{action:'list',limit:100}).catch(()=>null)
  if(view==='daily'){if(!/^[a-f0-9]{24}$/.test(key))throw Error('This candidate link is invalid.');result=await api('daily-review',{action:'get',id:key})}
  if(view==='sources'){if(key!=='tax')throw Error('This source collection is unavailable.');if(!taxState)taxState=await api('tax-sources',{mode:'refresh'})}
  if(view==='source'){if(!sourceID(key))throw Error('This source link is invalid.');result=await api('tax-sources',{mode:'get',ids:[key]})}
  if(view==='review'){if(!/^[a-f0-9]{24}$/.test(key))throw Error('This review link is invalid.');result=await api('knowledge-proposal',{action:'get',id:key})}
  if(view==='chat')result=await api('chat',{id:key})
  if(view==='t3')result=await api('t3')
  if(view==='thread')result=await api('t3detail',{id:key})
  if(view==='brief'){result=await api('linked',{project:key});tasks=await taskboardUI.fetchProject(key).catch(()=>null)}
  if(view==='hub')result=await api('device-overview').catch(()=>null)
  const gmail=await gmailStatus
  if(ver!==epoch||$('#macOffer'))return
  if(gmail&&gmail.version===gmailConnectionUI.version)gmailConnectionUI.apply(gmail.value)
  state=a;chat=view==='chat'?result:null
  if(view==='search')workspaceSearchUI.apply(result)
  if(['memory','memory-source'].includes(view))memoryLibraryUI.apply(view,result)
  if(['tasks','task'].includes(view))taskboardUI.apply(view,result)
  if(view==='agents')agentsUI.data=result
  if(view==='hub')devicesUI.apply(result)
  if(view==='daily'){if(dailyCandidate?.id!==key)dailyProblem='';dailyCandidate=result}
  if(view==='source')taxSource=result
  if(view==='review'){if(knowledgeReview?.id!==key)knowledgeProblem='';knowledgeReview=result.proposal||result}
  if(view==='t3')works=result
  if(view==='project')projectWeek=result
  if(view==='brief'){linked=result;projectTasks=tasks}
  if(['brief','skills'].includes(view))planningUI.data=plans
  if(view==='thread')selected=result
  project=chat?.project||(view==='brief'?key:'')
  topic=chat?.topic||(view==='topic'&&topics.includes(key)?key:'main')
  // Computer tasks are started only by a reviewed request. Preserve the normal chat route.
  route=chat?.turns?.slice().reverse().find(t=>['codex','jarvis'].includes(t.route))?.route||preferredRoute
  if(Number.isFinite(state.clock))serverOffset=state.clock*1000-Date.now()
  const d=drafts.get(location.hash)
  if(d){topic=d.topic;route=d.route;project=chat?chat.project:d.project}
  draft=d?.text||''
  attachmentDraft=d?.attachments||[];sourceTurnForDraft=d?.source_turn||'';messageRequest=d?.request||uid()
  chrome()
  main.dataset.path=location.hash;main.inert=false;main.setAttribute('aria-busy','false')
  if(view!=='review')knowledgeProblem=''
  main.className=view
  main.innerHTML=({home,skills:()=>planningUI.render(),search:()=>workspaceSearchUI.render(),reviews:knowledgeQueue,review:knowledgeReviewView,daily:dailyCandidateView,sources:taxBrowserView,source:taxSourceView,topic:specialty,project:projectView,brief:projectView,memory:memoryView,'memory-source':()=>memoryLibraryUI.renderSource(),agents:()=>agentsUI.render(),tasks:()=>taskboardUI.render(),task:()=>taskboardUI.renderDetail(),t3:t3view,thread:()=>detail(selected),list:listView,chat:transcript,hub,
     history:()=>heading('Across your devices','Chats',btn('mobileMain','Open Main','main','solid'))+`<div class="find">${icon('search')}<input id="filter" type="search" placeholder="Filter by title or project" aria-label="Filter conversations"></div><div id="threads">${recent(state.chats.filter(c=>!c.archived),300)}<details><summary>Archived</summary>${recent(state.chats.filter(c=>c.archived),300)}</details></div>`})[view]()
  if(view==='review')updateKnowledgeControls()
  if(view==='daily')dailyControls()
  if(scroll)window.scrollTo(0,view==='chat'&&chat.turns.length>1?document.documentElement.scrollHeight:0)
  const restored=samePath?(focus.id?document.getElementById(focus.id):[...document.querySelectorAll('[data-act]')].find(el=>el.dataset.act===focus.action&&el.dataset.id===focus.identity)):null
  if(restored){restored.focus({preventScroll:true});if(typeof focus.start==='number')try{restored.setSelectionRange(focus.start,focus.end)}catch{}}
  else if(!samePath||focus.id||focus.action){const heading=main.querySelector('h1,h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}}
  if(scroll&&view==='brief')planningUI.focus()
  document.title=routeTitle()+' · Kinsabots'
  statusLine()
  libraryMessage('kinsabots:route',{route:location.hash.slice(1)||'project',title:routeTitle(),section:routeSection()})
  libraryMessage('kinsabots:reviews',{count:state.knowledgeReviews?.count||0,proposals:state.knowledgeReviews?.count||0,captures:state.dailyReviews?.count??dailyQueue?.count??0})
 }catch(e){
  if(ver!==epoch)return
  main.inert=false;main.setAttribute('aria-busy','false');main.innerHTML=`<div class="loading"><h2 tabindex="-1">Connection check</h2><p>${esc(e.message)}</p>${btn('reload','Try again','','solid')} <a href="#home">Main</a></div>`
 }
}

const field=(label,id,value='',area=false,max=350)=>`<label class="field">${esc(label)}${area?`<textarea id="${id}" rows="5" maxlength="${max}">${esc(value)}</textarea>`:`<input id="${id}" maxlength="${max}" value="${esc(value)}">`}</label>`
const select=(label,id,html)=>`<label class="field">${label}<select id="${id}">${html}</select></label>`
const actionbar=(action,label,id='')=>`<div class="actions">${btn('close','Cancel','','pill')+btn(action,label,'','solid',id)}</div>`
const note=id=>state.memory.find(m=>m.id===id)
const projectBy=id=>state.projects.find(p=>p.id===id)
let memoryPending=null,memorySourceTurn=''
function memDialog(scope,body='',source='User',id='',sourceId=''){
 memorySourceTurn=sourceId||note(id)?.source_turn||''
 showDialog(id?'Correct memory':'Save a memory',`<p>Included in future replies for the selected scope. Project memories are available to all specialists working on that project.</p>
 ${select('Share with','audience',topics.map(t=>opt(t,title(t)+' only',scope)).join('')+state.projects.map(p=>opt(p.id,'Project · '+p.name,scope)).join('')+opt('shared','All topics',scope))}
 ${select('Record type','memoryKind',['idea','decision','action','question','reference'].map(k=>opt(k,({idea:'Idea',decision:'Decision',action:'Evidenced action',question:'Open question',reference:'Reference'})[k],note(id)?.kind||'reference')).join(''))}
 ${field('What should I remember?','body',body.slice(0,2000),true,2000)}${field('Source','source',source,false,180)}
 <small>Saved to Kinsabots on your hub. You can propose a vault update separately.${body.length>2000?' Review this excerpt. The original was longer.':''}</small>${actionbar('writeNote','Review memory',id)}`)
}
function tripDialog(l,body=''){
 showDialog(l?'Edit trip':'New shopping trip',field('List name','listTitle',l?.title||'Groceries',false,110)+field('Store for this trip','store',l?.store||'',false,100)+field('Items · one per line','items',l?.items.map(i=>i.text).join('\n')||body,true,25000)+actionbar('writeList','Save list',l?.id||''))
}
async function copy(v){
 if(!v)return notify('Nothing to copy.')
 try{await navigator.clipboard.writeText(v)}
 catch{
  const el=document.createElement('textarea');el.value=v;(modal.open?modal:document.body).append(el);el.select()
  const ok=document.execCommand('copy');el.remove()
  if(!ok)return showDialog('Select and copy',field('Text','manualCopy',v,true,80000))
 }
 notify('Copied.')
}
function rememberDraft(){
 if(!$('#prompt')||main.dataset.path!==location.hash)return
 const text=$('#prompt').value
 if(text!==draft){messageRequest=uid();pendingMessage=null}
 draft=text
 setDraft(location.hash,{text:draft,topic,route,project,attachments:attachmentDraft,source_turn:sourceTurnForDraft,request:messageRequest})
}
function newPrompt(t,text,p=''){
 const path='topic/'+t+'/'+uid()
 setDraft('#'+path,{text,topic:t,project:p,route:'codex'})
 go(path)
}
let pendingMessage=null
async function send(confirmed=false,asChat=false){
 if(sending||macStarting||main.inert||main.dataset.path!==location.hash)return
 if(imageAdding)throw Error('Wait for the selected images to finish loading.')
 if(!confirmed){
  let statusRequest=false
  rememberDraft()
  if(!draft.trim()&&!attachmentDraft.length)return $('#prompt').focus()
  if(attachmentDraft.length&&route!=='codex')throw Error('Jarvis cannot read these images. Choose Codex in Assistant preferences, or remove the images.')
  if(!asChat&&!attachmentDraft.length){
   if($('#macOffer'))return
   const suggestion=typeof suggestMacTask==='function'&&suggestMacTask(draft,state.computerApps)
   if(suggestion?.kind==='status'){if(suggestion.state!=='resolved')return deviceWarning(suggestion);statusRequest=true}
   else if(suggestion?.state&&suggestion.state!=='resolved')return deviceWarning(suggestion)
   else if(suggestion)return offerMac(suggestion.apps)
  }
  pendingMessage={chat:chat?.id||'',topic,route:statusRequest?'codex':route,project,text:draft,request:messageRequest||uid(),source_turn:sourceTurnForDraft,handoff:sourceTurnForDraft?draft:''}
  if(pendingMessage.route==='jarvis')return showDialog('Ask Jarvis on the hub?',`<p>Jarvis uses the OpenClaw workspace, which can include your personal records and connected tools. Kinsabots will share the current question, matching Jarvis history, project brief and relevant saved memories.</p><div class="note">${esc(draft)}</div><p>Ask for read-only checks here. Review external actions in their original app.</p>${actionbar('askjarvis','Ask Jarvis')}`)
 }
 if(!pendingMessage)return
 if(confirmed)pendingMessage.confirm='jarvis'
 sending=true
 if($('#prompt'))$('#prompt').disabled=true
 const path=location.hash,submission=pendingMessage
 sendingPath=path
 try{
  submission.attachments=await uploadDraftImages(path)
  const res=await api('ask',submission)
  if(macDrafts.get(path)?.text.trim()===submission.text.trim())macDrafts.delete(path)
  const unchanged=drafts.get(path)?.request===submission.request
  if(unchanged)deleteDraft(path)
  if(pendingMessage===submission)pendingMessage=null
  if(path===location.hash&&unchanged){attachmentDraft=[];sourceTurnForDraft='';messageRequest=uid();go('chat/'+res.chat)}
 }finally{sending=false;sendingPath='';if(path===location.hash&&$('#prompt'))$('#prompt').disabled=false}
}
async function review(brief='',turnId=''){
 sourceTurn=turnId
 options=await api('t3options')
 if(options.mode!=='supervised'||!options.projects.length)return showDialog('T3 reviews unavailable','<p>Check the supervised Kinsabots connection on your hub. Existing reviews are still readable. No review started.</p>'+btn('t3','See T3 Code','t3','solid'))
 showDialog('New T3 review',`<p>Read-only review brief · Supervised Plan mode · GPT-6.3 Astra · maximum effort. Choose the actual T3 project. You handle any permissions inside T3.</p>${select('T3 project','targetProject',opt('','Select a project…','')+options.projects.map(p=>opt(p.id,p.name,null)).join(''))}
 ${field('Only this text goes to the new review','briefText',brief.slice(0,10000),true,10000)}<small>Keep sensitive details and credentials out of this brief.${brief.length>10000?' The original has been shortened.':''}</small>${actionbar('startReview','Start review',uid())}`)
}
const macTitle='OpenClaw hub'
function macMessage(r){
 return `<div role="status" class="deviceResult"><span class="tag ${esc(r.status)}">${esc(({available:'Connected',verified:'Verified',unavailable:'Couldn’t complete',expired:'Expired',cancelled:'Cancelled',observed:'App read',busy:'Busy'})[r.status]||r.status)}</span><p>${esc(r.detail)}</p>${r.host?`<small>${esc(r.host)} · ${esc(new Date().toLocaleTimeString())}</small>`:''}</div>`
}
// The request and approvals are separate. Typing or opening this panel never starts work.
function macRun(t){
 const info=t.computer||JSON.parse(t.links).find(x=>x.apps)||{}
 const active=liveTurn(t), approval=active&&info.approval
 const decided=approval&&lastDecision===approval.challenge
 const events=info.events||[]
 const status=decided?'Decision sent':approval?'Needs approval':({pending:'Starting',running:'Working',done:'Finished',failed:'Failed',interrupted:'Interrupted',stopping:'Stopping',stopped:'Stopped'})[t.status]||t.status
 const visibleApps=(info.apps||[]).join(', ')
 const recent=events.at(-1)
 const expires=Number(approval?.expires)
 const remaining=Math.min(120,Math.max(0,Math.ceil((expires*1000-Date.now()-serverOffset)/1000)))
 return `<section class="macRun" data-run="${esc(t.id)}" aria-label="OpenClaw hub task">
 <div class="row spread"><h3>${icon('hub',18)} Codex on the OpenClaw hub</h3><span class="tag ${approval&&!decided?'approval':esc(t.status)}" role="status">${esc(status)}</span></div>
 <small>${esc(visibleApps||'OpenClaw hub')} · Screenshots ${info.screenshots?'enabled':'off'}</small>
 ${recent?`<p class="macUpdate" role="status">${esc(recent)}</p>`:active?'<p class="macUpdate" role="status">Waiting for Codex on the OpenClaw hub…</p>':''}
 ${events.length>1?`<details class="macSteps"><summary>Earlier steps · ${events.length-1}</summary><ol>${events.slice(0,-1).map(x=>`<li>${esc(x)}</li>`).join('')}</ol></details>`:''}
 ${approval&&!decided?`<div class="macApproval" data-expires="${expires}">
 <b>Review this step on the OpenClaw hub</b>
 <p dir="auto">${esc(approval.detail)}</p>
 <div class="row spread"><small class="timeLeft">${remaining?remaining+'s left':'Expired'}</small>
 <div class="row">${btn('macDecline','Decline','','pill',t.id)+btn('macApprove','Allow once','','solid',t.id)}</div></div></div>`:''}
 ${info.preview||active?`<div class="tools">
 ${info.preview?btn('macShot','View screenshot','hub','pill',t.id):''}
 ${active&&t.status!=='stopping'?btn('macStop','Stop task','stop','text',t.id):''}</div>`:''}
 </section>`
}
function tickApproval(){
 const box=$('.macApproval')
 if(!box)return
 const seconds=Math.min(120,Math.max(0,Math.ceil((Number(box.dataset.expires)*1000-Date.now()-serverOffset)/1000)))
 box.querySelector('.timeLeft').textContent=seconds?seconds+'s left':'Expired'
 if(!seconds)for(const b of box.querySelectorAll('button'))b.disabled=true
}
setInterval(tickApproval,1000)

async function answerMac(action,id){
 if(macDeciding)return
 const t=turn(id)
 if(t?.route!=='computer'||!liveTurn(t))return
 const a=t.computer?.approval
 if(action!=='stop'&&(!a||!a.challenge||lastDecision===a.challenge||a.expires*1000<=Date.now()+serverOffset))return notify('That step has ended. Check for a new request.')
 macDeciding=true
 const box=$('.macApproval')
 if(box)for(const b of box.querySelectorAll('button'))b.disabled=true
 try{
  await api('computer',{action,id,...(action==='stop'?{}:{challenge:a.challenge})},AbortSignal.timeout(16000))
  if(a)lastDecision=a.challenge
  if(box?.isConnected)box.textContent=action==='stop'?'Stopping the task…':action==='allow'?'Decision sent. Waiting for the OpenClaw hub…':'Declined. Waiting for the OpenClaw hub…'
 }catch(ex){
  if(box?.isConnected)for(const b of box.querySelectorAll('button'))b.disabled=false
  throw ex
 }finally{
  macDeciding=false
  poll()
 }
}

async function showMacShot(id){
 const ticket=uid()
 showDialog('App screenshot',`<p id="loadingShot" data-ticket="${ticket}" role="status">Getting the latest image from the OpenClaw hub…</p>`)
 try{
  const shot=await api('computer',{action:'preview',id},AbortSignal.timeout(16000))
  if(!modal.open||$('#loadingShot')?.dataset.ticket!==ticket)return
  if(!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(shot.image))throw Error('The screenshot is no longer available.')
  showDialog('App screenshot',`<small>Latest capture · OpenClaw hub</small><img class="macImage" alt="App window on the OpenClaw hub" src="${esc(shot.image)}"><small>Images are temporary. A new task may replace this one.</small><div class="actions">${btn('close','Done','','solid')}</div>`)
 }catch(ex){
  if(modal.open&&$('#loadingShot')?.dataset.ticket===ticket)$('#loadingShot').textContent=ex.message
 }
}
function readMacDraft(){
 return {text:$('#macTask').value,apps:Array.from(modal.querySelectorAll('[name=macApp]:checked'),x=>x.value),screenshots:$('#macScreens').checked}
}
function saveMacDraft(changed=true){
 if(!$('#macTask'))return
 const d=readMacDraft()
 if(changed){
  macDrafts.set(location.hash,d)
  $('#operatorNote').value=d.text
 }
 const example=$('[data-act=macExample]')
 if(example)example.hidden=!!d.text.trim()
 const options=modal.querySelectorAll('[name=macApp]')
 for(const box of options)box.disabled=!box.checked&&d.apps.length>=4
 $('#macCount').textContent=d.apps.length+'/4'
}
function taskForm(){
 const apps=state.computerApps||[]
 if(!apps.length)return '<p>Computer tasks are unavailable. You can still check the connection below.</p>'
 const d=macDrafts.get(location.hash)||{text:$('#prompt')?.value||'',apps:[],screenshots:false}
 return `<div class="macForm">
 <label class="field">What should Codex do on the OpenClaw hub?
 <textarea id="macTask" rows="3" maxlength="6000" placeholder="Check the next event on my Calendar…">${esc(d.text)}</textarea></label>
 ${apps.includes('Calculator')?btn('macExample','Try a Calculator example','plus','text'):''}
 <fieldset class="macChooser"><legend>Choose up to 4${apps.length>4?' of '+apps.length:''} apps <span id="macCount">0/4</span></legend>
 <div class="macGrid">${apps.map(x=>`<label><input type="checkbox" name="macApp" value="${esc(x)}"${d.apps.includes(x)?' checked':''}><span>${esc(x)}</span></label>`).join('')}</div></fieldset>
 <label class="macScreens"><input type="checkbox" id="macScreens"${d.screenshots?' checked':''}><span>Allow app screenshots<small>Codex can see up to five app images. These may include private information.</small></span></label>
 <button class="solid" id="macReview" type="button" data-act="macReview" disabled>Review task ${icon('next',16)}</button></div>`
}
function macExample(){
 if($('#macTask').value.trim())return
 $('#macTask').value='Read the current number in Calculator. Tell me what it shows without pressing any keys.'
 for(const box of modal.querySelectorAll('[name=macApp]'))box.checked=box.value==='Calculator'
 saveMacDraft()
}
function macRequest(d){
 return {action:'start',confirm:'hub',device:'openclaw',text:d.text.trim(),topic,project,chat:chat?.id||'',
         apps:d.apps,screenshots:d.screenshots,request:uid()}
}
function dismissMacOffer(){
 $('#macOffer')?.remove()
 if(macPending?.inline)macPending=null
}
function currentOffer(id){
 const p=macPending, t=p?.task
 return p?.inline&&t.request===id&&p.path===location.hash&&p.route===route&&t.topic===topic&&
  t.project===project&&t.chat===(chat?.id||'')&&t.text===$('#prompt')?.value.trim()&&
  $('#macOffer')?.dataset.request===id
}
async function offerMac(apps){
 const task=macRequest({text:draft,apps,screenshots:false})
 const id=task.request, busy=macActivity()
 const choose=!apps.length||apps.length>4
 const pending=macPending={task,path:location.hash,route,inline:true,ready:false}
 const heading=!choose?'Use '+apps.join(', ')+' on your OpenClaw hub?':'Use your OpenClaw hub?'
 const detail=busy?'Finish the current Mac task before starting another.':choose?'Choose one to four apps for this task.':
  'Codex sees this message, the '+title(topic)+' role and approved app content. Screenshots are off. History and memories stay private.'
 const action=busy?btn('chat','View current task','','pill',busy.chat):
  btn('macAdjust',choose?'Choose apps':'Change apps','',choose?'solid':'pill',id)+
  (choose?'':`<button type="button" class="solid" data-act="macStart" data-id="${id}" disabled>Start task</button>`)
 $('#compose').insertAdjacentHTML('beforeend',`<section id="macOffer" data-request="${id}" aria-label="Review Mac task" aria-live="polite">
  <div class="row spread"><h3>${esc(heading)}</h3>${mini('macDismiss','close','Cancel and keep draft',id)}</div>
  <small>${esc(detail)}</small><small role="status"></small>
  <div class="tools">${btn('macAsChat','Send as chat','','text',id)}${action}</div></section>`)
 const card=$('#macOffer')
 card.scrollIntoView({block:'nearest'})
 if(busy||choose)return
 const status=card.querySelector('[role=status]')
 status.textContent='Checking the MacBook…'
 const r=await checkMac()
 if(!currentOffer(id))return
 pending.ready=r.status==='available'
 status.textContent=pending.ready?'':r.detail||'The MacBook is unavailable.'
 const start=card.querySelector('[data-act=macStart]')
 if(pending.ready)start.disabled=false
 else start.outerHTML=btn('macRetry','Check again','','pill',id)
}
function changeOffer(action,id){
 if(macStarting||!currentOffer(id))return
 const {task}=macPending
 dismissMacOffer()
 if(action==='macDismiss')return $('#prompt').focus()
 if(action==='macAsChat')return send(false,true)
 if(action==='macRetry')return offerMac(task.apps)
 macDrafts.set(location.hash,{text:task.text,apps:task.apps.length>4?[]:task.apps,screenshots:false})
 return mac()
}
async function checkMac(){
 try{return await api('desktop',{action:'check'},AbortSignal.timeout(12000))}
 catch(ex){return {status:'unavailable',detail:ex.message}}
}
function reviewMac(){
 if(macStarting)return
 saveMacDraft()
 const d=readMacDraft()
 const input=$('#macTask')
 const text=d.text.trim()
 if(!text||d.text.length>6000){
  input.focus()
  throw Error(text?'Shorten your task to 6,000 characters.':'Enter a task, or try the Calculator example.')
 }
 if(!d.apps.length||d.apps.length>4)throw Error('Choose one to four apps for this task.')
 const task=macRequest(d)
 macPending={task,path:location.hash}
 showDialog('Review task',`<p class="macDestination">${icon('hub',18)} OpenClaw hub</p>
 <div class="note" dir="auto">${esc(text)}</div>
 <dl class="macSummary"><dt>Specialist</dt><dd>${esc(title(topic))}</dd><dt>Apps</dt><dd>${esc(d.apps.join(', '))}</dd><dt>Screenshots</dt><dd>${d.screenshots?'Selected apps only':'Off'}</dd></dl>
 <p>Codex gets this instruction, the specialist’s role and approved app content${d.screenshots?', including screenshots':''}. Chat history and saved memories stay out of this request.</p>
 <small>Review requests here while the task runs. Your instruction and final reply stay in this chat.${d.screenshots?' The latest screenshot is temporary and expires within 10 minutes of completion or when another task starts.':''}</small>
 <div class="actions">${btn('mac','Edit task','back','pill')+btn('macStart','Start task','hub','solid',task.request)}</div>`)
}
async function startMac(id){
 const pending=macPending
 if(macStarting||!pending||id!==pending.task.request||location.hash!==pending.path)return
 if(pending.inline){
  if(!currentOffer(id)||!pending.ready||modal.open)return
 }else if(!modal.open)return
 macStarting=true
 try{
  const {task,path}=pending
  const res=await api('computer',task,AbortSignal.timeout(20000))
  if(macPending!==pending)return notify('Task started on the OpenClaw hub. Open Chats to follow it.')
  macPending=null
  if(!pending.inline||macDrafts.get(path)?.text.trim()===task.text)macDrafts.delete(path)
  if(drafts.get(path)?.text.trim()===task.text)deleteDraft(path)
  if(location.hash===path&&(pending.inline||modal.open&&modal.querySelector('[data-act=macStart]')))go('chat/'+res.chat)
  else notify('Task started on the OpenClaw hub. Open Chats to follow it.')
 }finally{macStarting=false}
}
async function mac(){
 if(macStarting)return
 dismissMacOffer()
 const job=uid()
 const previous=state.probes.find(x=>x.key==='desktop')
 const busy=macActivity()
 const otherTurn=chat?.turns.some(liveTurn)
 showDialog(macTitle,`<div class="macTarget">
 <div id="targetStatus" data-job="${job}" role="status">Checking the OpenClaw hub…</div>
 <small>Apps open on the OpenClaw hub. Results appear here on this device.</small></div>
 ${busy?macAttention():otherTurn?'<p>Wait for the current reply to finish before starting a task in this chat.</p>':chat?.archived?'<p>Restore this conversation to start a task here.</p>':taskForm()}
 <details class="macExtras"><summary>View the whole desktop</summary>
 ${/KinsabotsViewer\/1\.1/.test(navigator.userAgent)?'<p><a class="pill screenOpen" href="/open-hub">Open Apple Screen Sharing '+icon('arrow',16)+'</a></p><p>Sign in to the OpenClaw hub in the Mac window if asked. You can also use New Connection with this address.</p>':'<p>On your personal Mac, open Screen Sharing, choose New Connection and enter this address.</p>'}
 <div class="macHost"><code>${esc(location.hostname)}</code>${btn('macAddress','Copy','copy','text')}</div>
 <p>Choose Standard, then View → Switch to Observe Mode to watch. This view stays in Screen Sharing. Codex only gets the selected app content.</p></details>
 <details class="macExtras"><summary>Connection and Calculator checks</summary>
 <div id="targetCheck"></div>
 <div id="macControls" hidden>
 <h3>Try one key in Calculator</h3><p>Leave the hub idle for 10 seconds. The test enters 7 when the display shows 0. It clears 7 or 5,017 back to 0. Other values stay untouched.</p>
 ${btn('keyTest','Test one key','hub','pill')}
 <details><summary>Full Calculator test</summary><p>Enter 173 × 29 and check for 5,017. This can take two minutes and ask for each key.</p>
 ${btn('calc','Calculator test','hub','pill')}</details>
 <hr><h3>Read an app window</h3>
 ${select('App on the OpenClaw hub','inspectTarget',state.desktopApps.map(x=>opt(x,x,'Clock')).join(''))}
 <p>Show this app’s visible text here once. It may include private information.</p>
 ${btn('inspect','Read app window','memory','pill')}</div>
 ${previous?.status==='unavailable'?`<details><summary>Last unsuccessful check · ${stamp(previous.checked)}</summary>${esc(previous.detail)}</details>`:''}</details>
 <details class="macExtras"><summary>Copy a task to ChatGPT Remote</summary><p>Paste these instructions into a ChatGPT Remote session on the OpenClaw hub. Copying alone runs nothing.</p>
 ${field('Instructions','operatorNote',macDrafts.get(location.hash)?.text||$('#prompt')?.value||'',true,6000)}${btn('handoff','Copy instructions','copy','pill')}</details>`)
 saveMacDraft(false)
 const r=await checkMac()
 if(!modal.open||$('#targetStatus')?.dataset.job!==job)return
 const ready=r.status==='available'
 $('#targetStatus').innerHTML=ready?'<b>Connected</b>':macMessage(r)+btn('mac','Check again','','pill')
 $('#targetCheck').innerHTML=macMessage(r)
 $('#macControls').hidden=!ready||!!busy
 if($('#macReview'))$('#macReview').disabled=!ready
}
function desktopResult(r){
 if(r.status==='approval_required'){
  challenge=r.challenge;permissionStep=r.step
  const deadline=Date.now()+Math.min(Number(r.expires_in)||60,60)*1000
  showDialog('Permission on OpenClaw hub',`<p class="note">${esc(r.detail)}</p><small id="countdown"></small><div class="actions">${btn('deny','Decline','','pill')+btn('allow','Allow once','','solid')}</div>`)
  const tick=()=>{
   const remaining=Math.ceil((deadline-Date.now())/1000)
   if(!$('#countdown')||!modal.open){clearInterval(expiryTimer);return}
   if(remaining<=0)return desktopResult({status:'expired',detail:'This step expired. No further actions will run. Check the display before trying again.'})
   $('#countdown').textContent='This step only · '+remaining+' seconds left'
  }
  expiryTimer=setInterval(tick,1000);tick();return
 }
 challenge=null
 return showDialog(macTitle,`${macMessage(r)}${r.snapshot?`<pre>${esc(r.snapshot)}</pre>`:''}<div class="actions">${btn('mac','Mac actions','','pill')+btn('close','Done','','solid')}</div>`)
}
async function macAction(a){
 if(a==='calc')return showDialog('Test Calculator on the OpenClaw hub?',`<p>This replaces any calculation currently on the hub’s display. Leave the OpenClaw hub idle for 10 seconds. You can keep using your personal Mac.</p><p>The test enters 173 × 29 and shows the result here. Expect separate requests for the window, each key and verification. You can stop at any step.</p><div class="actions">${btn('mac','Back','','pill')+btn('runCalc','Clear & run on hub','','solid')}</div>`)
 const target=$('#inspectTarget')?.value
 const token=challenge;challenge=null
 const action=a==='runCalc'?'calculator':a
 const job=uid()
 const approved=({input:'Sending the approved key to Calculator',result:'Verifying the Calculator display'})[permissionStep]||'Checking the app window'
 const progress={keyTest:'Opening Calculator',calculator:'Opening Calculator',inspect:'Opening '+target,allow:approved,deny:'Declining access'}
 showDialog(macTitle,`<p role="status" id="waiting" data-job="${job}">${esc(progress[action])} on the OpenClaw hub…</p><small>${action==='allow'&&permissionStep==='input'?'Allow up to 10 seconds for the hub to become idle. ':''}Keep this window open to see the result.</small>`)
 let r
 try{r=await api('desktop',{action,challenge:token,app:target,confirm:action,replaceDisplay:a==='runCalc',clearTestResult:a==='keyTest'},AbortSignal.timeout(36000))}
 catch(ex){r={status:'unavailable',detail:ex.message}}
 if(!modal.open||$('#waiting')?.dataset.job!==job){
  if(r.challenge)api('desktop',{action:'deny',challenge:r.challenge}).catch(()=>{})
  return
 }
 if(action!=='check'&&r.host&&['verified','observed','unavailable'].includes(r.status)){
  const last={key:'desktop',status:r.status,detail:r.detail,checked:Date.now()/1000}
  state.probes=state.probes.filter(p=>p.key!=='desktop').concat(last)
 }
 desktopResult(r)
}
modal.addEventListener('close',()=>{
 if(modal.open)return
 clearInterval(expiryTimer)
 if(challenge){const token=challenge;challenge=null;api('desktop',{action:'deny',challenge:token}).catch(()=>{})}
 if(!modal.open)modal.replaceChildren()
})
async function edit(kind,data,dest){
 const result=await api('edit',{kind,...data})
 close()
 if(dest)go(dest+result.id)
 else await load(false)
 return result
}
async function act(a,id){
 if(a==='specialistContinue'&&embeddedLibrary&&chat?.id===id&&chat.topic!=='main'){specialistContinuation=id;return load(false)}
 if(a==='mobileMain'&&embeddedLibrary){libraryMessage('kinsabots:main');return}
 if(a==='discussProject'){const p=projectBy(id);if(p&&embeddedLibrary)libraryMessage('kinsabots:discuss',{project:{id:p.id,name:p.name}});else if(p)location.href='./#main?project='+encodeURIComponent(p.id);return}
 if(['chat','list','thread'].includes(a))return go(a+'/'+encodeURIComponent(id))
 if(['tasks','t3','hub','history','reviews'].includes(a))return go(a)
 if(a==='projectRefresh'&&view==='brief')return load(false)
 if(a==='knowledgeReview')return go('review/'+id)
 if(a==='agents')return go(a)
 if(a.startsWith('agent'))return agentsUI.action(a,id)
 if(a.startsWith('task'))return taskboardUI.action(a,id)
 if(a.startsWith('plan'))return planningUI.action(a,id)
 if(a.startsWith('gmail'))return gmailConnectionUI.action(a)
 if(a.startsWith('ws'))return workspaceSearchUI.action(a,id)
 if(a.startsWith('ml'))return memoryLibraryUI.action(a,id)
 if(a.startsWith('dev'))return devicesUI.action(a,id)
 if(a.startsWith('daily'))return dailyAction(a,id)
 if(a.startsWith('tax'))return taxAction(a)
 if(a.startsWith('knowledge'))return knowledgeAction(a)
 if(['calc','runCalc','keyTest','allow','deny','inspect'].includes(a))return macAction(a)
 const x=note(id)
 switch(a){
 case 'close':return close()
 case 'dismissDestination':dismissMacOffer();return $('#prompt')?.focus()
 case 'addContext':return showContextMenu()
 case 'inspectMemory':{const m=note(id);return showDialog('Memory source',m?`<p>${esc(m.source)} · ${esc(stamp(m.updated))} · Revision ${m.rev}</p><p>${esc(nameFor(m.scope))} · ${esc(m.kind||'reference')}</p><div class="note">${esc(m.body)}</div><a href="#memory">Open Memory</a>`:'<p>This memory was removed or is no longer available. The reference records the revision used at the time.</p>')}
 case 'preferences':return showPreferences()
 case 'savePreferences':{
  const next=$('#assistantPreference').value
  if(attachmentDraft.length&&next!=='codex')throw Error('These images require Codex. Remove them before choosing Jarvis.')
  if(route!==next)messageRequest=uid();route=next;if($('#defaultAssistant').checked){preferredRoute=next;try{localStorage.setItem('kinsabots.route',next)}catch{}}
  rememberDraft();close();return load(false)}
 case 'pickImage':close();return $('#imagePicker').click()
 case 'chooseProject':{
  if(chat)return showDialog('Project context',`<p>This conversation keeps its original project: <b>${esc(project?nameFor(project):'No project')}</b>.</p><p>Start from a project to create a conversation with that context.</p>${btn('close','Close','','solid')}`)
  return showDialog('Project context',select('Optional project','projectChoice',opt('','No project',project)+state.projects.map(p=>opt(p.id,p.name,project)).join(''))+actionbar('setProject','Use project'))}
 case 'setProject':project=$('#projectChoice').value;messageRequest=uid();rememberDraft();close();return load(false)
 case 'clearProject':if(!chat){project='';messageRequest=uid();rememberDraft();return load(false)}return
 case 'clearSource':sourceTurnForDraft='';messageRequest=uid();rememberDraft();return load(false)
 case 'retryImage':return uploadDraftImages(location.hash)
 case 'removeImage':{
  if(sending||imageUploads.has(location.hash))throw Error('Wait for the image upload or message submission to finish.')
  const a=attachmentDraft.find(a=>a.id===id)
  if(a?.status==='uploaded')await api('attachment',{action:'delete',id})
  attachmentDraft=attachmentDraft.filter(a=>a.id!==id);imageFiles.delete(id);writeLocal('images',id,null,true)
  messageRequest=uid();rememberDraft();return renderAttachmentDrafts()}
 case 'viewImage':{
  const a=chat.turns.flatMap(t=>t.attachments||[]).find(a=>a.id===id)
  if(!a||a.deleted)throw Error('This image has been deleted.')
  return showDialog(a.name,`<img class="fullAttachment" src="${esc(a.url)}" alt="${esc(a.name)}"><p class="muted">Saved with this conversation on the hub. Deleting removes it from future access; prior backups may retain a copy.</p>${btn('confirmImageDelete','Delete image','','pill',id)}`)}
 case 'confirmImageDelete':return showDialog('Delete this image?',`<p>It will no longer open on any device or be sent in future requests. Previous backups and provider history may retain it.</p>${actionbar('deleteImage','Delete image',id)}`)
 case 'deleteImage':await api('attachment',{action:'delete',id});close();return load(false)

 case 'reload':return load(false)
 case 'newchat':return showDialog('New specialist conversation',select('Choose a topic','newSpecialist',topics.slice(1).map(t=>opt(t,title(t),'music')).join(''))+'<p>This creates a separate specialist conversation. Main stays ongoing.</p>'+actionbar('startSpecialist','Open specialist draft'))
 case 'startSpecialist':{const t=$('#newSpecialist').value;if(!topics.slice(1).includes(t))throw Error('Choose a specialist topic.');close();return newPrompt(t,'')}
 case 'search':go('search');return
 case 'role':return showDialog(title(id),`<p>${esc(state.roles[id])}</p>${btn('memorize','New memory','plus','pill',id)}${memoryRows(state.memory.filter(m=>[id,'shared'].includes(m.scope)))}`)
 case 'starter':return id==='music'?newPrompt('music','What should I listen for when comparing two takes?','studio'):newPrompt('health','Help me plan a grocery trip. Ask which store and what I need, then give me one checkbox list.','food')
 case 'askjarvis':return send(true)
 case 'stop':
  if(turn(id)?.route==='computer')return answerMac('stop',id)
  await api('stop',{id});return load(false)
 case 'copy':return copy(turn(id).answer)
 case 'address':return copy(location.origin)
 case 'threadcopy':return copy(selected.result)
 case 'share':{
  sourceTurn=id
  if(embeddedLibrary)return showDialog('Continue with Jarvis',field('Review the excerpt','handover',turn(id).answer.slice(0,8000),true,8000)+'<p>This adds the reviewed excerpt and its source link to your Main draft. Edit it before sending.</p>'+actionbar('mobileHandover','Add to Main draft'))
  return showDialog(turn(id).topic==='main'?'Share with a specialist':'Continue in Kinsabots',select('Kinsabots destination','specialist',topics.map(t=>opt(t,t==='main'?'Main (Kinsabots)':title(t),'main')).join(''))+field('Review the handoff','handover',turn(id).answer.slice(0,8000),true,8000)+'<p>This opens a Kinsabots draft with the original exchange linked. Your ongoing OpenClaw conversation remains separate. Edit the draft before sending; no work starts here.</p>'+actionbar('handover','Open Kinsabots draft'))}
 case 'handover':{
  const t=$('#specialist').value,text=$('#handover').value,path='#topic/'+t+'/'+uid()
  setDraft(path,{text,topic:t,project,route:'codex',attachments:[],source_turn:sourceTurn,request:uid()})
  return go(path.slice(1))}
 case 'mobileHandover':{
  if(!embeddedLibrary||!chat)return
  const text=$('#handover').value.trim();if(!text)return notify('Add an excerpt first.')
  libraryMessage('kinsabots:handoff',{text:text.slice(0,8000),source:{label:chat.title.slice(0,150),route:'chat/'+encodeURIComponent(chat.id)}})
  close();return}
 case 'rename':return showDialog('Chat options',field('Name','chatName',chat.title,false,150)+`<div class="actions">${btn('archive','Archive','','pill')+btn('renamed','Save','','solid')}</div>`)
 case 'renamed':return edit('chat',{id:chat.id,title:$('#chatName').value})
 case 'archive':await api('edit',{kind:'chat',id:chat.id,archived:true});return go('history')
 case 'restore':return edit('chat',{id,archived:false})
 case 'projectedit':case 'newproject':{
  const p=projectBy(id)
  return showDialog(p?'Edit shared brief':'Create project',field('Project','pname',p?.name||'',false,80)+field('Brief for all topics on this project','pbrief',p?.brief||'',true,4000)+'<small>Leave private topic details out of the shared brief.</small>'+actionbar('writeProject','Save project',id))}
 case 'writeProject':return edit('project',{...(id?{id,rev:projectBy(id).rev}:{}),name:$('#pname').value,brief:$('#pbrief').value},'brief/')
 case 'continue':{
   const text='Review this T3 result. What changed and what should we do next?\n\n'+selected.result.slice(0,12000)
   setDraft('#chat/'+id,{text,topic:'code',route:'codex',project:state.chats.find(c=>c.id===id)?.project||''})
   return go('chat/'+id)}
 case 'threadask':return newPrompt('code','Review this T3 result and identify the next step.\n\n'+selected.result.slice(0,12000))
 case 'threadsave':return memDialog('code',selected.result,'T3 · '+selected.title.slice(0,130))
 case 't3send':return review(turn(id).answer,id)
 case 'review':return review(projectBy(id)?.brief||'')
 case 'startReview':{
  if(!$('#targetProject').value)return notify('Choose the T3 project first.')
  const d=await api('launch',{confirm:'supervised',chat:chat?.id||'',brief:project,turn:sourceTurn,prompt:$('#briefText').value,project:$('#targetProject').value,request:id})
  notify('Review submitted. Check the linked T3 thread for approvals.')
  return go(d.thread?'thread/'+encodeURIComponent(d.thread):'t3')}
 case 'mac':return mac()
 case 'macAddress':return copy(location.hostname)
 case 'macExample':return macExample()
 case 'macReview':return reviewMac()
 case 'macStart':return startMac(id)
 case 'macDismiss':case 'macAsChat':case 'macAdjust':case 'macRetry':return changeOffer(a,id)
 case 'macApprove':return answerMac('allow',id)
 case 'macDecline':return answerMac('deny',id)
 case 'macStop':return answerMac('stop',id)
 case 'macShot':return showMacShot(id)
 case 'handoff':if(!$('#operatorNote').value.trim())throw Error('Enter instructions to copy.');await copy('On the OpenClaw hub only, '+$('#operatorNote').value.trim()+'\nConfirm the target first. Stop if unavailable. Report visible evidence and ask before any external or irreversible action.');if($('#operatorNote')){const b=modal.querySelector('[data-act=handoff]');if(b)b.textContent='Copied · paste into ChatGPT'}return
 case 'newRoutine':return showDialog('Schedule a private brief',field('Title','rname','Daily wrap-up',false,100)+select('Topic','rtopic',topics.map(t=>opt(t,title(t),'main')).join(''))+select('Repeat','rdays',days.map((d,i)=>opt(i-1,d,-1)).join(''))+'<label class="field">Time on your hub<input type="time" id="rtime" value="19:00"></label>'+field('Instructions','rprompt','Summarize what changed, what I decided and the next useful step.',true,1800)+'<p>Each run uses your Codex subscription. It shares up to five recent Codex exchanges in this topic and its applicable saved memories. It cannot run tools. Missed runs expire after 30 minutes. Nothing is sent to other people.</p>'+actionbar('createRoutine','Enable briefing'))
 case 'createRoutine':{
  const [h,m]=$('#rtime').value.split(':').map(Number)
  await api('routine',{confirm:'create',name:$('#rname').value,prompt:$('#rprompt').value,topic:$('#rtopic').value,weekday:Number($('#rdays').value),minute:h*60+m})
  close();return load(false)}
 case 'endRoutine':return showDialog('Remove this briefing?','<p>Existing chats will remain. New runs will stop.</p>'+actionbar('deleteRoutine','Remove',id))
 case 'deleteRoutine':case 'toggleRoutine':await api('routine',{id,rev:state.briefs.find(b=>b.id===id).rev,remove:a==='deleteRoutine'});close();return load(false)
 case 'probe':await api('refresh');await load(false);return notify('Updated hub checks.')
 case 'memorize':return memDialog(id||'main')
 case 'correct':return memDialog(x.scope,x.body,x.source,id)
 case 'save':return memDialog(turn(id).topic,turn(id).answer,chat.title.slice(0,95)+' · '+stamp(turn(id).created),'',id)
 case 'writeNote':{
  const draft={scope:$('#audience').value,body:$('#body').value,source_label:$('#source').value,memory_kind:$('#memoryKind').value}
  if(!draft.body.trim())throw Error('Add the note you want to remember.')
  const payload={action:'stage',request:uid(),operation:x?'update':'create',draft}
  if(x)payload.target={id:x.id,expected_rev:x.rev}
  if(memorySourceTurn)payload.source_refs=[{kind:'turn',id:memorySourceTurn}]
  const result=await api('knowledge-proposal',payload)
  close();return go('review/'+(result.proposal||result).id)}
 case 'undo':return edit('memory',{id,rev:x.rev,undo:true})
 case 'propose':return showDialog('Propose to Obsidian?',`<p>This stages a copy in 00 Inbox for review. Your canonical notes stay unchanged.</p><div class="note">${esc(x.body)}</div>${actionbar('stage','Stage proposal',id)}`)
 case 'stage':await api('proposal',{id,rev:x.rev});close();await load(false);return notify('Proposal saved to 00 Inbox.')
 case 'forget':return showDialog('Forget this memory?',`<p>All app revisions will be removed from future memory. Past chats, previous backups and vault copies remain.</p><div class="note">${esc(x.body)}</div>${actionbar('forgetYes','Forget',id)}`)
 case 'forgetYes':{const result=await api('knowledge-proposal',{action:'stage',request:uid(),operation:'forget',target:{id:x.id,expected_rev:x.rev}});close();return go('review/'+(result.proposal||result).id)}
 case 'groceries':return go('list')
 case 'trip':return tripDialog()
 case 'edittrip':return tripDialog(currentList())
 case 'makeList':{
  const lines=turn(id).answer.split('\n'),matches=lines.filter(l=>/^\s*[-*] /.test(l))
  return tripDialog(null,(matches.length?matches:lines).map(l=>l.replace(/^\s*[-*]\s+(\[.\]\s+)?/,'').replaceAll('**','')).join('\n'))}
 case 'writeList':{
  const l=id?currentList():null
  const items=$('#items').value.split('\n').map(x=>x.trim()).filter(Boolean).map(text=>({text,checked:l?.items.some(i=>i.text===text&&i.checked)||false}))
  return edit('list',{...(l||{}),title:$('#listTitle').value,store:$('#store').value,items},'list/')}
 case 'doneList':return edit('list',{...currentList(),done:!currentList().done})
 }
}

document.addEventListener('click',async e=>{
 const link=e.target.closest('a[href]')
 if(embeddedLibrary&&link&&state?.chiefOfStaff?.url&&link.href===state.chiefOfStaff.url){e.preventDefault();libraryMessage('kinsabots:main');return}
 if(link&&!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey&&
    !link.hasAttribute('target')&&!link.hasAttribute('download')&&!link.relList.contains('external')){
  const destination=new URL(link.href,location.href)
  if(destination.hash&&destination.origin===location.origin&&destination.pathname===location.pathname&&destination.search===location.search){
   e.preventDefault()
   return go(destination.hash.slice(1))
  }
 }
 const b=e.target.closest('[data-act]')
 if(!b||b.disabled)return
 // A disabled filter loses focus before load() captures the selected control.
 if(b.dataset.act==='mlSource')b.focus({preventScroll:true})
 else b.disabled=true
 try{await act(b.dataset.act,b.dataset.id)}
 catch(ex){fail(ex);if(modal.open){
  modal.querySelector('.error')?.remove()
  const err=document.createElement('p');err.className='error';err.textContent=ex.message
  modal.querySelector('.panel')?.append(err);modal.scrollTop=modal.scrollHeight
 }} finally{b.disabled=false}
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 try{
 if(e.target.id==='compose')return await send()
 if(e.target.id==='find'){
  const q=$('#query').value.trim();$('#matches').textContent='Searching current vault notes and the decision log…';let r;try{r=await api('search',{q})}catch(ex){if($('#matches'))$('#matches').textContent=ex.message;return}
  if(!$('#matches')||$('#query').value.trim()!==q)return
  $('#matches').innerHTML=`<div class="sub"><h2>Vault & decisions · ${r.length}</h2>${btn('reload','Clear','','pill')}</div>${r.map(x=>`<div class="note"><b>${esc(x.source)}</b><p>${esc(x.text)}</p></div>`).join('')||'<p>No matching vault records.</p>'}`
  $('#memories').innerHTML=memoryRows(state.memory.filter(m=>(m.body+' '+m.source).toLowerCase().includes(q.toLowerCase())))
 }
 }catch(ex){fail(ex)}
})
document.addEventListener('input',e=>{
 if(e.target.id==='prompt'){dismissMacOffer();rememberDraft()}
 if(e.target.id==='macTask')saveMacDraft()
 if(e.target.id==='filter')document.querySelectorAll('#threads .item').forEach(x=>x.hidden=!x.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
})
document.addEventListener('change',async e=>{
 const b=e.target
 if(b.id==='imagePicker'){try{await addImages(b.files)}catch(ex){fail(ex)}finally{b.value=''}return}
 if(b.matches('[name=macApp],#macScreens'))saveMacDraft()
 if(b.id==='route')route=b.value
 if(b.id==='project')project=b.value
 if(b.id==='who')topic=b.value
 if(['who','route','project'].includes(b.id)){
  dismissMacOffer();rememberDraft();$('#scope').innerHTML=hint();if(!chat)$('#prompt').placeholder=prompts[topic]
 }
 if(b.matches('[data-item]')){
  const l=currentList(),items=l.items.map((x,j)=>j===Number(b.dataset.item)?{...x,checked:b.checked}:x)
  document.querySelectorAll('[data-item]').forEach(x=>x.disabled=true)
  try{await edit('list',{...l,items})}catch(ex){await load(false);fail(ex)}
 }
})
document.addEventListener('keydown',e=>{
 if(e.target.id==='prompt'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&(!matchMedia('(pointer:coarse)').matches||e.metaKey||e.ctrlKey)){
  e.preventDefault();if(!$('#compose [data-act="stop"]'))send().catch(fail)
 }
 if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();go('search')}
})
document.addEventListener('paste',e=>{
 if(e.target.id!=='prompt')return
 const files=Array.from(e.clipboardData?.items||[]).filter(i=>i.kind==='file').map(i=>i.getAsFile()).filter(Boolean)
 if(files.length){e.preventDefault();addImages(files).catch(fail)}
})
document.addEventListener('dragover',e=>{if(e.target.closest('#compose')&&Array.from(e.dataTransfer?.types||[]).includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy'}})
document.addEventListener('drop',e=>{if(e.target.closest('#compose')&&e.dataTransfer?.files.length){e.preventDefault();addImages(e.dataTransfer.files).catch(fail)}})
window.addEventListener('popstate',routeFromHistory)
window.addEventListener('hashchange',routeFromHistory)
async function prepareLibraryRefresh(){
 const gmail=gmailConnectionUI.prepareRefresh();if(gmail.safe===false)return gmail
 if(modal.open)return {safe:false,reason:'Finish or close the open editor before refreshing.'}
 if(sending||imageAdding||macStarting||macDeciding||knowledgeBusy||dailyBusy||$('#macOffer'))return {safe:false,reason:'Wait for the current action to finish before refreshing.'}
 const task=await taskboardUI.prepareRefresh?.();if(task?.safe===false)return task
 saveProposalDraft();saveDailyDraft();rememberDraft()
 if(window.demoCall)return {safe:true}
 if(draftStorageFailed||!draftDatabase)return {safe:false,reason:'Draft storage is unavailable. Keep this window open until your work is saved.'}
 const persisted=await new Promise(resolve=>{try{const tx=draftDatabase.transaction(['drafts','images'],'readonly');tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false)}catch{resolve(false)}})
 return persisted&&!draftStorageFailed?{safe:true}:{safe:false,reason:'Drafts could not be verified on this device. Keep this window open.'}
}
let polling=false
async function poll(){
 if(polling||document.hidden||!embeddedVisible||modal.open||!state||sending||macStarting||macDeciding||$('#macOffer')||main.inert)return
 polling=true
 const version=epoch
 try{
  if(view==='agents')return await agentsUI.poll(version)
  if(chat){
   const data=await api('chat',{id:chat.id})
   if(version!==epoch||modal.open||$('#macOffer')||macDeciding)return
   if(JSON.stringify(data.reviews)!==JSON.stringify(chat.reviews)||data.turns.length!==chat.turns.length||data.turns.at(-1)?.status!==chat.turns.at(-1)?.status||data.title!==chat.title||data.archived!==chat.archived){
    const focused=document.activeElement?.id==='prompt',atEnd=window.innerHeight+window.scrollY>=document.body.offsetHeight-150
    await load(false)
    if(focused)$('#prompt')?.focus({preventScroll:true})
    if(atEnd)window.scrollTo(0,document.documentElement.scrollHeight)
   }else{
    // Keep the composer, its selection and unsent text in place while tasks advance.
    data.turns.forEach((t,i)=>{
     if(t.route!=='computer'||JSON.stringify(t.computer)===JSON.stringify(chat.turns[i]?.computer))return
     const panel=Array.from(main.querySelectorAll('.macRun')).find(el=>el.dataset.run===t.id)
     if(!panel)return
     const follow=window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-150
     chat.turns[i]=t
     const task=state.activity.find(x=>x.id===t.id)
     if(task&&task.needsApproval!==!!t.computer?.approval){
      task.needsApproval=!!t.computer?.approval
      chrome()
     }
     const expanded=panel.querySelector('.macSteps')?.open
     panel.outerHTML=macRun(t)
     const newPanel=Array.from(main.querySelectorAll('.macRun')).find(el=>el.dataset.run===t.id)
     if(expanded&&newPanel?.querySelector('.macSteps'))newPanel.querySelector('.macSteps').open=true
     tickApproval()
     if(follow)window.scrollTo(0,document.documentElement.scrollHeight)
    })
   }
  }else if(view==='thread'&&['running','waiting','queued','idle'].includes(selected?.status))await load(false)
  else if(view==='home'||view==='list'||view==='brief'||view==='hub'||view==='history'||view==='project'||view==='t3'||view==='reviews'||view==='memory'){
   if(document.activeElement?.matches('input,textarea,select'))return
   const a=await api('state')
   if(version!==epoch||modal.open||$('#macOffer')||document.activeElement?.matches('input,textarea,select'))return
   if(['lists','chats','activity','projects','probes','backup','reviewsWaiting','briefs','knowledgeReviews','dailyReviews',...(['brief','project'].includes(view)?['tasks']:[])].some(k=>JSON.stringify(state[k])!==JSON.stringify(a[k]))||view==='t3')await load(false,a)
  }
 }catch(ex){statusLine()}finally{polling=false}
}
let count=0
setInterval(()=>{count++;if(count%6===0||state?.activity?.length||view==='thread')poll()},2000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
window.addEventListener('online',()=>poll())
window.addEventListener('offline',()=>{online=false;statusLine()})
window.addEventListener('message',event=>{
 if(!embeddedLibrary||event.source!==window.parent||event.origin!==location.origin)return
 if(event.data?.type==='kinsabots:visibility'&&typeof event.data.visible==='boolean'){embeddedVisible=event.data.visible;taskboardUI.setPresentation?.(embeddedVisible);if(embeddedVisible)poll();return}
 if(event.data?.type==='kinsabots:prepare-refresh'&&typeof event.data.requestId==='string'&&event.data.requestId.length<=100){const requestId=event.data.requestId;prepareLibraryRefresh().then(result=>libraryMessage('kinsabots:refresh-ready',{requestId,...result})).catch(()=>libraryMessage('kinsabots:refresh-ready',{requestId,safe:false,reason:'Save or close the open work before refreshing.'}));return}
 if(event.data?.type!=='kinsabots:navigate'||!validLibraryRoute(event.data.route))return
 go(event.data.route,true,true)
})
libraryMessage('kinsabots:ready',{route:location.hash.slice(1)||'project'})
load()

 taskboardUI.init();taskboardUI.setPresentation?.(embeddedVisible);memoryLibraryUI.init();workspaceSearchUI.init();devicesUI.init();
