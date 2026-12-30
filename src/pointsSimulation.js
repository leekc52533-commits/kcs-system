import {pointsRules,appealWindow,POINTS_VERSION,pointsMonthBounds} from '../shared/employeePoints.js'
// Synthetic training state only. Never call network, storage or production services.
export function createPointsSimulation({queue,fail}){
 const stamp='2027-01-05T01:00:00.000Z',now='2027-01-06T02:00:00.000Z'
 const entries=[{id:1,event_id:1,employee_id:1,name:'TEST DRIVER',employee_code:'TEST-1',source_key:'TEST-POINTS-1',event_date:'2027-01-05',rule_code:'J04',points:-10,reason:'TEST seat belt example',evidenceNote:'TEST evidence only',photos:[],appealPhotos:[],notified_at:stamp,...appealWindow(stamp),canAppeal:true,policy_version:POINTS_VERSION}]
 const tasks=[{id:1,employee_id:1,name:'TEST DRIVER',source_key:'TEST-POINTS-TASK-1',kind:'bill',rule_code:'D02',description:'TEST upload receipt',due_at:'2027-01-06T03:00:00.000Z',received_at:now,photos:[],submissionPhotos:[],changes:[],revision:0}]
 const copies=()=>structuredClone({version:POINTS_VERSION,startsOn:'2027-01-01',formal:true,now,rules:pointsRules,entries,tasks,employees:[],canManage:false,locked:false})
 function request(url,{method,payload}){
  const [path,query]=url.split('?')
  if(!path.startsWith('/api/mobile/points'))return undefined
  if(method==='GET'&&path==='/api/mobile/points')return copies()
  if(method==='GET'&&path==='/api/mobile/points/notifications')return{unread:entries.filter(e=>!e.read_at).length}
  if(method==='POST'&&path==='/api/mobile/points/entries/1/read'){entries[0].read_at=now;return{ok:true}}
  if(method==='GET'&&path==='/api/mobile/points/monthly'){
   const month=new URLSearchParams(query).get('month');pointsMonthBounds(month)
   const adjustment=entries.filter(e=>!e.voided_at&&e.event_date.startsWith(month)).reduce((n,e)=>n+e.points,0)
   return {month,items:[{id:1,name:'TEST DRIVER',employee_code:'TEST-1',month,base:100,adjustment,total:100+adjustment,complete:false,open:true,pendingAppeals:entries.filter(e=>e.appeal_id&&!e.decision).length,unresolvedTasks:tasks.filter(t=>!t.submitted_at).length,revision:'TEST-POINTS',review:null}]}
  }
  const m=path.match(/^\/api\/mobile\/points\/(entries|tasks)\/(\d+)\/(appeal|submit)$/)
  if(method==='POST'&&m){
   if(!payload.requestKey)fail('blocked')
   if(m[1]==='entries'&&m[3]==='appeal'){
    const e=entries.find(r=>r.id===Number(m[2]));if(!e||!payload.reason?.trim())fail('blocked')
    if(e.appeal_id){if(e.requestKey===payload.requestKey&&e.appeal_reason===payload.reason)return{ok:true};fail('blocked')}
    const r=queue({kind:'points_appeal',entryId:e.id,branchName:e.source_key,reason:payload.reason})
    Object.assign(e,{appeal_id:r.id,appeal_reason:payload.reason,appeal_at:now,canAppeal:false,requestKey:payload.requestKey});return{ok:true}
   }
   if(m[1]==='tasks'&&m[3]==='submit'){
    const t=tasks.find(r=>r.id===Number(m[2]));if(!t||!payload.note?.trim()||!payload.photos?.length)fail('blocked')
    if(t.submitted_at){if(t.requestKey===payload.requestKey&&t.submission_note===payload.note)return{ok:true};fail('blocked')}
    Object.assign(t,{submitted_at:now,submission_note:payload.note,requestKey:payload.requestKey,submissionPhotos:payload.photos.map(p=>({name:p.name,url:p.dataUrl}))});return{ok:true}
   }
  }
  fail('blocked')
 }
 function review(r,decision){if(r.kind!=='points_appeal')return false;const e=entries.find(e=>e.id===r.entryId);if(!e)fail('blocked');Object.assign(e,{decision:decision==='approved'?'overturned':'upheld',review_reason:'TEST supervisor review',reviewed_at:now,voided_at:decision==='approved'?now:null});return true}
 return{request,review}
}
