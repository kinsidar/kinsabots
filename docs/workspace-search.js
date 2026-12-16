'use strict'
const workspaceSearchUI=(()=>{
 const kinds={all:'Everything',knowledge:'Knowledge',tasks:'Tasks',projects:'Projects',conversations:'Conversations'}
 let query='',kind='all',offset=0,result=null
 const route=()=>`search?${new URLSearchParams({q:query,kind,page:String(offset/10)})}`
 async function fetch(){
  const params=new URLSearchParams(location.hash.split('?')[1]||'')
  query=(params.get('q')||'').trim().slice(0,300);kind=Object.hasOwn(kinds,params.get('kind'))?params.get('kind'):'all'
  offset=kind!=='all'&&/^\d{1,3}$/.test(params.get('page')||'')?Math.min(499,Number(params.get('page')))*10:0
  return query?api('workspace-search',{query,kind,offset,limit:10}):null
 }
 function apply(data){result=data}
 function record(r){
  const url=typeof r.source_url==='string'&&r.source_url.startsWith('#')?r.source_url:'#search'
  const label=r.source_label||kinds[r.result_kind],date=r.updated?new Date(r.updated*1000).toLocaleDateString():''
  return `<article class="wsRecord"><div><a href="${esc(url)}">${esc(r.title||'Untitled')}</a><p>${esc((r.body||'').slice(0,260))}</p><small>${esc(label)}${r.status?' · '+esc(r.status):''}${date?' · '+(r.source_system==='obsidian'?'Note modified ':'Updated ')+esc(date):''}</small></div>${icon('next',18)}</article>`
 }
 function render(){
  const groups=result?.groups||[],count=groups.reduce((total,g)=>total+g.records.length,0)
  return heading('Across your workspace','Search')+`<form id="workspaceSearch" class="find"><label class="srOnly" for="workspaceQuery">Search workspace</label>${icon('search')}<input id="workspaceQuery" type="search" maxlength="300" value="${esc(query)}" placeholder="Find a task, note, project or conversation"><button class="mini" aria-label="Search workspace">${icon('next')}</button></form><div class="mlFilters" role="group" aria-label="Result type">${Object.entries(kinds).map(([id,label])=>`<button class="pill ${kind===id?'mlSelected':''}" data-act="wsKind" data-id="${id}" aria-pressed="${kind===id}">${esc(label)}</button>`).join('')}</div><p class="muted wsBoundary">Saved knowledge, task fields, project briefs and Kinsabots conversation titles. Main messages stay in Main history.</p><p role="status" aria-live="polite">${query?`${count} results shown${result?.partial?' · Some sources are incomplete':''}`:'Enter a name, topic or phrase.'}</p>${groups.map(group=>`<section class="wsGroup"><div class="sub"><h2>${esc(group.label)} <span class="tag">${group.matched}${group.partial?'+':''}</span></h2></div><p class="muted">${esc(group.match_fields)}</p>${group.partial?'<p class="note" role="status">This source is incomplete or unavailable. Missing results do not confirm absence.</p>':''}${group.records.map(record).join('')||'<p class="empty">No matches in the records searched.</p>'}${group.has_more?btn('wsMore',kind==='all'?'More '+group.label.toLowerCase():'Next results','next','pill',group.kind):''}</section>`).join('')}${offset?btn('wsPrevious','Previous results','back','pill'):''}`
 }
 async function action(a,id){
  if(a==='wsKind'){kind=Object.hasOwn(kinds,id)?id:'all';query=$('#workspaceQuery')?.value.trim()||'';offset=0}
  if(a==='wsMore'){if(kind===id)offset+=10;else{kind=id;offset=10}}
  if(a==='wsPrevious')offset=Math.max(0,offset-10)
  return go(route(),false)
 }
 function init(){document.addEventListener('submit',event=>{if(event.target.id!=='workspaceSearch')return;event.preventDefault();query=$('#workspaceQuery').value.trim();offset=0;go(route(),false).catch(fail)})}
 return {fetch,apply,render,action,init}
})()
