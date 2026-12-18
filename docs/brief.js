// Assemble unsent prompts from Today's public display fields. Keep the original
// object for navigation without copying notes, agent reports or URLs into Main.
const clock = new Intl.DateTimeFormat('en-US', {hour:'numeric',minute:'2-digit'})

function label(value){
  if(typeof value!=='string' || /[<>{}`\u202a-\u202e\u2066-\u2069]|https?:\/\//i.test(value))return ''
  const text=value.replace(/\s+/g,' ').replace(/[“”]/g,'"').trim()
  const chars=Array.from(text)
  return chars.length>90 ? chars.slice(0,89).join('')+'…' : text
}

function forTask(task,day){
  if(!task.id || task.private || (task.state && task.state!=='open'))return
  const title=label(task.title)
  if(!title)return
  const overdue=task.overdue || (task.due && task.due<day)
  const due=overdue ? 'Overdue' : (task.due_today || task.due===day) ? 'Due today' : ''
  const card=(kind,why,draft)=>({kind,title,why:due ? due+' · '+why : why,draft,task})
  if(task.question_id){
    return card('decision','A project decision is waiting for you.',
      `Help me decide on “${title}” by comparing two options. What trade-off should guide my choice?`)
  }
  if(!['open','doing','waiting','review'].includes(task.status))return
  if(task.agent_request){
    const request=task.agent_request==='handoff'?'handoff':'approval'
    return card('decision',request==='handoff'?'An agent wants to hand off this work.':'An agent needs your approval.',
      `Help me review the ${request} request for “${title}”. What would change, and what should I verify first? Leave the decision to me.`)
  }
  if(task.status==='review'){
    return card('review','Check the result against the goal.',
      `Help me review “${title}”. What would show that it’s ready? Give me a short checklist and flag any missing evidence.`)
  }
  if(due){
    return card('deadline',task.status==='waiting'?'Check what’s blocking progress.':'Choose what needs to be finished first.',
      `Help me plan “${title}”. What is the smallest useful result I can finish, and what should I do if I’m blocked?`)
  }
  if(task.status==='waiting' || task.agent || task.agent_name)return
  return card('focus',task.status==='doing'?'Continue work already in progress.':'Pick one step for your next work session.',
    `Help me start “${title}”. Suggest a first step I can finish in 25 minutes and a clear stopping point.`)
}

// Appointments use browser time. Local workspaces supply no appointments, so
// task dates must always use the workspace's planning day instead of this clock.
function forCalendar(events,day,now){
  const start=new Date(day+'T00:00:00')
  const end=new Date(start)
  end.setDate(start.getDate()+1)
  if(now>=end)return
  const slots=[]
  const seen=new Set()
  for(const event of events){
    if(!event.id || seen.has(event.id) || event.private || event.all_day || event.busy===false)continue
    const from=Date.parse(event.start), until=Date.parse(event.end)
    const title=label(event.title)
    if(!title || !(from<end && until>Math.max(from,start,now)))continue
    seen.add(event.id)
    slots.push({from,until,title,event})
  }
  slots.sort((a,b)=>a.from-b.from)
  for(let i=0;i+1<slots.length;i++){
    const {until,title,event}=slots[i], other=slots[i+1]
    if(other.from<until){
      const span=clock.format(Math.max(start,other.from))+' – '+clock.format(Math.min(end,until,other.until))
      return {kind:'conflict',title,why:`Overlaps another appointment · ${span}`,event,
        draft:`Help me resolve the overlap at ${span} for “${title}”. Suggest which input I could provide in advance and a short rescheduling note for me to review.`}
    }
  }
  const next=slots.find(slot=>slot.from>now)
  if(next){
    return {kind:'meeting',title:next.title,why:`Starts at ${clock.format(next.from)} · Prepare a short agenda.`,event:next.event,
      draft:`Help me prepare for “${next.title}”. What should I bring, what decision should we reach, and who should follow up?`}
  }
}

export function prepareBrief({tasks=[],events=[],day,now=Date.now()}){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return []
  const cards=tasks.map(task=>forTask(task,day)).filter(Boolean)
  const next=forCalendar(events,day,now)
  if(next)cards.push(next)
  // Stable sorting preserves Today's order within a band.
  const rank={conflict:0,decision:1,review:2,deadline:2,meeting:3,focus:4}
  cards.sort((a,b)=>rank[a.kind]-rank[b.kind])
  const result=[], ids=new Set(), groups=new Set()
  for(const card of cards){
    if(card.task){
      const {id,group_id}=card.task
      if(ids.has(id) || (group_id && groups.has(group_id)))continue
      ids.add(id)
      if(group_id)groups.add(group_id)
    }
    result.push(card)
    if(result.length===3)break
  }
  return result
}
