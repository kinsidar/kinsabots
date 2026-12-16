'use strict'
// Owner browsing only. Source bodies stay in page RAM; only query and filters persist.
const memoryLibraryUI=(()=>{
 let source='all',query='',offset=0,listing=null,detail=null,detailKey='',contentOffset=0,raw=false,initialized=false,lastSearch='memory',sourceOrigin=null
 const sources={all:'All knowledge',kinsabots:'Kinsabots',obsidian:'Obsidian'}
 const audience=value=>value==='shared'?'All topics':value==='main'?'Main':state.projects.find(p=>p.id===value)?.name||value[0]?.toUpperCase()+value.slice(1)
 const localURL=id=>'#memory-source/'+encodeURIComponent(id)
 const date=t=>t?new Date(typeof t==='number'?t*1000:t).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):''
 const memoryActions=r=>`${btn('correct','Edit','edit','text',r.memory_id)}${r.rev>1?btn('undo','Undo','back','text',r.memory_id):''}${state.proposals.some(x=>x.mid===r.memory_id&&x.rev===r.rev)?'<span class="muted">Draft in Obsidian Inbox</span>':btn('propose','Propose to Obsidian','project','text',r.memory_id)}${btn('forget','Forget','','text',r.memory_id)}`
 const pageNumber=value=>/^\d{1,5}$/.test(value||'')?Math.min(199,Number(value)):0
 function rememberOrigin(route,destination){if(!/^(memory|search)(\?|$)/.test(route)||!destination.startsWith('memory-source/'))return;sourceOrigin={route,destination:destination.split('?')[0]};try{sessionStorage.setItem('kinsabots.source-origin',JSON.stringify(sourceOrigin))}catch{}}
 const searchRoute=()=>`memory?${new URLSearchParams({q:query,source,page:String(offset/25)})}`
 const sourceRoute=()=>`memory-source/${encodeURIComponent(detailKey)}?${new URLSearchParams({page:String(contentOffset/8000),raw:raw?'1':'0'})}`
 function coverage(data){
  const problems=Object.entries(data?.coverage||{}).filter(([,x])=>['unavailable','partial'].includes(x.status))
  return problems.length?`<p class="note mlCoverage" role="status">${problems.map(([k,x])=>esc(sources[k])+': '+(x.status==='unavailable'?'could not be read right now':'only part of the collection was read')).join('. ')}. Results may be incomplete.</p>`:''
 }
 function card(r){
  const app=r.source_system==='kinsabots'
  return `<article class="mlCard ${app?'memoryline':''}" data-memory-source="${esc(r.source_system)}"><div class="mlMeta"><span class="mlSource ${app?'mlApp':'mlVault'}">${icon(app?'save':'memory',14)} ${esc(r.source_label)}</span><span>${app?esc(audience(r.scope))+' · '+esc(r.kind||'reference'):esc(r.status||'Canonical note')}</span><time>${app?'Memory updated':'Note modified'} ${esc(date(r.updated))}</time>${!app&&r.recorded_date?`<span>Evidence dated ${esc(r.recorded_date)}</span>`:''}</div><a class="mlTitle" href="${localURL(r.id)}">${esc(r.title||'Saved memory')}${icon('next',16)}</a><p class="mlExcerpt">${esc(r.body)}</p><div class="mlFoot"><small>${esc(app?r.source:r.path||r.source)}</small><a class="text" href="${localURL(r.id)}">${app?'Inspect memory':'Read note'} ${icon('next',14)}</a></div>${app?`<div class="tools">${memoryActions(r)}</div>`:''}</article>`
 }
 function render(){
  const rows=listing?.records||[],selection=listing?.selection||{},counts=listing?.counts||{}
  const summary=query?`${selection.matched_records||0} matches${selection.source_incomplete?' in the sources read':''}`:source==='all'?`${counts.kinsabots||0} memories · ${counts.obsidian||0} notes`:`${counts[source]||0} ${source==='kinsabots'?'memories':'notes'}`
  return heading('Saved memory and source notes','Knowledge',btn('memorize','New memory','plus','solid'))+
   `<form id="memoryLibrarySearch" class="find mlSearch">${icon('search')}<input id="query" type="search" maxlength="300" value="${esc(query)}" placeholder="Search Kinsabots and Obsidian" aria-label="Search knowledge"><button class="mini" aria-label="Search knowledge">${icon('next')}</button></form><div class="mlFilters" role="group" aria-label="Knowledge source">${Object.entries(sources).map(([id,label])=>`<button type="button" data-act="mlSource" data-id="${id}" aria-pressed="${source===id}" class="pill ${source===id?'mlSelected':''}">${esc(label)}</button>`).join('')}${query?btn('mlClear','Clear search','','text'):''}</div><div class="mlSummary"><span id="memorySearchStatus" role="status" aria-live="polite">${esc(summary)} · ${query?'Best matches':'Recently changed'}</span>${btn('mlRefresh','Refresh','clock','text')}</div>${coverage(listing)}<div id="memories" class="mlResults">${rows.map(card).join('')||`<p class="empty">${query?'No matching records in the sources read. Try another phrase or source.':'No current records are available in this view.'}</p>`}</div><div class="mlPagination">${offset?btn('mlPrevious','Previous','back','pill'):''}${selection.has_more?btn('mlNext','More results','next','pill'):''}</div><div class="mlRelated"><a href="#reviews">${icon('check',18)} Reviews <span>${state.knowledgeReviews?.count||0} need approval · ${state.dailyReviews?.count||0} captured</span>${icon('next',15)}</a><a href="#sources/tax">${icon('project',18)} Tax documents <span>Original PDFs and spreadsheets</span>${icon('next',15)}</a></div><p class="muted mlBoundary">Memories stay in Kinsabots; notes stay in Obsidian. Captures and drafts stay in Reviews. A file’s modification date is not its evidence date.</p>`
 }
 function wikiURL(target,r){
  let name=target.split('#')[0].trim()
  if(!name||/[\x00-\x1f\\:?%]/.test(name)||name.split('/').some(x=>!x||x==='.'||x==='..'))return null
  if(!/\.md$/i.test(name))name+='.md'
  const canonical=/^(People|Projects|Areas|References|Ideas|Meetings)\//
  const path=canonical.test(name)?name:(r.path||'').split('/').slice(0,-1).concat(name).join('/')
  return canonical.test(path)?localURL('vault:'+path):null
 }
 function inline(text,r){
  // Every token is escaped before insertion. Raw HTML and embedded images never execute.
  const pattern=/(`[^`\n]+`|\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\([^\s)]+\)|\*\*[^*\n]+\*\*)/g
  let html='',start=0
  for(const match of text.matchAll(pattern)){
   html+=esc(text.slice(start,match.index));const token=match[0]
   if(token.startsWith('`'))html+='<code>'+esc(token.slice(1,-1))+'</code>'
   else if(token.startsWith('**'))html+='<strong>'+esc(token.slice(2,-2))+'</strong>'
   else if(token.startsWith('[[')){
    const [target,label]=token.slice(2,-2).split('|'),href=wikiURL(target,r)
    html+=href?`<a href="${href}">${esc(label||target)}</a>`:esc(label||target)
   }else{
    const [,label,destination]=token.match(/^\[([^\]]+)\]\((.+)\)$/);let href=''
    try{const u=new URL(destination);if(['https:','http:'].includes(u.protocol))href=u.href}catch{}
    html+=href?`<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:esc(label)
   }
   start=match.index+token.length
  }
  return html+esc(text.slice(start))
 }
 function markdown(body,r){
  const lines=String(body).split('\n');let out='',paragraph=[],list=[],code=null
  const flush=()=>{if(paragraph.length){out+='<p>'+inline(paragraph.join('\n'),r)+'</p>';paragraph=[]}if(list.length){out+='<ul>'+list.join('')+'</ul>';list=[]}}
  const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(x=>x.trim())
  for(let i=0;i<lines.length;i++){
   const line=lines[i]
   if(/^\s*```/.test(line)){if(code!==null){out+='<pre><code>'+esc(code.join('\n'))+'</code></pre>';code=null}else{flush();code=[]}continue}
   if(code!==null){code.push(line);continue}
   if(!line.trim()){flush();continue}
   if(line.includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1])){
    flush();const heads=cells(line);i++;let rows=''
    while(i+1<lines.length&&lines[i+1].includes('|')&&lines[i+1].trim()){rows+='<tr>'+cells(lines[++i]).map(x=>'<td>'+inline(x,r)+'</td>').join('')+'</tr>'}
    out+='<div class="mlTable"><table><thead><tr>'+heads.map(x=>'<th scope="col">'+inline(x,r)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';continue
   }
   const heading=line.match(/^(#{1,6})\s+(.+)$/),item=line.match(/^\s*(?:[-*+] |\d+\. )(.+)$/)
   if(heading){flush();const level=Math.min(6,heading[1].length+1);out+=`<h${level}>${inline(heading[2],r)}</h${level}>`;continue}
   if(item){if(paragraph.length)flush();const check=item[1].match(/^\[([ xX])\]\s+(.*)$/);list.push('<li>'+ (check?`<span class="mlCheckbox" role="img" aria-label="${check[1]===' '?'Not completed':'Completed'}">${check[1]===' '?'☐':'☑'}</span> ${inline(check[2],r)}`:inline(item[1],r))+'</li>');continue}
   if(/^>\s?/.test(line)){flush();out+='<blockquote>'+inline(line.replace(/^>\s?/,''),r)+'</blockquote>';continue}
   if(/^\s*(---+|\*\*\*+)\s*$/.test(line)){flush();out+='<hr>';continue}
   if(list.length)flush();paragraph.push(line)
  }
  flush();if(code!==null)out+='<pre><code>'+esc(code.join('\n'))+'</code></pre>'
  return out
 }
 function renderSource(){
  const r=detail?.records?.[0],origin=sourceOrigin?.destination===location.hash.slice(1).split('?')[0]?sourceOrigin.route:lastSearch,back=`<div class="chattop"><a href="#${esc(origin)}">${icon('back',16)} ${origin.startsWith('search')?'Search results':'Knowledge'}</a>${btn('mlRefreshSource','Read current source','clock','text')}</div>`
  if(!r)return back+heading('Current source unavailable','This record could not be read')+coverage(detail)+'<p class="note">It may have changed, been removed, or no longer belong in this view. Search again for a current source.</p>'
  const app=r.source_system==='kinsabots',allowed=r.main_accessible===true
  return back+heading(app?'Approved Kinsabots memory':'Curated Obsidian note',r.title||'Source')+`<section id="memoryLibrarySource" class="mlSourceView"><div class="mlMeta"><span class="mlSource ${app?'mlApp':'mlVault'}">${icon(app?'save':'memory',14)} ${esc(r.source_label)}</span><span>${app?esc(audience(r.scope))+' · Revision '+r.rev:esc(r.status||'Current')+' · Read only'}</span></div>${coverage(detail)}<div class="mlSourceActions">${allowed?btn('mlDiscuss','Use in Main','main','solid'):'<p class="muted">This memory belongs to '+esc(audience(r.scope))+'. It is not available to Main.</p>'}${btn('mlToggleRaw',raw?'Read formatted note':'View source text','','pill')}</div>${app?`<p class="muted">Memory updated ${esc(date(r.updated))}</p>`:`<p class="mlPath">${esc(r.path)}</p><p class="muted">Page ${Math.floor(r.content_offset/8000)+1} of ${Math.max(1,Math.ceil(r.total_characters/8000))} · Lines ${r.line_start}–${r.line_end}${r.continues_line?' · Continues the previous line':''}${r.recorded_date?' · Evidence dated '+esc(r.recorded_date):''}. Note modified ${esc(date(r.file_modified_at))}.</p>`}${raw?`<pre class="mlSourceBody">${esc(r.body)}</pre>`:`<div class="mlRendered">${markdown(r.body,r)}</div>`}${app?`<p class="muted">${esc(r.source)}</p><div class="tools">${memoryActions(r)}</div>`:`<div class="mlPagination">${r.previous_content_offset!==null?btn('mlPreviousSource','Previous page','back','pill'):''}${r.next_content_offset!==null?btn('mlNextSource','Next page','next','pill'):''}</div><p class="muted">Links open eligible current notes; unavailable or private sources remain closed. Reading does not change the original.</p>`}<details class="mlReceipt"><summary>Source details</summary><dl><dt>Source ID</dt><dd>${esc(r.id)}</dd><dt>Current content hash</dt><dd>${esc(r.content_hash)}</dd><dt>Read</dt><dd>${esc(new Date(detail.checked_at*1000).toLocaleString())}</dd></dl></details></section>`
 }
 async function fetch(view,key){
  const params=new URLSearchParams(location.hash.split('?')[1]||'')
  if(view==='memory'){
   if(!location.hash.includes('?')){try{const saved=sessionStorage.getItem('kinsabots.memory-search');if(saved){const p=new URLSearchParams(saved);for(const [k,v] of p)params.set(k,v)}}catch{}}
   query=(params.get('q')||'').slice(0,300);source=Object.hasOwn(sources,params.get('source'))?params.get('source'):'all';offset=pageNumber(params.get('page'))*25
   lastSearch=searchRoute();try{sessionStorage.setItem('kinsabots.memory-search',lastSearch.split('?')[1])}catch{}
   const request={action:query?'search':'browse',source,query,offset,limit:25}
   return {data:await api('memory-library',request),request}
  }
  if(view==='memory-source'){
   try{const saved=JSON.parse(sessionStorage.getItem('kinsabots.source-origin'));if(saved&&typeof saved.route==='string'&&/^(memory|search)(\?|$)/.test(saved.route)&&saved.route.length<1800&&typeof saved.destination==='string')sourceOrigin=saved}catch{}
   raw=params.get('raw')==='1';contentOffset=pageNumber(params.get('page'))*8000
   const request={action:'get',source:'all',ids:[key],content_offset:contentOffset}
   return {data:await api('memory-library',request),request}
  }
  return null
 }
 function apply(view,result){if(!result)return;if(view==='memory')listing=result.data;else if(view==='memory-source'){detail=result.data;detailKey=result.request.ids[0]}}
 async function action(a,id){
  if(!a.startsWith('ml'))return false
  if(a==='mlDiscuss'){
   const r=detail?.records?.[0];if(!r?.main_accessible)throw Error('This source is not available to Main.')
   const source={id:r.id,title:(r.title||'Knowledge source').slice(0,160),source_system:r.source_system,scope:r.scope||'main',content_hash:r.content_hash,route:localURL(r.id).slice(1)}
   if(embeddedLibrary)libraryMessage('kinsabots:knowledge',{source})
   else location.href='./#main?'+new URLSearchParams({source:r.id,hash:r.content_hash})
   return true
  }
  if(a==='mlSource'){source=Object.hasOwn(sources,id)?id:'all';query=$('#query')?.value.trim()||'';offset=0}
  if(a==='mlClear'){query='';offset=0}
  if(a==='mlNext')offset+=25
  if(a==='mlPrevious')offset=Math.max(0,offset-25)
  if(a==='mlNextSource')contentOffset=detail?.records?.[0]?.next_content_offset??0
  if(a==='mlPreviousSource')contentOffset=detail?.records?.[0]?.previous_content_offset??0
  if(a==='mlRefreshSource')contentOffset=0
  if(a==='mlToggleRaw')raw=!raw
  await go(['mlNextSource','mlPreviousSource','mlRefreshSource','mlToggleRaw'].includes(a)?sourceRoute():searchRoute(),false)
  return true
 }
 function init(){
  if(initialized)return;initialized=true
  document.addEventListener('submit',async event=>{
   if(event.target.id!=='memoryLibrarySearch')return
   event.preventDefault();query=$('#query').value.trim();offset=0
   try{await go(searchRoute(),false)}catch(error){fail(error)}
  })
 }
 return {fetch,apply,render,renderSource,action,init,rememberOrigin}
})()
