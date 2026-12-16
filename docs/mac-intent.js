'use strict'

// Suggest a review from the current message alone. Never submit or run anything.
function resolveMacDevice(text, apps=[], verifiedClient=null){
 const raw=text.toLowerCase()
 const personal=/\blaptop\b|\b(?:my |the )?personal (?:mac(?:book)?|computer|laptop)\b/.test(raw)
 const hub=/\bopen\s?claw(?: (?:mac(?:book)?|laptop|hub))?\b/.test(raw)
 const local=/\b(?:this|local|current|my) (?:mac(?:book)?|computer|laptop)\b/.test(raw)
 const unknown=/\b(?:iphone|ipad|my phone)\b/.test(raw)
 const unknownName=raw.match(/\b(?:on|using|via)\s+(?:(?:my|the)\s+)?([a-z][\w-]*(?:\s+(?:mac|macbook|laptop|computer))?)(?=\s*(?:[?.!,]|$)|\s+(?:and|then|please|open|check|read|launch|show)\b)/)
 const known=new Set([...apps.map(a=>a.toLowerCase()),'apple music','hub','laptop','openclaw mac','openclaw macbook','spotify','ical','itunes','ibooks'])
 if(personal&&hub)return {device:null,state:'ambiguous',detail:'Choose Laptop or the OpenClaw hub for this task.'}
 if(personal)return {device:'laptop',state:'resolved',detail:'Laptop · Personal Mac'}
 if(hub)return {device:'openclaw',state:'resolved',detail:'OpenClaw hub'}
 if(local)return verifiedClient==='openclaw'||verifiedClient==='laptop'?{device:verifiedClient,state:'resolved',detail:verifiedClient==='openclaw'?'OpenClaw hub':'Laptop · Personal Mac'}:{device:null,state:'ambiguous',detail:'Which Mac: Laptop or the OpenClaw hub? This browser has no verified device identity.'}
 if(unknown||(unknownName&&!known.has(unknownName[1].toLowerCase())))return {device:null,state:'unknown',detail:'That computer is not a verified task destination. Choose Laptop or the OpenClaw hub.'}
 return {device:'openclaw',state:'resolved',detail:'OpenClaw hub'}
}
function suggestMacTask(text, apps, verifiedClient=null){
 if(typeof text!=='string'||!Array.isArray(apps)||!apps.length)return null
 const raw=text.trim().toLowerCase().replace(/[‘’]/g,"'")
 // Skip long or pasted material, quotes, examples and requests for guidance.
 if(!raw||raw.length>500||/[\r\n`"“”<>]|(?:^|\s)'|https?:\/\//.test(raw))return null
 if(/\b(how|help me|explain|example|hypothetical|suppose|imagine|pretend|simulate|if i|if you|recommend\w*|suggest\w*|best|advice|tutorial|guide|alternatives?|pricing|reviews?|lyrics|versus|vs)\b/.test(raw))return null
 if(/\b(no|not|never|don'?t|won'?t|can'?t|wouldn'?t|shouldn'?t|avoid|instead of|without (?:opening|using|accessing))\b/.test(raw))return null
 const destination=resolveMacDevice(text,apps,verifiedClient)
 const grok=/\bgrok\s?bot\b/.test(raw)&&/\b(check|status|working|doing|finished|done|progress|active|waiting|running)\b/.test(raw)
 if(grok){
  if(destination.device==='openclaw'&&!/\b(?:open\s?claw)\b/.test(raw))destination.device='laptop'
  return {kind:'status',...destination,apps:[]}
 }

 const host=/\b(?:on |using |via |from )?(?:my |the )?(?:open\s?claw (?:mac(?:book)?|laptop|hub)|laptop|personal (?:mac(?:book)?|laptop|computer))\b/g
 const namedHost=host.test(raw)
 const request=raw.replace(host,' ').replace(/\s+/g,' ').trim()
   .replace(/^[,:-]?\s*(?:please[, ]+)?(?:(?:can|could|would|will) you )?(?:please[, ]+)?/,'')
   .replace(/^(?:(?:tell|show) me|see) (?=what|which|when)/,'')
 const command=/^(?:open|launch|start|use|go to|switch to|pull up|look (?:at|in)|show|inspect|check|read|find|search|list|summari[sz]e|play|pause|resume|skip|type|paste|add|create|screenshot|take a screenshot)\b/.test(request)
 const current=/^(?:what(?:'s| is| are| do i have| song| track| number| value| time| does)|which (?:song|track|window)|when(?:'s| is) my next)\b/.test(request)
   && (/\b(?:playing|show(?:ing|s)?|open|display(?:ed)?|selected|visible|next|today|tomorrow)\b/.test(request)
       || /^what(?:'s| is| are| do i have) (?:in|on|inside) (?!a |an )/.test(request)
       || namedHost&&/^what(?:'s| is) on /.test(raw))
 if(!command&&!current)return null

 if(destination.state!=='resolved')return {...destination,apps:[]}

 const supported=new Map(apps.map(name=>[name.toLowerCase(),name]))
 const aliases={ical:'calendar',itunes:'music',ibooks:'books','text edit':'textedit',calc:'calculator'}
 const chosen=new Set()
 for(const m of request.matchAll(/\b(apple )?(text edit|[a-z]+)(?:\.app| app\b)?\b/g)){
  const name=aliases[m[2]]||m[2]
  if(!supported.has(name))continue
  const before=request.slice(0,m.index)
  if(/\b(?:google|youtube|amazon|microsoft|windows) $/.test(before))continue
  // Common nouns need an app cue. “Play music on Spotify” selects Spotify alone.
  if(/^(?:music|notes|books|numbers|pages|preview|maps|weather|dictionary|clock|podcasts)$/.test(name)
     && m[0]===name && !/\b(?:open|launch|start|use|switch to|in|inside|from|via|into|on) (?:the |my )?$/.test(before)
     && !(chosen.size&&/(?:,|\band|\bthen) $/.test(before)))continue
  chosen.add(supported.get(name))
 }
 if(chosen.size||namedHost){
  if(destination.device!=='openclaw')return {...destination,state:'unsupported',apps:[...chosen],detail:'App control on Laptop is not connected. No task will run on the OpenClaw hub.'}
  return {apps:[...chosen]}
 }
 return null
}
