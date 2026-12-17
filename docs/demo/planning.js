// This adapter runs in the fictional tab-local workspace. No account or tools are connected.
(() => {
  'use strict'
  const now = () => Math.floor(Date.now()/1000)
  const dateKey = () => {
    const d = new Date()
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
  }
  const advance = (date,n) => {
    const d = new Date(date+'T00:00:00Z')
    d.setUTCDate(d.getUTCDate()+n)
    return d.toISOString().slice(0,10)
  }
  const active = t => ['open','doing','waiting','review'].includes(t.status)
  function seed(db){
    if(db.plans)return
    const today=dateKey(), steps=db.tasks.filter(t=>t.project==='launch'&&active(t)&&['1','4','7'].includes(t.id[0])&&t.id===t.id[0].repeat(24)).map(t=>t.id)
    db.plans=[
      {kind:'decision',project:'launch',title:'How many copies should we reserve for bookshops?',
        detail:'Three shops have offered to carry Fieldnotes. Setting aside 30 copies leaves 70 for the launch and online orders.'},
      {kind:'goal',project:'launch',title:'Get Fieldnotes ready for print',steps,due:advance(today,5),
        detail:'Approve the cover, settle the printing cost and check the mobile preview before the first edition ships.'},
      {kind:'goal',project:'studio',title:'Finish the 30-second audio trailer',due:advance(today,8),detail:'Use one spoken line and one street recording.'},
      {kind:'routine',project:'launch',title:'Check the print schedule',cadence:'weekly',due:today,
        detail:'Review the printer’s quote, the proof date and remaining approvals. Flag the first decision that could delay the release.'},
      {kind:'skill',project:'studio',title:'Listen like an editor',detail:'Review this script for the trailer. Point out one sentence to cut and suggest a shorter closing line.'}
    ].map((item,i)=>({id:String(i+1).padStart(24,'a'),state:'open',answer:'',rev:1,steps:[],due:'',cadence:'',updated:now(),checked:null,...item}))
  }
  function annotate(db,tasks){
    seed(db)
    for(const t of tasks){
      const group=db.plans.find(g=>g.kind==='goal'&&g.state==='open'&&g.project===t.project&&g.steps.includes(t.id))
      if(group)Object.assign(t,{group_id:group.id,group_title:group.title})
      t.agent_request=db.agentRequests?.find(r=>r.task===t.id)?.kind
    }
  }
  function today(db,day){
    const named=t=>({...t,project_name:db.projects.find(p=>p.id===t.project)?.name||''})
    const tasks=db.tasks.filter(active).map(t=>named(window.demoTasks('tasks',{action:'get',id:t.id},db)))
    annotate(db,tasks)
    const completed=db.tasks.filter(t=>t.status==='done'&&t.priority==='important'&&t.completed>=now()-7*86400)
      .sort((a,b)=>b.completed-a.completed).slice(0,5).map(named)
    const open=db.plans.filter(t=>t.state==='open')
    return {planning_date:day,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
      tasks,completed,goals:open.filter(t=>t.kind==='goal'||(t.kind==='routine'&&t.due<=day)).map(named),
      questions:open.filter(t=>t.kind==='decision').map(t=>({...named(t),status:'proposed'}))}
  }
  function check(ok,msg='This item changed. Reload before continuing.'){
    if(!ok)throw Error(msg)
  }
  function text(value,max,optional=false){
    check(typeof value==='string'&&(optional||value.trim())&&value.length<=max,'Check the text and length.')
    return value.trim()
  }
  function query(db,path,d){
    seed(db)
    const day=dateKey()
    if(path==='today')return today(db,day)
    if(d.action==='list')return {items:db.plans.filter(p=>d.project===undefined||p.project===d.project),planning_date:day}
    const request=JSON.stringify(d)
    check(typeof d.request==='string'&&d.request)
    const prior=db.planRequests?.find(r=>r.token===d.request)
    if(prior){check(request===prior.request);return prior.result}
    const fresh=d.action==='create'
    const row=fresh?{id:crypto.randomUUID().replaceAll('-','').slice(0,24),rev:0,state:'open',answer:'',checked:null}:
      db.plans.find(p=>p.id===d.id&&p.rev===d.rev)
    check(row)
    if(d.action==='resume'){
      check(row.state==='paused')
      row.state='open'
    }else{
      check(row.state==='open')
      switch (d.action){
        case 'create':
        case 'edit':{
          const {kind,project='',cadence='',due='',steps=[]}=d
          check(['decision','goal','skill','routine'].includes(kind))
          check(fresh||(row.project===project&&row.kind===kind))
          check(kind!=='decision'||project,'Choose a project for this decision.')
          check(!project||db.projects.some(p=>p.id===project),'Choose a project.')
          check(kind==='routine'||(!cadence&&(!due||kind==='goal')))
          if(due)check(/^\d{4}-\d{2}-\d{2}$/.test(due)&&advance(due,0)===due&&due<'9999-01-01','Choose a calendar date.')
          if(kind==='routine')check(due&&['weekly','daily'].includes(cadence),'Pick a first check-in and cadence.')
          check(Array.isArray(steps)&&steps.length<=100&&(kind==='goal'||!steps.length)&&new Set(steps).size===steps.length)
          for(const id of steps){
            check(db.tasks.some(t=>t.id===id&&t.project===project&&active(t)),'Choose current tasks from this project.')
            check(!db.plans.some(p=>p.id!==row.id&&p.steps.includes(id)),'A task belongs to another goal.')
          }
          Object.assign(row,{kind,project,cadence,due,steps:[...steps],title:text(d.title,160),detail:text(d.detail||'',1800,kind==='goal'||kind==='decision')})
          break
        }
        case 'resolve':check(row.kind==='decision');row.answer=text(d.answer,1200);row.state='resolved';break
        case 'finish':check(row.kind==='goal');row.state='done';row.steps=[];break
        case 'pause':check(['routine','skill'].includes(row.kind));row.state='paused';break
        case 'check':{
          check(row.kind==='routine'&&row.due<=day,'The next check-in is not due yet.')
          const period=row.cadence==='weekly'?7:1
          const elapsed=(Date.parse(day)-Date.parse(row.due))/86400000
          row.due=advance(row.due,(Math.floor(elapsed/period)+1)*period)
          row.checked=now()
          break
        }
        default:throw Error('Unsupported action.')
      }
    }
    row.rev++
    row.updated=now()
    if(fresh)db.plans.unshift(row)
    const result={id:row.id,rev:row.rev}
    db.planRequests=[{token:d.request,request,result},...db.planRequests||[]].slice(0,100)
    return result
  }
  window.demoPlanning={query,annotate}
})()
