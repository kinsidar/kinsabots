// Browser coverage for the isolated demo and a disposable local workspace.
// Set CHROME_PATH to Chromium and install playwright-core. Run from the repository root.
'use strict'
const {chromium} = require('playwright-core')
const {spawn} = require('node:child_process')
const {createInterface} = require('node:readline')
const {once} = require('node:events')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

async function workspace(browser, demo) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-plans-'))
  const setup = demo ? `
import os, http.server as http
os.chdir("docs")
http.ThreadingHTTPServer.request_queue_size = 128
s = http.ThreadingHTTPServer(("127.0.0.1", 0), http.SimpleHTTPRequestHandler)` : `
import server
server.store.init()
s = server.WorkspaceServer(("127.0.0.1", 0), server.Handler)
s.openclaw = False`
  const proc = spawn('python3', ['-B','-u','-c',setup+'\nprint(s.server_port)\ns.serve_forever()'], {
    cwd:path.join(__dirname,'..'),
    env:{...process.env,KINSABOTS_HOME:home,KINSABOTS_VAULT:'',KINSABOTS_TZ:'UTC'}
  })
  proc.stderr.resume()
  const lines = createInterface({input:proc.stdout})
  try {
    const port = (await lines[Symbol.asyncIterator]().next()).value
    assert.match(port, /^\d+$/)
    for(const width of [375,1280]) await check(browser, demo, 'http://127.0.0.1:'+port, width)
  } finally {
    if(proc.exitCode===null && proc.kill())await once(proc,'exit')
    fs.rmSync(home,{recursive:true,force:true})
  }
}

async function check(browser, demo, base, width) {
  const mode = (demo?'demo':'local')+'-'+width
  const context = await browser.newContext({viewport:{width,height:860},isMobile:width<600,
    hasTouch:width<600,serviceWorkers:'block',acceptDownloads:false})
  const errors=[]
  try {
    await context.route('**/*', route=>{
      const request=route.request(), url=new URL(request.url())
      if(url.origin===base && (request.method()==='GET'
         || (!demo && /^\/api\/(?:state|today|edit|planning|tasks|history|linked|gmail-connection|knowledge-proposal|daily-review|agents)$/.test(url.pathname))))return route.continue()
      errors.push('Unexpected request '+url.pathname)
      return route.abort()
    })
    const page=await context.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname)})
    const lib=page.frameLocator('#library'), q=s=>lib.locator(s)
    const button=(action,id)=>q('[data-act="'+action+'"]'+(id?'[data-id="'+id+'"]':''))
    async function review(name) {
      const width=await q('html').evaluate(h=>h.scrollWidth-h.clientWidth)
      assert(width<=1, name+' overflow by '+width+'px in '+mode)
      if(process.env.PLAN_SHOTS)await page.screenshot({path:path.join(process.env.PLAN_SHOTS,mode+'-'+name+'.png')})
    }
    const open=route=>page.goto(base+'/#'+route)
    await open('today')
    const id=await page.evaluate(async width=>{
      async function api(path,body) {
        const r=await window.workspaceRequest('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Kinsabots':'1'},body:JSON.stringify(body)})
        if(!r.ok)throw Error(path+' failed '+await r.text())
        return r.json()
      }
      const project=(await api('edit',{kind:'project',name:'Print edition '+width,brief:'Approve the final print proof.'})).id
      const due=(await api('today',{action:'list'})).planning_date
      for(const [title,status] of [['Check typography','review'],['Check registration','doing']]){
        await api('tasks',{action:'create',request:crypto.randomUUID(),title,project,status,due,
          outcome:'Prepare a legible edition',next_action:'Review proof on paper'})
      }
      return project
    },width)
    if(demo){
      await open('brief/launch')
      await q('.projectTasks .groupedTasks').waitFor()
      await review('demo-project')
    }
    await open('brief/'+id)
    await q('h1').filter({hasText:'Print edition '+width}).waitFor()
    await button('planNew','decision').click()
    await q('#planTitle').fill('Which paper?')
    await q('#planDetail').fill('Compare uncoated and gloss <img src=x>')
    await button('planSave').click()
    await button('planResolve').waitFor()
    assert.equal(await q('.planRow img').count(),0)
    const decision=await button('planResolve').getAttribute('data-id')
    await open('brief/'+id+'?decision='+decision)
    await q('#decision-'+decision+':focus').waitFor()
    await button('planResolve').click()
    await q('#planAnswer').fill('Use uncoated stock.')
    await button('planSave').click()
    await q('.planHistory summary').first().click()
    await q('.planAnswer').filter({hasText:'Use uncoated stock.'}).waitFor()
    await button('planNew','goal').click()
    await q('#planTitle').fill('Publish the first edition '+width)
    await q('#planSteps input').first().waitFor()
    assert.equal(await q('#planSteps input').count(),2)
    for(const box of await q('#planSteps input').all())await box.check()
    await review('new-goal')
    await button('planSave').click()
    const group=q('.groupedTasks').filter({hasText:'Check typography'})
    await group.waitFor()
    await review('goal')
    const goal=await button('planFinish').getAttribute('data-id')
    await open('brief/'+id+'?goal='+goal)
    await q('#goal-'+goal+':focus details[open]').waitFor()
    await review('focused-goal')
    await open('tasks')
    const taskGroup=q('.groupedTasks').filter({hasText:'Publish the first edition '+width})
    await taskGroup.waitFor()
    assert.match(await taskGroup.locator('a.stepFocus').first().innerText(),/Check typography/)
    await taskGroup.locator('summary').click()
    await taskGroup.locator('details a.stepFocus').waitFor()
    await review('tasks')
    await taskGroup.locator('a.stepFocus').first().click()
    await q('.taskCue').waitFor()
    await review('task')
    await open('skills?tab=routines')
    await button('planNew','routine').click()
    const routine='Check paper stock '+width
    await q('#planTitle').fill(routine)
    await q('#planDetail').fill('Count remaining sheets.')
    await button('planSave').click()
    const row=q('.planRow').filter({hasText:routine})
    await row.locator('[data-act="planCheck"]').click()
    await row.filter({hasText:'Next check-in'}).waitFor()
    await row.locator('[data-act="planPause"]').click()
    await row.locator('[data-act="planResume"]').click()
    await row.locator('[data-act="planPause"]').waitFor()
    await review('routines')
    await open('skills')
    await button('planDraft','week').waitFor()
    await review('skills')
    await button('planDraft','week').click()
    await page.waitForFunction(()=>document.getElementById('message').value.includes('priorities for this week'))
    await page.locator('#message').fill('')
    await open('skills')
    await button('planCopy','week').click()
    const skill='Weekly print brief '+width
    await q('#planTitle').fill(skill)
    await q('#planProject').selectOption(id)
    await q('#planDetail').fill('Summarize outstanding approvals for the print proof.')
    await button('planSave').click()
    await q('.planRow').filter({hasText:skill}).locator('[data-act="planDraft"]').click()
    await page.waitForFunction(()=>document.getElementById('message').value.includes('outstanding approvals'))
    await page.locator('#projectContext').filter({hasText:'Print edition '+width}).waitFor()
    assert.deepEqual(errors,[])
    console.log(mode+' passed')
  }catch(e){
    console.error(mode,errors)
    throw e
  }finally{await context.close()}
}

async function run(){
  assert(process.env.CHROME_PATH, 'Set CHROME_PATH to Chromium')
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH, headless:true})
  try{
    for(const demo of [true,false])await workspace(browser,demo)
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
