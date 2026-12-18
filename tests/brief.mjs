import assert from 'node:assert/strict'
import {prepareBrief} from '../docs/brief.js'

// Use browser-local clock times on a day with a daylight-saving transition in
// some zones. A workspace with no calendar still owns its own civil task dates.
const day='2028-03-12'
const at=time=>Date.parse(day+'T'+time+':00')
const task=(id,details={})=>Object.freeze({id,title:'Proof '+id,status:'open',...details})
const event=(id,start,end,details={})=>Object.freeze({
  id,title:'Session '+id,start:new Date(at(start)).toISOString(),end:new Date(at(end)).toISOString(),...details
})
const plan=(tasks=[],events=[],time='08:00')=>prepareBrief({
  day,now:at(time),tasks:Object.freeze(tasks),events:Object.freeze(events)
})

assert.deepEqual(plan(),[])
assert.deepEqual(prepareBrief({tasks:[task('a')]}),[])
assert.deepEqual(plan([
  ...['suggested','done','waiting','cancelled'].map(status=>task(status,{status})),
  task('private',{private:true}),task('assigned',{agent_name:'Taylor'}),
  task('closed',{state:'closed',question_id:'q'}),task('empty',{title:'  '})
]),[])

const question=task('q',{question_id:'q',status:'proposed',title:'How many copies do we need?',detail:'PRIVATE'})
const review=task('r',{status:'review',group_id:'g',due:day,agent_report:'PRIVATE'})
const due=task('d',{due:'2028-03-11',next_action:'PRIVATE'})
const open=task('o')
const first=plan([open,review,due,question])
assert.deepEqual(first.map(card=>card.kind),['decision','review','deadline'])
assert.equal(first[0].task,question)
assert.equal(first[1].task,review)
assert.equal(first[2].task,due)
assert.match(first[1].why,/Due today/)
assert.match(first[2].why,/Overdue/)
for(const {title,why,draft} of first){
  assert.ok(title && why && draft)
  assert.doesNotMatch(title+why+draft,/PRIVATE/)
}
assert.deepEqual(plan([open,task('o'),task('child',{group_id:'g'}),review]).map(card=>card.task.id),['r','o'])
assert.deepEqual(plan([task('b'),task('a')]).map(card=>card.task.id),['b','a'])
for(const agent_request of ['approval','handoff']){
  const [approval]=plan([task('pending',{status:'waiting',agent_request,agent_report:'PRIVATE'})])
  assert.equal(approval.kind,'decision')
  assert.doesNotMatch(approval.draft,/PRIVATE/)
}

const early=event('early','09:00','09:30')
const later=event('later','09:30','10:15')
const overlap=event('other','10:00','11:00')
const slots=[later,early,{...early}]
assert.deepEqual(plan([question,open],slots).map(card=>card.kind),['decision','meeting','focus'])
assert.equal(plan([],slots)[0].event,early)
assert.equal(plan([],slots,'09:25')[0].event,later)
const [conflict]=plan([],[overlap,early,later])
assert.equal(conflict.kind,'conflict')
assert.equal(conflict.event,later)
assert.match(conflict.why,/10:00\sAM.*10:15\sAM/)
assert.equal(plan([],[later,overlap],'10:05')[0].kind,'conflict')
assert.deepEqual(plan([],[later,overlap],'10:15'),[])
assert.deepEqual(plan([question],[early,overlap],'23:55').map(card=>card.kind),['decision'])
assert.deepEqual(plan([],[
  {...early,private:true},{...later,all_day:true},{...overlap,busy:false},
  {...later,start:'invalid'},{...later,start:later.end},
  {...early,start:'2028-03-13T00:00:00',end:'2028-03-13T00:30:00'}
]),[])

assert.deepEqual(plan([task('url',{title:'See https://example.org/private'}),task('markup',{title:'<b>proof</b>'})]),[])
const [short]=plan([task('long',{title:'🌿'.repeat(100)+'PRIVATE'})])
assert.equal(Array.from(short.title).length,90)
assert.doesNotMatch(short.draft,/PRIVATE/)
console.log('Brief checks passed for source links, priority ties, grouping, privacy and calendar boundaries.')
