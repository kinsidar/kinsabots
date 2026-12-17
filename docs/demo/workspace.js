// No API transport in the public preview. The two same-origin documents
// share a fictional workspace in the current tab and nothing else.
(() => {
  'use strict'
  const key = 'kinsabots-sample-v1'
  const now = () => Math.floor(Date.now()/1000)
  const id = () => crypto.randomUUID().replaceAll('-','').slice(0,24)
  const roles = {main:'Keep work moving and surface decisions.',music:'Plan sessions and arrange music.',code:'Break a launch down into small tests.',health:'Build sustainable habits.',work:'Coordinate projects and priorities.',culture:'Find art, books and music.',finance:'Organize quotes and budgets.'}
  function thread(title,project,topic,prompt,answer,offset) {
    const updated=now()-offset, chat=id()
    return {id:chat,title,project,topic,updated,archived:0,turns:[
      {id:id(),chat,topic,route:'jarvis',prompt,answer,model:'Demo',status:'done',created:updated,updated,links:'[]',attachments:[]}
    ]}
  }
  function seed() {
    const db={
      projects:[
        {id:'launch',name:'Fieldnotes launch',brief:'Publish the first issue of After Hours, a small photo journal about the city after sunset. Choose the cover, review the print proof and finalize the first run.'},
        {id:'studio',name:'Studio sessions',brief:'Record a 30-second audio trailer for Fieldnotes. Start with a quiet street recording. Leave enough space for the voiceover.'},
        {id:'trip',name:'Lisbon trip',brief:'Three nights in Lisbon with a free afternoon for bookshops. Walk when possible and use the train for day trips.'}
      ].map((p,i)=>({...p,updated:now()-3600*(i+1),rev:1})),
      chats:[
        thread('Which cover tells the story?', 'launch','work','Blue dusk or orange streetlight for the cover?', 'I’d use blue dusk on the cover and save the orange streetlight for the first spread. The change in color takes readers from twilight into the city at night.',3700),
        thread('A half-minute trailer', 'studio','music','How should the audio trailer open?', 'Give the street two seconds on its own. Bring the voice in over the sound of a passing tram. Save the last four seconds for the title and release date.',9600),
        thread('An afternoon in Chiado','trip','culture','Leave room for a slow afternoon in Lisbon.','Start with a bookshop in Chiado, take a coffee break and walk downhill toward the river. Leave the evening open.',14400),
        thread('First print run','launch','finance','Which quantities should we get quotes for?', 'Ask for 100 and 250 copies with the same paper and binding. Include delivery and a single proof in each quote.',82500)
      ],lists:[],probes:['vault','search','jarvis'].map(k=>({key:k,status:'available',detail:'Sample connection',at:now()}))
    }
    window.demoTasks('tasks',{action:'list'},db)
    window.demoKnowledge('state',{},db)
    return db
  }
  let fallback
  function read() {
    try {return JSON.parse(sessionStorage.getItem(key))||seed()}
    catch {return structuredClone(fallback||seed())}
  }
  function write(db) {
    try {sessionStorage.setItem(key,JSON.stringify(db))}
    catch(e) {if(e.name==='QuotaExceededError')throw Error('This demo tab is full. Reset the demo to start again.');fallback=db}
  }
  function devices() {
    return {access:{detail:'In this demo, every device is fictional. Share the page link to start a fresh workspace.'},devices:[
      {id:'openclaw',name:'OpenClaw hub',role:'Assistant hub',alias:'Studio',connection:{label:'Online',state:'connected',observed_at:now(),detail:'Coordinates the example inbox, tasks and project notes.'},capabilities:['Main conversation','Project memory','Inbox review'].map(label=>({label,state:'available',detail:'Simulated in this browser tab.'})),next_step:'Ask Jarvis about your day in Main.'},
      {id:'laptop',name:'Travel laptop',role:'Second computer',connection:{label:'Last seen today',state:'report_received',observed_at:now()-3600,detail:'Shows recent activity for the Lisbon project.'},capabilities:[{label:'Activity',state:'report_received',detail:'Read-only sample.'}],next_step:'No work is running.'}
    ]}
  }
  function dispatch(path,d,db) {
    if(path==='today'||path==='planning')return window.demoPlanning.query(db,path,d)
    if (path==='agents') return window.demoAgents.request(db,d,now())
    if (path==='tasks'||path==='gmail-connection') {
      const old = d.action==='update' && db.tasks.find(t => t.id===d.id)
      const result = window.demoTasks(path,d,db)
      if(path==='tasks'&&d.action==='list'){
        window.demoPlanning.annotate(db,result.tasks)
        result.revision+=':'+JSON.stringify(result.tasks.map(t=>[t.group_id,t.group_title]))
      }
      if(path==='tasks'&&d.action==='get')window.demoPlanning.annotate(db,[result])
      if (path==='tasks' && d.action==='update') {
        const task = db.tasks.find(t => t.id===result.id)
        window.demoAgents.taskChanged(db, task, old)
        return window.demoTasks(path,{action:'get',id:task.id},db)
      }
      return result
    }
    if(path==='state')return {roles,clock:now(),activity:[],lists:db.lists,projects:db.projects,probes:db.probes,
      chats:db.chats.map(({turns,...chat})=>chat),briefs:[],routines:[],launches:[],reviewsWaiting:[],computerApps:[],desktopApps:[],attachmentLimits:{},
      ...window.demoKnowledge('state',{},db)}
    const knowledge=window.demoKnowledge(path,d,db)
    if(knowledge!==undefined)return knowledge
    if(path==='build')return {version:'abcdef0123456789'}
    if(path==='device-overview')return devices()
    if(['linked','t3'].includes(path))return []
    if(path==='chat')return {...db.chats.find(c=>c.id===d.id),reviews:[]}
    if(path==='edit'){
      const collection={chat:db.chats,project:db.projects,list:db.lists}[d.kind]
      if(Array.isArray(collection)){
        const old=collection.find(x=>x.id===d.id)
        if(d.id&&!old)throw Error('This item has been removed.')
        const item=old||{id:id(),rev:0}
        if(d.kind==='chat')item.archived=!!d.archived
        if(d.kind==='project'){
          if(!d.name.trim())throw Error('Give your project a name.')
          Object.assign(item,{name:d.name.trim(),brief:d.brief})
        }
        if(d.kind==='list')Object.assign(item,{title:d.title,items:d.items,store:d.store,done:d.done})
        item.rev=(item.rev||0)+1;item.updated=now()
        if(!old)collection.unshift(item)
        return {id:item.id}
      }
    }
    throw Error('This feature requires a connected workspace. Try the other sample tools.')
  }
  if(window.parent!==window && window.parent.demoRead){
    window.demoRead=window.parent.demoRead
    window.demoWrite=window.parent.demoWrite
  } else {
    window.demoRead=read
    window.demoWrite=write
    write(read())
  }
  window.demoCall=(path,d={})=>{
    const db=window.demoRead()
    if (!db.agents) window.demoAgents.seed(db,now())
    const result=dispatch(path,d,db)
    window.demoWrite(db)
    if((path==='tasks' && ['create','update'].includes(d.action)) || (['agents','planning'].includes(path) && d.action!=='list')) window.parent.dispatchEvent(new Event('focus'))
    return result
  }
  window.workspaceRequest=async(path,init={})=>{
    try {return Response.json(window.demoCall(path.replace(/^\/api\//,''),JSON.parse(init.body||'{}')))}
    catch(e){return Response.json({error:e.message},{status:409})}
  }
  document.getElementById('resetDemo')?.addEventListener('click',()=>{
    write(seed())
    location.replace(location.pathname)
    location.reload()
  })
})()
