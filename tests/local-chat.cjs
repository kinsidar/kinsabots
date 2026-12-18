// Exercises Main and IndexedDB against an isolated notebook. No model starts.
'use strict'
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')

async function run(){
  const home=mkdtempSync(join(tmpdir(),'kinsabots-chat-'))
  const child=spawn(process.env.PYTHON||'python3',['-B','server.py','--port','0'],{
    cwd:join(__dirname,'..'),
    env:{HOME:home,KINSABOTS_HOME:home,PATH:process.env.PATH},
    stdio:['ignore','pipe','inherit']
  })
  let browser
  try{
    const output=await Promise.race([
      once(child.stdout,'data'),
      once(child,'exit').then(()=>{throw Error('The local server exited')})
    ])
    const url=new URL(String(output[0]).trim().split(' ').pop())
    assert.equal(url.hostname,'127.0.0.1')
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH})
    const page=await browser.newPage({serviceWorkers:'block'})
    page.setDefaultTimeout(7000)
    const requests=[]
    await page.route('**/*',async route=>{
      const target=new URL(route.request().url())
      if(target.origin!==url.origin)return route.abort()
      if(target.pathname==='/api/message'){
        const data=route.request().postDataJSON()
        requests.push(data)
        if(data.text==='rename before retry'&&requests.length===5)return route.abort()
        // The live launcher disagrees with the mode advertised to the page.
        if(data.text==='stale draft')return route.continue({postData:JSON.stringify({...data,openclaw:true})})
        // Commit the next message, then simulate loss of its response.
        if(data.text==='lost receipt draft'&&requests.length===3){
          await route.fetch()
          return route.abort()
        }
      }
      return route.continue()
    })
    const online=()=>page.locator('#connectionButton.online').waitFor({state:'attached'})
    await page.goto(url.href)
    await online()
    const project=await page.evaluate(async()=>{
      const response=await window.workspaceRequest('/api/edit',{
        method:'POST',headers:{'Content-Type':'application/json','X-Kinsabots':'1'},
        body:JSON.stringify({kind:'project',name:'Sample work'})
      })
      return (await response.json()).id
    })
    assert(project)
    await page.goto(url.href+'#main?project='+project)
    await page.locator('#projectContext').filter({hasText:'Sample work'}).waitFor()
    const message=page.locator('#message')
    const send=async text=>{await message.fill(text);await page.click('#send')}
    await send('/task Test sample')
    await page.waitForFunction(()=>document.querySelector('#messages').textContent.includes('Created task') &&
      !document.querySelector('#message').value && !document.querySelector('#outbox').textContent)
    assert.equal(requests[0].text,'/task Test sample')
    assert.equal(requests[0].project.id,project)
    assert.equal(requests[0].openclaw,false)

    await send('stale draft')
    await page.locator('#toast').filter({hasText:'Main mode changed'}).waitFor()
    assert.equal(await message.inputValue(),'stale draft')
    assert(await page.locator('#send').isEnabled())

    await send('lost receipt draft')
    const check=page.locator('#outbox button:enabled')
    await check.waitFor()
    // Advertise a different destination after reload. Keep the original receipt.
    await page.route('**/api/history',route=>route.fulfill({json:{messages:[],openclaw:true}}))
    await page.reload()
    await online()
    await page.locator('#outbox').filter({hasText:'return to Local notebook'}).waitFor()
    assert.equal(await message.inputValue(),'lost receipt draft')
    assert.equal(await check.count(),0)
    assert.equal(requests.length,3)

    await page.unroute('**/api/history')
    await page.reload()
    await online()
    await check.click()
    await page.waitForFunction(()=>!document.querySelector('#outbox').textContent)
    assert.equal(await message.inputValue(),'')
    assert.equal(requests.length,4)
    assert.deepEqual(requests[3],requests[2])
    assert.equal(await page.locator('#messages').getByText('lost receipt draft',{exact:false}).count(),1)
    await send('rename before retry')
    await check.waitFor()
    assert.equal(await page.evaluate(async id=>{
      const response=await window.workspaceRequest('/api/edit',{
        method:'POST',headers:{'Content-Type':'application/json','X-Kinsabots':'1'},
        body:JSON.stringify({kind:'project',id,rev:1,name:'Revised sample'})
      })
      return response.ok
    },project),true)
    await check.click()
    await page.locator('#toast').filter({hasText:'This project changed'}).waitFor()
    assert.equal(await message.inputValue(),'rename before retry')
    await page.locator('#projectContext button').click()
    assert(await page.locator('#send').isEnabled())
    assert.equal(await page.locator('#outbox').innerText(),'')
    console.log('Project commands, mode changes and durable Main retries passed.')
  }finally{
    await browser?.close()
    child.kill()
    rmSync(home,{recursive:true,force:true})
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
