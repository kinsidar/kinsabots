// Community Main talks only to the loopback launcher.
async function post(path, body) {
  const response = await window.workspaceRequest('/api/'+path, {
    method:'POST', headers:{'Content-Type':'application/json','X-Kinsabots':'1'},
    body:JSON.stringify(body)
  })
  const data=await response.json()
  if (!response.ok) throw Object.assign(Error(data.error||'Request failed'),{
    definitive:response.status===409, staleProject:data.code==='stale_project'
  })
  return data
}

export function createMainClient() {
  let notify
  const state={connection:'connecting',messages:[],activeRuns:[],questions:[],approvals:[]}
  function update(patch) {
    Object.assign(state,patch)
    notify?.(structuredClone(state))
  }
  return {
    subscribe(fn) {notify=fn;update({});return ()=>{notify=null}},
    async connect() {
      const {messages,openclaw}=await post('history',{})
      const greeting=openclaw?'Main is connected to your configured OpenClaw agent. Ordinary messages go to that agent.':'This is your local notebook. Messages stay on this computer. Start the launcher with --openclaw for AI replies.'
      const intro={id:'intro',role:'assistant',text:greeting+'\n\nType **/task** followed by a title to add a task. Use **/tasks** to review your list.'}
      update({connection:'connected',openclaw,messages:messages.length?messages:[intro]})
      document.getElementById('composerHint').textContent=openclaw?'OpenClaw enabled':'Local notebook'
    },
    disconnect(){notify=null},
    async send({id,text,attachments,openclaw,project,context}) {
      if(openclaw!==state.openclaw) {
        const mode=openclaw?'OpenClaw':'Local notebook'
        throw Error('Check Main history first. To retry this request, return to '+mode+' and reload.')
      }
      update({activeRuns:[{id}]})
      try {
        const result=await post('message',{id,text,attachments,openclaw,project,context})
        update({messages:result.messages})
        window.dispatchEvent(new Event('focus'))
        return result
      } finally {update({activeRuns:[]})}
    }
  }
}
