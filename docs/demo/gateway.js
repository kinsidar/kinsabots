// A local, deterministic Main client. Only the demo store receives messages.
// The adapter has no access to a model, an external account or a live agent.
const cover = '1'.repeat(24)
const studio = '2'.repeat(24)
const uid = () => crypto.randomUUID()
const plain = text => String(text || '').replace(/[\[\]*`]/g, '').trim()
const link = (label, route) => `[${plain(label)}](/library#${route})`
const taskLink = task => link(task.title, 'task/' + task.id)
const source = (title, id) => link(title, 'memory-source/' + encodeURIComponent(id))
const launchNote = source('Fieldnotes brief', 'vault:Projects/Fieldnotes.md')
const tripNote = source('Lisbon notes', 'vault:Projects/Lisbon.md')
const recording = source('Studio notes', 'vault:Meetings/Studio.md')
const opening = [
  {id:'intro', role:'user', text:'Morning, Jarvis. What needs me today?'},
  {id:'brief', role:'assistant', text:`Morning, Alex. I’d start with the **Fieldnotes cover**. The printer needs your pick before they can make a proof.

- ${link('Choose the cover', 'task/' + cover)} · My pick is blue dusk. It fits the quiet mood of *After Hours*.
- ${link('Confirm studio time', 'task/' + studio)} · You only need a short session for the 30-second trailer.

**Your agents**
Codex has a question about the mobile cover. [Review agent requests](/library#agents)

**Something to look forward to**
I found a place for a bookshop stop in your ${tripNote}.

Want me to draft the note to the printer?`}
]

function parseMessage(text) {
  const [body, context = ''] = text.split('\n\nSelected context:\n')
  const project = body.match(/^Project: .*?\(Kinsabots project ID: ([\w-]+)\)\.\n\n/)
  return {
    text: body.slice(project?.[0].length || 0).trim(),
    project: project?.[1] || '',
    task: context.match(/Kinsabots task ([a-f0-9]{24}),/)?.[1],
    memory: context.match(/Kinsabots knowledge source (.+?), (?:reviewed|unreviewed)/)?.[1]
  }
}

const tasks = () => window.demoCall('tasks', {action:'list', status:'active', limit:100}).tasks
function agenda(items) {
  if (!items.length) return 'Your active list is clear. Want to plan the next step for [Fieldnotes](/library#brief/launch)?'
  const lines = items.slice(0, 4).map(t => '- ' + taskLink(t) + (t.next_action ? ' · ' + plain(t.next_action) : ''))
  return `**${items.length} open ${items.length === 1 ? 'task' : 'tasks'}**\n\n${lines.join('\n')}\n\n[See all tasks](/library#tasks)`
}

function addTask(request, title, project) {
  const clean = plain(title).replace(/^(?:called|named|to)\s+|^["“:]\s*|["”]$/gi,'').slice(0,160)
  if (!clean) return 'What would you like to track? Try “Add a task to request a print proof”.'
  const duplicate = tasks().find(t => t.project === project && t.title.toLowerCase() === clean.toLowerCase())
  if (duplicate) return 'That’s already on your list. ' + taskLink(duplicate)
  const task = window.demoCall('tasks', {
    action:'create', request, title:clean[0].toUpperCase() + clean.slice(1), status:'open', project
  })
  if (!task?.id) return 'I couldn’t add that one. [Open Tasks](/library#tasks) to try it there.'
  return `Added ${taskLink(task)} to your demo list. Open it to add a due date or a next step.`
}

function agentBrief() {
  const {agents, tasks, requests} = window.demoCall('agents', {action:'list'})
  const lines = agents.slice(0, 8).map(agent => {
    const current = tasks.filter(t => t.agent === agent.id).sort((a,b) =>
      Number(b.status === 'waiting') - Number(a.status === 'waiting'))[0]
    const progress = current?.progress == null ? '' : ' · ' + current.progress + '%'
    return '- **' + plain(agent.name) + '** · ' + agent.status + (current ? ' · ' + taskLink(current) + progress : '')
  })
  const decisions = requests.length ? requests.length + ' pending ' + (requests.length === 1 ? 'decision' : 'decisions') :
    'No pending decisions'
  return '**Demo agents** · ' + decisions + '\n\n' + lines.join('\n') +
    '\n\n[Open Agents](/library#agents) to assign work and review requests. Nothing runs outside this tab.'
}

function answer(message, id, previous) {
  const text = message.text.toLowerCase()
  if(text.includes('help me decide on “how many copies should we reserve for bookshops?')) {
    return '**Reserve 30 copies** if all three shops can commit to ten each. That leaves 70 for launch and online orders.\n\n**Start with 15** if demand is uncertain. Give each shop five copies and ask about restocking after the first week.\n\nI’d ask the shops to confirm quantities before you decide. [Review the project](/library#brief/launch)'
  }
  if(text.includes('help me review “') && text.includes('cover')) {
    return 'Compare the cover against the latest proof. Check the title and credits, then check the spine and trim marks at print size. Ask the designer to confirm which file is final before approving it.'
  }
  const add = message.text.match(/^(?:please\s+)?(?:(?:add|create|make|new)\s+(?:me\s+)?(?:a\s+)?(?:new\s+)?task\b|remind me to\b|todo:|task:)\s*[:\-]?\s*(.*)$/i)
  if (add) return addTask(id, add[1], message.project)
  if (/\b(agents?|claude|codex|gemini|hermes|handoffs?|mcp|t3)\b/.test(text)) return agentBrief()
  if (/\b(send|forward|publish|book it|pay|connect)\b/.test(text))
    return 'This demo keeps everything in your tab. I can draft a reply here or add a sample task to [Tasks](/library#tasks).'

  if (/\b(gmail|inbox|emails?|mail)\b/.test(text) && !/draft|write/.test(text)) {
    const threads = window.demoCall('tasks', {action:'inbox'}).messages || []
    const lines = threads.slice(0,3).map(t => '- ' + plain(t.subject)).join('\n')
    return `**Sample inbox**\n\n${lines || 'No messages to review.'}\n\nIn [Tasks](/library#tasks), choose **Check personal inbox** to turn a message into a task.`
  }

  if (/\b(tasks?|priorities|today|briefing|updates?|agenda|to-do|next steps?)\b|what needs|catch me up|what.*pending/i.test(text))
    return agenda(tasks().filter(t => !message.project || t.project === message.project))

  if (message.task) {
    const t = window.demoCall('tasks', {action:'get', id:message.task, project:message.project})
    if (t?.id) return `${taskLink(t)} · **${plain(t.status)}**\n\n${plain(t.next_action || t.outcome) || 'Open this task to define a next step.'}` +
      (t.outcome && t.next_action ? '\n\n**Goal**\n' + plain(t.outcome) : '')
  }

  if (message.memory || /remember|memory|knowledge|obsidian|saved notes/.test(text)) {
    const key = message.memory
    const records = key ? window.demoCall('memory-library', {action:'get', ids:[key.includes(':') ? key : 'memory:' + key]}).records :
      window.demoCall('memory-library', {action:'search', query:'', source:'all'}).records
    const notes = (records || []).filter(r => r.main_accessible !== false).slice(0, key ? 1 : 3)
    return (notes.map(r => `${source(r.title,r.id)}\n${plain(r.body).slice(0,220)}`).join('\n\n') || 'I don’t have that note in this demo.') +
      '\n\n[Browse knowledge](/library#memory)'
  }

  if (/\b(draft|reply|write|shorter|rewrite|yes|sure|go ahead|do it|ok|okay|yeah)\b/.test(text)) {
    if (/studio|record/.test(text) || message.project === 'studio' || (/studio notes/i.test(previous) && !/printer/.test(text)))
      return 'Here’s a draft for the studio.\n\n“Hi! Is the short slot still available for our Fieldnotes trailer? We’ll record a few takes and some room tone. Please let me know the final time. Thanks, Alex”\n\n' + recording
    const choice = /orange/.test(text) || (!/blue/.test(text) && /orange streetlight cover/i.test(previous)) ? 'orange streetlight' : 'blue dusk'
    return `**Draft to the printer**\n\n“Let’s go with the ${choice} cover for *After Hours*. Can you send a paper proof before we start the full run? Thanks, Alex”\n\n${launchNote} · Draft only. Nothing sent.`
  }

  if (/lisbon|trip|travel|bookshop|portugal|weekend/.test(text) || message.project === 'trip')
    return `**A slow afternoon in Lisbon**\n\nTake the train to Alcântara, browse the bookshops and leave the last hour free for coffee by the river. I’d keep dinner flexible.\n\n${tripNote} · [Open trip project](/library#brief/trip)`
  if (/studio|audio|record|trailer|music/.test(text) || message.project === 'studio')
    return `**A 30-second trailer**\n\nOpen with the last tram leaving, read the invitation to *After Hours*, then let a piano chord fade under the title. Record ten seconds of room tone before you pack up.\n\n${recording} · ${link('Review studio time', 'task/' + studio)}`
  if (/fieldnotes|cover|printer|launch|proof|orange|blue|why|which one/.test(text) || message.project === 'launch')
    return `**Blue dusk** leaves the title readable and gives the cover a quieter feel. Orange streetlight would stand out more on a busy shelf.\n\nI’d compare both at thumbnail size, then ask for a paper proof. ${launchNote} · ${link('Open cover decision','task/' + cover)}`
  if (/projects?/.test(text))
    return 'Pick a project to explore.\n\n' + window.demoRead().projects.map(p => '- ' + link(p.name, 'brief/' + p.id)).join('\n')
  return 'I’m Jarvis in a scripted demo. Try one of these in Main.\n\n- What needs me today?\n- What are my agents doing?\n- Draft a reply to the printer\n- Check my inbox\n- Add a task to pick up the proof\n- Plan an afternoon in Lisbon'
}

export function createMainClient() {
  let listener, timer
  const db = window.demoRead()
  const state = {
    connection:'connected', sessionKey:'agent:main:main', limits:{maxImageBytes:8388608},
    messages:db.mainMessages || [...opening], activeRuns:[], approvals:[], questions:[]
  }
  const emit = () => listener?.(structuredClone(state))
  function finish() {
    clearTimeout(timer)
    state.activeRuns = []
    state.stopRunId = null
    emit()
  }
  return {
    subscribe(fn) { listener=fn; emit(); return () => {listener=null} },
    connect() { emit() },
    disconnect() { clearTimeout(timer); listener=null },
    async send({id, text, attachments=[]}) {
      if (state.messages.some(m => m.id === id)) return {accepted:true, runId:id}
      if (state.activeRuns.length) throw Object.assign(Error('Please wait for this reply.'), {definitive:true})
      const parsed = parseMessage(text)
      const previous = state.messages.at(-1)?.text || ''
      state.messages.push({id, role:'user', text:plain(parsed.text) || 'Attached context'})
      state.activeRuns = [{id}]
      state.stopRunId = id
      emit()
      timer = setTimeout(() => {
        let reply
        try {
          reply = attachments.length ? 'Photos stay on this device. This preview can only work with the sample notes and tasks.' :
            answer(parsed, id, previous)
        } catch {
          reply = 'I couldn’t read that sample. [Open Tasks](/library#tasks) or [browse Knowledge](/library#memory) to try another one.'
        }
        state.messages.push({id:uid(), role:'assistant', text:reply})
        state.messages = state.messages.slice(-50)
        try {
          window.demoWrite({...window.demoRead(), mainMessages:state.messages})
        } finally {
          finish()
        }
      }, 480)
      return {accepted:true, runId:id}
    },
    async stop({runId}) { if (state.stopRunId === runId) finish() }
  }
}
