// Requires playwright-core, CHROME_PATH and Python. Nothing touches the operator's workspace.
'use strict'
const {chromium} = require('playwright-core')
const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {mkdtempSync,rmSync} = require('node:fs')
const {tmpdir} = require('node:os')
const {join} = require('node:path')

async function run() {
  assert(process.env.CHROME_PATH, 'Set CHROME_PATH to the Chromium executable')
  const home=mkdtempSync(join(tmpdir(),'kinsabots-test-'))
  let browser
  const child=spawn(process.env.PYTHON||'python3',['-B','server.py','--port','0'],{
    cwd:join(__dirname,'..'),
    env:{PATH:process.env.PATH,HOME:home,KINSABOTS_HOME:home,KINSABOTS_TZ:'UTC'},
    stdio:['ignore','pipe','inherit']
  })
  try {
    const url=await new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('exit',()=>reject(Error('Could not start the isolated server')))
      child.stdout.once('data',data=>resolve(new URL(String(data).trim().split(' ').pop())))
    })
    assert.equal(url.hostname,'127.0.0.1')
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH})
    const context=await browser.newContext({viewport:{width:390,height:760},isMobile:true,hasTouch:true,
      serviceWorkers:'block',acceptDownloads:false,timezoneId:'Pacific/Kiritimati'})
    const page=await context.newPage()
    page.setDefaultTimeout(7000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+new URL(r.url()).pathname)})
    await page.route('**/*',route=>{
      const target=new URL(route.request().url())
      if(target.origin===url.origin&&!target.pathname.includes('/demo/'))return route.continue()
      errors.push('Unexpected request '+target.pathname)
      return route.abort()
    })
    await page.addInitScript(()=>{
      window.alertHistory=[]
      window.permissions=0
      window.Notification=class {
        static permission='default'
        static async requestPermission(){window.permissions++;return this.permission='granted'}
        constructor(title,options){window.alertHistory.push({title,...options})}
      }
    })
    await page.goto(url.href)
    await page.locator('#priorities .dayEmpty').waitFor()
    assert.equal(await page.locator('html').getAttribute('data-mode'),'local')
    assert.doesNotMatch(await page.locator('#todayView').innerText(),/Alex|Fieldnotes/)
    const date=await page.locator('#todayDate').getAttribute('datetime')
    assert.equal(date,new Date().toISOString().slice(0,10))
    const brief=page.locator('#agendaHome .agHomeLinks').getByText('Brief')
    await brief.click()
    await page.locator('#briefBody').filter({hasText:'No active tasks'}).waitFor()
    await page.click('#briefPanel .close')
    await page.click('#openAlerts')
    assert.equal(await page.evaluate(()=>window.permissions),0)
    await page.click('#testNotification')
    await page.locator('#alertsStatus').filter({hasText:'Desktop alerts on'}).waitFor()
    assert.equal(await page.evaluate(()=>window.permissions),1)
    await page.click('#alertsPanel .close')
    const title='Schedule a print proof'
    const task=async name=>{
      await page.click('#newTodayTask')
      await page.fill('#captureTitle',name)
      await page.click('#captureTask [type=submit]')
      await page.locator('#priorities .priorityRow').filter({hasText:name}).waitFor()
    }
    await task(title)
    await brief.click()
    await page.locator('.briefChoice summary').filter({hasText:title}).click()
    await page.click('.briefAsk')
    await page.locator('#message').waitFor()
    assert((await page.locator('#message').inputValue()).includes(title))
    assert.equal(await page.locator('#messages .user').count(),0)
    const tab=key=>page.locator('[data-tab="'+key+'"]:visible').click()
    await tab('calendar')
    await page.locator('.agDue').filter({hasText:title}).waitFor()
    assert.equal(await page.locator('.agEvent').count(),0)
    await page.click('[data-view=month]')
    assert.equal(await page.locator('.agDate[aria-pressed=true]').getAttribute('data-date'),date)
    await page.locator('.agDue').filter({hasText:title}).waitFor()
    assert.equal(await page.locator('.agDates .agMark.agDeadline').count(),1)
    await tab('today')
    await page.click('#openAlerts')
    await page.locator('#alertsList .digestRow').filter({hasText:title}).waitFor()
    await page.uncheck('#alertsPanel [value=calendar]')
    assert.equal(await page.locator('#alertsList .digestRow').count(),0)
    await page.click('#alertsPanel .close')
    await task('Review shipment')
    const history=await page.evaluate(()=>window.alertHistory)
    assert.deepEqual(history.map(entry=>entry.body),['Desktop alerts on.','Due today'])
    assert(!JSON.stringify(history).includes(title))
    await page.click('#openAlerts')
    await page.check('#alertsPanel [value=calendar]')
    const other=await page.context().newPage()
    await other.goto(url.href)
    await other.evaluate(()=>localStorage.removeItem('kinsabots-community-alerts-v1'))
    await page.locator('#testNotification').filter({hasText:'Enable desktop alerts'}).waitFor()
    await other.close()
    await page.click('#alertsPanel .close')
    await task('Check delivery time')
    assert.deepEqual(await page.evaluate(()=>window.alertHistory),history)
    await page.click('#openAlerts')
    await page.click('#testNotification')
    await page.click('#testNotification')
    await page.locator('#alertsStatus').filter({hasText:'Desktop alerts off'}).waitFor()
    await page.click('#alertsPanel .close')
    await task('File a proof')
    assert.equal((await page.evaluate(()=>window.alertHistory)).length,history.length+1)
    await page.reload()
    await page.locator('#priorities .priorityRow').filter({hasText:"File a proof"}).waitFor()
    assert.equal(await page.evaluate(()=>window.permissions),0)
    assert.deepEqual(await page.evaluate(()=>window.alertHistory),[])
    assert.deepEqual(errors,[])
    console.log('Local workspace passed isolation, task capture, deadlines, time zone, notification consent, privacy, deduplication and settings')
  } finally {
    if(browser)await browser.close()
    if(child.pid&&child.exitCode===null&&child.signalCode===null){
      const exit=once(child,'exit')
      child.kill()
      await exit
    }
    rmSync(home,{recursive:true,force:true})
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
