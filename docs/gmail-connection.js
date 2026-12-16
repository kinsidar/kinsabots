'use strict'
// OAuth codes are transient form input, never a draft or browser storage record.
const gmailConnectionUI={
 value:null,busy:false,request:null,dialogToken:null,version:0,
 async status(){
  if(this.busy)return null;
  const version=this.version;
  const value=await api('gmail-connection',{action:'status'}).catch(()=>({state:'unknown',message:'Saved Gmail status could not be loaded. Refresh to try again.'}));
  return {version,value}
 },
 apply(value){
  if(value.state!==this.value?.state||value.verified_at!==this.value?.verified_at)taskboardUI.inbox=null;
  this.value=value
 },
 render(){const v=this.value;return `<section class="inboxCard gmailConnection"><div class="row spread"><div><span class="eyebrow">Connection</span><h2>Personal Gmail</h2></div><span class="tag">${v?.state==='verified'?'Read-only access':v?.state==='consent_required'?'Waiting for you':'Setup and status'}</span></div><p>${esc(v?.account?.address||'Your personal Google account')}</p><p>${esc(v?.message||'Connect once to review inbox headers and make tasks from selected messages.')}</p>${btn('gmailConnect','Manage personal Gmail','','pill')}</section>`},
 prepareRefresh(){return {safe:!this.busy&&!$('#gmailCallback')?.value,reason:'Finish the personal Gmail connection step before refreshing.'}},
 content(){const v=this.value||{},pending=v.state==='consent_required',url=v.authorization_url;
  return `<p><b>${esc(v.account?.address||'Personal Gmail')}</b></p><p>${esc(v.message||'Check the current connection step.')}</p><p class="muted">Read-only Gmail access. This connection cannot send, archive or mark mail read. Your existing Drive connection and the Jarvis mailbox stay separate.</p>${v.state==='verified'?`<p>Last verified ${v.verified_at?esc(stamp(v.verified_at)):'on the hub'}.</p>${btn('gmailCheck','Check connection','check','solid')}`:''}${['not_connected','expired','unavailable'].includes(v.state)?btn('gmailStart',v.state==='not_connected'?'Start read-only Google connection':'Reconnect personal Gmail','','solid'):''}${pending?`${url?`<p><a class="solid" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Continue with Google ${icon('arrow',15)}</a></p>`:btn('gmailResume','Resume Google consent','','solid')}<p>After you approve access, the localhost page usually says “This site can’t be reached.” That’s expected. Copy the full address from your browser’s address bar and paste it only in the field below. It contains a one-time code. Keep it out of chats and screenshots.</p><label class="field">Returned localhost address<input id="gmailCallback" type="password" autocomplete="off" spellcheck="false" maxlength="16000" placeholder="http://127.0.0.1:…/oauth2/callback?…"></label>${btn('gmailComplete','Verify personal Gmail','check','solid')}<p class="muted">${v.expires_at?'This step expires '+esc(stamp(v.expires_at))+'.':''} The returned address is used once and is not saved as an app draft.</p>`:''}<p id="gmailProblem" class="note" role="alert" hidden></p><div class="tools">${btn('gmailStatus','Refresh setup status','clock','text')}${btn('close','Close','','text')}</div>`
 },
 async action(action){
  if(this.busy)return;
  const opening=action==='gmailConnect',token=opening?uid():this.dialogToken;
  if(opening)this.dialogToken=token;
  let payload={action:'status'};
  if(action==='gmailStart'){this.request=this.request||uid();payload={action:'start',request:this.request,confirm:'personal-gmail-readonly'}}
  else if(action==='gmailResume')payload={action:'resume',flow:this.value?.flow};
  else if(action==='gmailCheck')payload={action:'check'};
  else if(action==='gmailComplete'){
   const input=$('#gmailCallback');if(!input?.value.trim())return notify('Paste the returned localhost address first.');
   payload={action:'complete',flow:this.value?.flow,callback:input.value.trim()};input.value='';
  }
  const path=location.href;this.busy=true;this.version++;
  if(opening)showDialog('Personal Gmail','<p role="status">Checking your connection setup…</p>');
  const panel=modal.querySelector('.panel');for(const b of panel?.querySelectorAll('button,input')||[])if(b.dataset.act!=='close')b.disabled=true;
  try{
   const result=await api('gmail-connection',payload);this.apply(result);
   const card=main.querySelector(view==='hub'?'.gmailConnection':'.inboxCard');
   if(card&&main.dataset.path===location.hash&&['tasks','hub'].includes(view))card.outerHTML=view==='hub'?this.render():taskboardUI.inboxCard();
   if(result.state!=='consent_required')this.request=null;
   if(this.dialogToken===token&&location.href===path&&modal.open&&modal.querySelector('.panel')===panel)showDialog('Personal Gmail',this.content());
  }catch(error){
   if(this.dialogToken===token&&location.href===path&&modal.open&&modal.querySelector('.panel')===panel){
    if(opening)showDialog('Personal Gmail',this.content());const problem=$('#gmailProblem');if(problem){problem.textContent=error.message||'The connection step could not be checked.';problem.hidden=false}
   }else notify('The personal Gmail setup could not be checked. Reopen its connection details.');
  }finally{this.busy=false;if(panel?.isConnected)for(const b of panel.querySelectorAll('button,input'))b.disabled=false;payload.callback=''}
 }
}
