'use strict'
// Loaded before app.js; globals are resolved only when the app invokes this view.
const devicesUI=(()=>{
 let snapshot=null
 const labels={available:'Available',supported:'Supported',requires_review:'Review each task',not_supported:'Not supported',not_connected:'Not connected',report_received:'Read only',waiting:'Waiting',stale:'Last seen',unavailable:'Unavailable',unknown:'Unknown'}
 const tones={connected:'good',available:'good',report_received:'good',stale:'warn',unavailable:'warn',not_connected:'neutral',unknown:'neutral'}
 const when=value=>typeof value==='number'&&Number.isFinite(value)&&value>0?new Date(value*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''
 function url(){
  const value=snapshot?.access?.mobile_url
  return typeof value==='string'&&/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:8444\/$/.test(value)?value:''
 }
 function apply(value){snapshot=value&&Array.isArray(value.devices)?value:null}
 function card(d){
  const connection=d.connection||{},caps=Array.isArray(d.capabilities)?d.capabilities.slice(0,5):[]
  return `<article class="deviceCard" data-device="${esc(d.id)}"><div class="deviceCardTop"><div class="deviceSymbol">${icon('hub',25)}</div><span class="deviceStatus ${tones[connection.state]||'neutral'}"><span aria-hidden="true"></span>${esc(connection.label||'Unknown')}</span></div><div class="deviceRole">${esc(d.role)}</div><h2>${esc(d.name)}</h2>${d.alias&&d.alias!==d.role?`<p class="deviceAlias">${esc(d.alias)}</p>`:''}<p class="deviceDescription">${esc(connection.detail)}</p><div class="deviceCapabilities">${caps.map(cap=>`<div><span><b>${esc(cap.label)}</b></span><span class="deviceCapabilityState">${esc(labels[cap.state]||'Unknown')}</span></div>`).join('')}</div>${connection.observed_at?`<p class="deviceObserved">${d.id==='openclaw'?'Service checked':'Activity observed'} ${esc(when(connection.observed_at))}</p>`:''}<details class="deviceDetails"><summary>Connection details</summary>${caps.map(cap=>`<p><b>${esc(cap.label)}</b><small>${esc(cap.detail)}</small></p>`).join('')}</details><p class="deviceNext">${esc(d.next_step)}</p></article>`
 }
 function services(){
  const names={vault:'Obsidian vault',search:'Memory retrieval',t3:'T3 Code',codex:'Codex',jarvis:'OpenClaw / Jarvis'}
  const checks=(Array.isArray(state?.probes)?state.probes:[]).filter(p=>names[p.key]).slice(0,10)
  const backup=state?.backup,at=typeof backup?.at==='string'?Date.parse(backup.at):NaN
  return `<details class="deviceServices"><summary>Service checks and backup <span>${checks.length?esc(checks.length)+' recorded checks':'No checks recorded'}</span></summary><p class="muted">These are the last recorded service checks. Each shows when it was observed.</p><div class="deviceServiceRows">${checks.map(p=>`<div><span><b>${esc(names[p.key])}</b><small>${esc(p.detail||'No detail recorded.')}</small>${when(p.checked)?`<small>Checked ${esc(when(p.checked))}</small>`:''}</span><span class="deviceCapabilityState">${esc(({ok:'Checked',ready:'Checked',available:'Available at check',error:'Needs attention',unavailable:'Unavailable at check',offline:'Unavailable at check'})[p.status]||'Check needed')}</span></div>`).join('')||'<p class="muted">No service checks have been recorded.</p>'}<div><span><b>Latest backup</b><small>${Number.isFinite(at)?esc(new Date(at).toLocaleString())+' · '+(backup.app?'App database verified':'Vault and notes only'):'No verified backup is recorded.'}</small></span></div></div>${btn('probe','Run service checks','check','pill')}</details>`
 }
 function render(){
  const cards=(snapshot?.devices||[]).filter(d=>d&&['openclaw','laptop'].includes(d.id)).slice(0,2),link=url()
  return `<section class="devicesWorkspace">${heading('Devices and accounts','Connections',btn('devRefresh','Refresh status','clock','pill'))}<p class="lead">Your workspace and connected services.</p>${cards.length?`<div class="deviceGrid">${cards.map(card).join('')}</div>`:'<div class="note" role="status">Device status could not be loaded. Refresh to try again.</div>'}<section class="deviceAccess"><div><span class="deviceRole">Phone and other browsers</span><h2>Take Kinsabots with you</h2><p>${esc(snapshot?.access?.detail||'Connect to Tailscale with your own account, then open your private app link.')}</p><small>${esc(snapshot?.access?.identity_note||'App access and computer control have separate connection states.')}</small></div>${link?`<div class="deviceAccessLink"><a href="${esc(link)}" target="_blank" rel="noopener noreferrer" aria-label="Open the private Kinsabots app">${esc(link)}</a>${btn('devCopyAddress','Copy app link','copy','pill')}${snapshot?.access?.mac_download_url===link+'download/Kinsabots.zip'?`<a class="pill" href="${esc(snapshot.access.mac_download_url)}" target="_blank" rel="noopener noreferrer">Download Mac app ${icon('arrow',15)}</a><small>Version 2 · Save any old drafts, quit Kinsabots, then replace the app in Applications. Your chats stay on the hub.</small>`:''}</div>`:'<p class="muted">Open this workspace in your browser.</p>'}</section>${typeof gmailConnectionUI!=='undefined'?gmailConnectionUI.render():''}${services()}</section>`
 }
 async function action(a){
  if(a==='devRefresh'){await load(false);notify('Updated device status.');return true}
  if(a==='devCopyAddress'){await copy(url());return true}
  return false
 }
 function init(){}
 return {apply,render,action,init}
})()
