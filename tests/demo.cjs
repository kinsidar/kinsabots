// Run with playwright-core and CHROME_PATH pointing to an installed Chromium.
// Supply the static site directory URL as an optional command-line argument.
'use strict'
const {chromium} = require('playwright-core')
const assert = require('node:assert/strict')
const root = new URL(process.argv[2] || 'http://127.0.0.1:8612/docs/')
if (!root.pathname.endsWith('/')) root.pathname += '/'
assert(process.env.CHROME_PATH, 'Set CHROME_PATH to the Chromium executable')

async function exercise(browser, width) {
  const mobile = width < 980
  const context = await browser.newContext({
    viewport:{width, height:850}, isMobile:mobile, hasTouch:mobile,
    serviceWorkers:'block', acceptDownloads:false
  })
  const errors = []
  try {
    await context.route('**/*', route => {
      const request = route.request(), url = new URL(request.url())
      if (url.origin === root.origin && url.pathname.startsWith(root.pathname)
          && !url.pathname.includes('/api/') && !url.search
          && request.method()==='GET'
          && (['document','stylesheet','script','image','font'].includes(request.resourceType())
              || (request.resourceType()==='other' && url.pathname===root.pathname+'icon.svg')))
        return route.continue()
      errors.push('Unexpected request ' + url.pathname)
      return route.abort()
    })
    await context.routeWebSocket('**/*', socket => {
      errors.push('Unexpected WebSocket')
      socket.close()
    })
    context.on('response', r => {if (r.status()>=400) errors.push(r.status()+' '+new URL(r.url()).pathname)})
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => {if(m.type()==='error') errors.push(m.text())})
    const library = page.frameLocator('#library')
    const tab = key => page.locator('[data-tab="'+key+'"]:visible').click()
    const more = async key => {
      if (mobile) await tab('more')
      await page.locator('[data-library="'+key+'"]:visible').click()
    }
    const send = async (text, expected) => {
      await page.fill('#message',text)
      await page.click('#send')
      await page.locator('#messages .assistant').last().filter({hasText:expected}).waitFor()
    }
    const title = 'Bring the contact sheets'
    const converted = 'Pick stock for the print proof'
    const cards = library.locator('.taskCard')
    await page.goto(root.href)
    await page.locator('#connectionLabel').filter({hasText:'Demo'}).waitFor()
    await page.locator('#messages a[href*="task/"]').first().click()
    await library.getByRole('heading',{name:'Approve the Fieldnotes cover'}).waitFor()
    await page.click('#closeDetails')
    await send('Draft a reply', 'Draft to the printer')
    await send('Add a task to bring the contact sheets',title)
    await tab('tasks')
    await cards.filter({hasText:title}).waitFor()
    await library.locator('[data-act=taskInbox]').click()
    await library.locator('[data-act=taskFromMail]').first().click()
    await library.locator('#taskTitle').fill(converted)
    await library.locator('#taskNext').fill('Compare two paper samples.')
    await library.locator('[data-act=taskSave]').click()
    await library.getByRole('heading',{name:converted}).waitFor()
    assert.match(await library.locator('#main').innerText(),/Choose a paper stock/)
    if (mobile) await more('project')
    else await tab('projects')
    await library.locator('a[href="#brief/launch"]').click()
    await library.locator('.projectTasks').filter({hasText:'Approve the Fieldnotes cover'}).waitFor()
    await tab('memory')
    await library.locator('#memoryLibrarySearch #query').fill('Fieldnotes')
    await library.locator('#memoryLibrarySearch #query').press('Enter')
    await library.locator('.mlCard[data-memory-source=obsidian] .mlTitle').filter({hasText:'After Hours'}).click()
    await library.locator('[data-act=mlDiscuss]').waitFor()
    await more('history')
    await library.locator('#threads [data-act=chat]').filter({hasText:'Which cover'}).click()
    await library.locator('#posts').filter({hasText:'orange streetlight'}).waitFor()
    await more('hub')
    await library.locator('.deviceCard').filter({hasText:'Travel laptop'}).waitFor()
    assert.equal(await library.locator('.deviceCard').count(),2)
    await tab('main')
    assert(await page.locator('#messages').getByText(title,{exact:true}).isVisible())
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1),'Shell overflow')
    await page.click('#connectionButton')
    await Promise.all([page.waitForEvent('domcontentloaded'), page.click('#resetDemo')])
    await page.locator('#messages .assistant').first().waitFor()
    assert.equal(await page.locator('#messages .user').count(),1)
    await tab('tasks')
    await cards.filter({hasText:'Approve the Fieldnotes cover'}).waitFor()
    for(const text of [title,converted]) assert.equal(await cards.filter({hasText:text}).count(),0)
    assert.deepEqual(errors,[])
    console.log(width+'px passed Main, tasks, inbox conversion, projects, memory, chats, devices, reset and network isolation')
  } catch (e) {
    if (errors.length) console.error(errors)
    throw e
  } finally {
    await context.close()
  }
}
;(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH})
  try {
    for (const width of [1280,375]) await exercise(browser,width)
  } finally { await browser.close() }
})().catch(error=>{console.error(error);process.exitCode=1})
