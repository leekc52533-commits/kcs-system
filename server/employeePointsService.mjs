import {createHash} from 'node:crypto'
import {pointsRules,pointsRule,pointsDate,pointsMonthBounds,POINTS_VERSION,POINTS_START,appealWindow,appealOpen} from '../shared/employeePoints.js'
import {kuchingDate,addCalendarDays} from '../shared/kuchingTime.js'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {noticePhotos} from './noticePhotos.mjs'
const fail=(code,statusCode=400)=>{throw Object.assign(Error(code),{code,statusCode})}
const json=JSON.stringify
const hash=v=>createHash('sha256').update(json(v)).digest('hex')
const text=(v,max=2000)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail('POINTS_FIELDS');return v.trim()}
const key=v=>{if(typeof v!=='string'||(!/^[-a-zA-Z0-9:_.]{8,160}$/.test(v)||v.startsWith('task:')))fail('POINTS_FIELDS');return v}
const source=v=>{const s=text(v,160);if(s.startsWith('task:'))fail('POINTS_FIELDS');return s}
const photos=v=>{try{return noticePhotos(v||[])}catch{fail('POINTS_PROOF')}}
const time=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(v)||!pointsDate(v.slice(0,10))||Number(v.slice(11,13))>23||Number(v.slice(14,16))>59||!Number.isFinite(Date.parse(v)))fail('POINTS_DATE');return new Date(v).toISOString()}
function actor(db,ctx){const e=db.prepare("SELECT id FROM employees WHERE id=? AND is_active=1 AND employment_status IN ('active','on_leave')").get(Number(ctx?.employeeId));if(!e||!ctx?.role)fail('POINTS_ACCESS',403);return e.id}
export function pointsManager(db,ctx,write=false){actor(db,ctx);if(!(write?['owner_admin','operations_admin','supervisor']:['owner_admin','operations_admin','supervisor','office']).includes(ctx.role))fail('POINTS_ACCESS',403)}
function unlocked(db){if(db.prepare('SELECT 1 FROM employee_points_awards WHERE year=2027').get())fail('POINTS_LOCKED',409)}
const date=(s,now)=>{if(!pointsDate(s)||s<POINTS_START||s>'2027-12-31'||s>kuchingDate(now))fail('POINTS_DATE');return s}
function staff(db,id,at){const e=db.prepare('SELECT id,name,employee_code,employment_start_date,employment_end_date,is_active,employment_status FROM employees WHERE id=?').get(Number(id));if(!e||!e.employment_start_date||e.employment_start_date>at||(e.employment_end_date&&e.employment_end_date<at))fail('POINTS_EMPLOYEE');return e}
function evidence(p){return{note:text(p.evidenceNote),photos:photos(p.photos),groupPhotoConfirmed:p.groupPhotoConfirmed===true}}
function insertEvent(db,{sourceKey,eventDate,reason,evidence:proof,employeeIds,ruleCodes,requestKey,actorId,taskId=null,requestJson},now){
 const created=now.toISOString(),id=Number(db.prepare('INSERT INTO employee_points_events(source_key,event_date,reason,evidence_json,request_json,request_key,actor_id,created_at,policy_version,task_id) VALUES(?,?,?,?,?,?,?,?,?,?)').run(sourceKey,eventDate,reason,json(proof),requestJson,requestKey,actorId,created,POINTS_VERSION,taskId).lastInsertRowid)
 const insert=db.prepare('INSERT INTO employee_points_entries(event_id,employee_id,rule_code,points,notified_at) VALUES(?,?,?,?,?)')
 for(const employeeId of employeeIds)for(const code of ruleCodes)insert.run(id,employeeId,code,code==='OVERDUE_DAY'?-3:pointsRule(code).points,created)
 return{id}
}
function monthlyDuplicate(db,employeeId,code,eventDate){return db.prepare(`SELECT 1 FROM employee_points_entries e JOIN employee_points_events v ON v.id=e.event_id WHERE e.employee_id=? AND e.rule_code=? AND substr(v.event_date,1,7)=? AND NOT EXISTS(SELECT 1 FROM employee_points_voids x WHERE x.entry_id=e.id)`).get(employeeId,code,eventDate.slice(0,7))}
export function createPointsEvent(db,ctx,p,now=new Date()){
 pointsManager(db,ctx,true)
 const eventDate=date(p.eventDate,now),requestKey=key(p.requestKey),sourceKey=source(p.sourceKey),reason=text(p.reason),proof=evidence(p)
 const employeeIds=Array.isArray(p.employeeIds)?[...new Set(p.employeeIds.map(Number))].sort((a,b)=>a-b):[],ruleCodes=Array.isArray(p.ruleCodes)?[...new Set(p.ruleCodes)].sort():[]
 if(!employeeIds.length||employeeIds.length>100||employeeIds.some(id=>!Number.isSafeInteger(id)||id<=0)||!ruleCodes.length||ruleCodes.some(c=>!pointsRule(c))||p.confirmed!==true)fail('POINTS_FIELDS')
 if(employeeIds.includes(Number(ctx.employeeId)))fail('POINTS_SELF',403)
 if(ruleCodes.includes('M01')&&ruleCodes.includes('M02'))fail('POINTS_FIELDS')
 if(ruleCodes.includes('M02')&&(!proof.photos.length||!proof.groupPhotoConfirmed))fail('POINTS_PROOF')
 const facts=p.facts||{}
 if(ruleCodes.includes('A02')){
  const requested=time(facts.requestedAt),starts=time(facts.leaveStartsAt)
  if(Date.parse(requested)>+now||Date.parse(starts)-Date.parse(requested)>=72*3600000||facts.ownEmergencyWithProof===true||facts.reasonConfirmed!==true)fail('POINTS_CONDITION')
 }
 if(ruleCodes.includes('F01')&&(!facts.arrivedAt||Date.parse(time(facts.checkedAt))>+now||Date.parse(time(facts.checkedAt))-Date.parse(time(facts.arrivedAt))<=86400000||facts.exceptionApplies===true))fail('POINTS_CONDITION')
 const requestJson=json({eventDate,sourceKey,reason,proof,employeeIds,ruleCodes,facts})
 return withImmediateTransaction(db,()=>{
  const prior=db.prepare('SELECT id,actor_id,request_json FROM employee_points_events WHERE request_key=?').get(requestKey)
  if(prior){if(prior.actor_id!==ctx.employeeId||prior.request_json!==requestJson)fail('POINTS_STALE',409);return{id:prior.id,idempotent:true}}
  unlocked(db)
  if(db.prepare('SELECT 1 FROM employee_points_events WHERE source_key=?').get(sourceKey)||db.prepare('SELECT 1 FROM employee_points_tasks WHERE source_key=?').get(sourceKey))fail('POINTS_DUPLICATE',409)
  for(const id of employeeIds){staff(db,id,eventDate);for(const code of ruleCodes)if(pointsRule(code).unit==='month'){
   if(pointsMonthBounds(eventDate.slice(0,7)).end>=kuchingDate(now))fail('POINTS_MONTH_OPEN')
   if(monthlyDuplicate(db,id,code,eventDate))fail('POINTS_DUPLICATE',409)
  }}
  return insertEvent(db,{sourceKey,eventDate,reason,evidence:proof,employeeIds,ruleCodes,requestKey,actorId:ctx.employeeId,requestJson},now)
 })
}
function entries(db,employeeId){return db.prepare(`SELECT e.*,v.source_key,v.event_date,v.reason,v.evidence_json,v.created_at,v.actor_id,v.policy_version,v.task_id,s.name,COALESCE(s.employee_code,'') employee_code,x.reason void_reason,x.created_at voided_at,a.id appeal_id,a.reason appeal_reason,a.photos_json appeal_photos,a.created_at appeal_at,r.decision,r.reason review_reason,r.actor_id reviewer_id,r.created_at reviewed_at,rd.created_at read_at
 FROM employee_points_entries e JOIN employee_points_events v ON v.id=e.event_id JOIN employees s ON s.id=e.employee_id
 LEFT JOIN employee_points_reads rd ON rd.entry_id=e.id LEFT JOIN employee_points_voids x ON x.entry_id=e.id LEFT JOIN employee_points_appeals a ON a.entry_id=e.id LEFT JOIN employee_points_appeal_reviews r ON r.appeal_id=a.id
 WHERE (? IS NULL OR e.employee_id=?) ORDER BY v.event_date DESC,e.id DESC`).all(employeeId,employeeId)}
function visibleEntry(row,now){const {evidence_json,appeal_photos,...r}=row,proof=JSON.parse(evidence_json);return{...r,evidenceNote:proof.note,groupPhotoConfirmed:proof.groupPhotoConfirmed,photos:proof.photos.map((p,i)=>({name:p.name,url:`/api/mobile/points/entries/${r.id}/photos/${i}`})),appealPhotos:JSON.parse(appeal_photos||'[]').map((p,i)=>({name:p.name,url:`/api/mobile/points/entries/${r.id}/appeal-photos/${i}`})),...appealWindow(r.notified_at),canAppeal:!r.appeal_id&&!r.voided_at&&appealOpen(r.notified_at,now)}}
export function pointsData(db,ctx,{personal=false}={},now=new Date()){
 actor(db,ctx);if(!personal)pointsManager(db,ctx)
 const employeeId=personal?Number(ctx.employeeId):null
 return{version:POINTS_VERSION,startsOn:POINTS_START,formal:true,now:now.toISOString(),rules:pointsRules,entries:entries(db,employeeId).map(r=>visibleEntry(r,now)),tasks:tasks(db,employeeId),employees:personal?[]:db.prepare('SELECT id,name,employee_code,employment_start_date,employment_end_date,is_active,employment_status FROM employees ORDER BY name,id').all(),canManage:!personal&&['owner_admin','operations_admin','supervisor'].includes(ctx.role),locked:Boolean(db.prepare('SELECT 1 FROM employee_points_awards WHERE year=2027').get())}
}
function ownEntry(db,ctx,id){actor(db,ctx);const r=entries(db,null).find(r=>r.id===Number(id));if(!r)fail('POINTS_NOT_FOUND',404);if(r.employee_id!==Number(ctx.employeeId))pointsManager(db,ctx);return r}
export function pointsPhoto(db,ctx,id,index,type='photos'){
 const r=ownEntry(db,ctx,id),all=type==='appeal-photos'?JSON.parse(r.appeal_photos||'[]'):JSON.parse(r.evidence_json).photos,p=all[Number(index)];if(!p)fail('POINTS_NOT_FOUND',404);return Buffer.from(p.dataUrl.split(',')[1],'base64')
}
export function appealPoints(db,ctx,id,p,now=new Date()){
 actor(db,ctx);const reason=text(p.reason),proof=photos(p.photos),requestKey=key(p.requestKey)
 return withImmediateTransaction(db,()=>{
  const r=ownEntry(db,ctx,id);if(r.employee_id!==Number(ctx.employeeId))fail('POINTS_ACCESS',403)
  const old=db.prepare('SELECT * FROM employee_points_appeals WHERE entry_id=?').get(r.id)
  if(old){if(old.request_key===requestKey&&old.reason===reason&&old.photos_json===json(proof))return{ok:true};fail('POINTS_DUPLICATE',409)}
  unlocked(db);if(r.voided_at||!appealOpen(r.notified_at,now))fail('POINTS_WINDOW',409)
  db.prepare('INSERT INTO employee_points_appeals(entry_id,employee_id,reason,photos_json,request_key,created_at) VALUES(?,?,?,?,?,?)').run(r.id,ctx.employeeId,reason,json(proof),requestKey,now.toISOString())
  return{ok:true}
 })
}
export function voidPointsEntry(db,ctx,id,p,now=new Date()){
 pointsManager(db,ctx,true);const reason=text(p.reason)
 return withImmediateTransaction(db,()=>{unlocked(db);const r=ownEntry(db,ctx,id);if(r.employee_id===ctx.employeeId)fail('POINTS_SELF',403)
  if(r.voided_at)fail('POINTS_STALE',409)
  if(p.confirmed!==true)fail('POINTS_FIELDS')
  db.prepare('INSERT INTO employee_points_voids(entry_id,reason,actor_id,created_at) VALUES(?,?,?,?)').run(r.id,reason,ctx.employeeId,now.toISOString());return{ok:true}
 })
}
export function reviewPointsAppeal(db,ctx,id,p,now=new Date()){
 pointsManager(db,ctx,true);const reason=text(p.reason)
 if(!['upheld','overturned'].includes(p.decision)||p.confirmed!==true)fail('POINTS_FIELDS')
 return withImmediateTransaction(db,()=>{unlocked(db);const r=db.prepare('SELECT a.*,e.employee_id FROM employee_points_appeals a JOIN employee_points_entries e ON e.id=a.entry_id WHERE a.id=?').get(Number(id));if(!r)fail('POINTS_NOT_FOUND',404)
  if(r.employee_id===ctx.employeeId)fail('POINTS_SELF',403)
  const prior=db.prepare('SELECT * FROM employee_points_appeal_reviews WHERE appeal_id=?').get(r.id)
  if(prior){if(prior.decision===p.decision&&prior.reason===reason&&prior.actor_id===ctx.employeeId)return{ok:true};fail('POINTS_STALE',409)}
  db.prepare('INSERT INTO employee_points_appeal_reviews(appeal_id,decision,reason,actor_id,created_at) VALUES(?,?,?,?,?)').run(r.id,p.decision,reason,ctx.employeeId,now.toISOString())
  if(p.decision==='overturned')db.prepare('INSERT OR IGNORE INTO employee_points_voids(entry_id,reason,actor_id,created_at) VALUES(?,?,?,?)').run(r.entry_id,reason,ctx.employeeId,now.toISOString())
  return{ok:true}
 })
}
function tasks(db,employeeId){return db.prepare(`SELECT t.*,s.name,s.employee_code,u.created_at submitted_at,u.note submission_note,u.photos_json submission_photos,c.created_at cancelled_at,c.reason cancellation_reason FROM employee_points_tasks t JOIN employees s ON s.id=t.employee_id LEFT JOIN employee_points_submissions u ON u.task_id=t.id LEFT JOIN employee_points_task_cancellations c ON c.task_id=t.id WHERE (? IS NULL OR t.employee_id=?) ORDER BY t.due_at,t.id`).all(employeeId,employeeId).map(({request_json:_request,evidence_json,submission_photos,...t})=>({...t,evidenceNote:JSON.parse(evidence_json).note,photos:JSON.parse(evidence_json).photos.map((p,i)=>({name:p.name,url:`/api/mobile/points/tasks/${t.id}/photos/${i}`})),submissionPhotos:JSON.parse(submission_photos||'[]').map((p,i)=>({name:p.name,url:`/api/mobile/points/tasks/${t.id}/submission-photos/${i}`})),changes:db.prepare('SELECT before_due,after_due,reason,actor_id,created_at FROM employee_points_task_changes WHERE task_id=? ORDER BY id').all(t.id)}))}
export function createPointsTask(db,ctx,p,now=new Date()){
 pointsManager(db,ctx,true);const employeeId=Number(p.employeeId),requestKey=key(p.requestKey),sourceKey=source(p.sourceKey),description=text(p.description),proof=evidence(p),kind=p.kind,ruleCode=p.ruleCode
 if(employeeId===ctx.employeeId)fail('POINTS_SELF',403)
 if(!['bill','cleaning','message'].includes(kind)||p.confirmed!==true)fail('POINTS_FIELDS')
 let receivedAt=null,dueAt
 if(kind==='bill'){
  if(!['D01','D02','D03','D04','D05','D06'].includes(ruleCode))fail('POINTS_FIELDS')
  receivedAt=time(p.receivedAt);if(Date.parse(receivedAt)>+now)fail('POINTS_DATE')
  dueAt=ruleCode==='D05'?appealWindow(receivedAt).endsAt:ruleCode==='D06'?time(p.deadlineAt):new Date(Date.parse(receivedAt)+3600000).toISOString()
  if(Date.parse(dueAt)<Date.parse(receivedAt))fail('POINTS_DATE')
 }else if(kind==='message'){
  if(ruleCode!=='C01')fail('POINTS_FIELDS');receivedAt=time(p.receivedAt);if(Date.parse(receivedAt)>+now)fail('POINTS_DATE');dueAt=new Date(addCalendarDays(kuchingDate(receivedAt),1)+'T00:00:00+08:00').toISOString()
 }else{
  if(ruleCode!=='H01'||!pointsDate(p.cleaningDate)||p.cleaningDate<POINTS_START||p.cleaningDate>'2027-12-31')fail('POINTS_DATE')
  dueAt=new Date(addCalendarDays(p.cleaningDate,1)+'T00:00:00+08:00').toISOString()
 }
 const businessDate=kind==='cleaning'?p.cleaningDate:kuchingDate(receivedAt)
 if(businessDate<POINTS_START||businessDate>'2027-12-31')fail('POINTS_DATE')
 const assigned=staff(db,employeeId,businessDate);if(!assigned.is_active||!['active','on_leave'].includes(assigned.employment_status))fail('POINTS_EMPLOYEE')
 const requestJson=json({sourceKey,employeeId,kind,ruleCode,description,receivedAt,dueAt,proof})
 return withImmediateTransaction(db,()=>{
  const old=db.prepare('SELECT id,created_by,request_json FROM employee_points_tasks WHERE request_key=?').get(requestKey)
  if(old){if(old.created_by!==ctx.employeeId||old.request_json!==requestJson)fail('POINTS_STALE',409);return{id:old.id}}
  unlocked(db)
  if(db.prepare('SELECT 1 FROM employee_points_tasks WHERE source_key=?').get(sourceKey)||db.prepare('SELECT 1 FROM employee_points_events WHERE source_key=?').get(sourceKey))fail('POINTS_DUPLICATE',409)
  const id=Number(db.prepare('INSERT INTO employee_points_tasks(source_key,employee_id,kind,rule_code,description,received_at,due_at,evidence_json,created_by,created_at,request_key,request_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(sourceKey,employeeId,kind,ruleCode,description,receivedAt,dueAt,json(proof),ctx.employeeId,now.toISOString(),requestKey,requestJson).lastInsertRowid)
  processTasks(db,now);return{id}
 })
}
function taskAccess(db,ctx,id){actor(db,ctx);const task=db.prepare('SELECT * FROM employee_points_tasks WHERE id=?').get(Number(id));if(!task)fail('POINTS_NOT_FOUND',404);if(task.employee_id!==ctx.employeeId)pointsManager(db,ctx);return task}
export function taskPhoto(db,ctx,id,index,type){const task=taskAccess(db,ctx,id),all=type==='submission-photos'?JSON.parse(db.prepare('SELECT photos_json FROM employee_points_submissions WHERE task_id=?').get(task.id)?.photos_json||'[]'):JSON.parse(task.evidence_json).photos,p=all[Number(index)];if(!p)fail('POINTS_NOT_FOUND',404);return Buffer.from(p.dataUrl.split(',')[1],'base64')}
export function submitPointsTask(db,ctx,id,p,now=new Date()){
 const note=text(p.note),proof=photos(p.photos),requestKey=key(p.requestKey)
 return withImmediateTransaction(db,()=>{
  const task=taskAccess(db,ctx,id);if(task.employee_id!==ctx.employeeId)pointsManager(db,ctx,true)
  const old=db.prepare('SELECT * FROM employee_points_submissions WHERE task_id=?').get(task.id)
  if(old){if(old.request_key===requestKey&&old.note===note&&old.photos_json===json(proof))return{ok:true};fail('POINTS_STALE',409)}
  unlocked(db);if(db.prepare('SELECT 1 FROM employee_points_task_cancellations WHERE task_id=?').get(task.id))fail('POINTS_STALE',409);if(task.kind!=='message'&&!proof.length)fail('POINTS_PROOF')
  // Actual server receipt stops future daily deductions; never backdate a submission.
  if(Date.parse(task.created_at)>+now)fail('POINTS_DATE')
  db.prepare('INSERT INTO employee_points_submissions(task_id,employee_id,note,photos_json,created_at,request_key) VALUES(?,?,?,?,?,?)').run(task.id,ctx.employeeId,note,json(proof),now.toISOString(),requestKey)
  processTasks(db,now);return{ok:true}
 })
}
export function rescheduleCleaning(db,ctx,id,p,now=new Date()){
 pointsManager(db,ctx,true);const reason=text(p.reason)
 if(!pointsDate(p.cleaningDate)||p.cleaningDate<kuchingDate(now)||p.cleaningDate<POINTS_START||p.cleaningDate>'2027-12-31'||p.confirmed!==true)fail('POINTS_DATE')
 return withImmediateTransaction(db,()=>{
  unlocked(db);const task=taskAccess(db,ctx,id)
  if(task.employee_id===ctx.employeeId)fail('POINTS_SELF',403)
  if(db.prepare('SELECT 1 FROM employee_points_task_cancellations WHERE task_id=?').get(task.id))fail('POINTS_STALE',409)
  if(task.kind!=='cleaning'||Number(p.revision)!==task.revision||db.prepare('SELECT 1 FROM employee_points_submissions WHERE task_id=?').get(task.id))fail('POINTS_STALE',409)
  // Preserve any already-earned penalty; a reschedule is not a hidden reversal.
  processTasks(db,now)
  const due=new Date(addCalendarDays(p.cleaningDate,1)+'T00:00:00+08:00').toISOString()
  db.prepare('INSERT INTO employee_points_task_changes(task_id,before_due,after_due,reason,actor_id,created_at) VALUES(?,?,?,?,?,?)').run(task.id,task.due_at,due,reason,ctx.employeeId,now.toISOString())
  db.prepare('UPDATE employee_points_tasks SET due_at=?,revision=revision+1 WHERE id=?').run(due,task.id);return{ok:true}
 })
}
function processTasks(db,now){
 if(kuchingDate(now)<POINTS_START||db.prepare('SELECT 1 FROM employee_points_awards WHERE year=2027').get())return{created:0}
 const rows=db.prepare('SELECT t.*,s.created_at submitted_at FROM employee_points_tasks t LEFT JOIN employee_points_submissions s ON s.task_id=t.id WHERE t.due_at<=? AND NOT EXISTS(SELECT 1 FROM employee_points_task_cancellations c WHERE c.task_id=t.id)').all(now.toISOString());let created=0
 for(const task of rows){
  const limit=task.submitted_at&&Date.parse(task.submitted_at)<=+now?task.submitted_at:now.toISOString()
  if(task.kind==='bill'&&task.rule_code!=='D05'?Date.parse(limit)<=Date.parse(task.due_at):Date.parse(limit)<Date.parse(task.due_at))continue
  // Day-boundary obligations belong to the scheduled day; bills belong to the hour deadline day.
  const firstDay=task.kind==='bill'?kuchingDate(task.due_at):kuchingDate(new Date(Date.parse(task.due_at)-1))
  const lastDay=kuchingDate(limit)>'2027-12-31'?'2027-12-31':kuchingDate(limit)
  const days=[firstDay]
  if(task.kind==='bill')for(let d=addCalendarDays(firstDay,1);d<=lastDay;d=addCalendarDays(d,1))days.push(d)
  const existing=new Set(db.prepare('SELECT source_key FROM employee_points_events WHERE task_id=?').all(task.id).map(r=>r.source_key))
  for(const [i,d] of days.entries()){
   if(d<POINTS_START||d>'2027-12-31')continue
   const sourceKey=`task:${task.id}:${i===0?'initial':d}`
   if(existing.has(sourceKey))continue
   const code=i===0?task.rule_code:'OVERDUE_DAY'
   insertEvent(db,{sourceKey,eventDate:d,reason:task.description,evidence:{...JSON.parse(task.evidence_json),photos:[]},employeeIds:[task.employee_id],ruleCodes:[code],requestKey:sourceKey,actorId:null,taskId:task.id,requestJson:json({taskId:task.id,day:d,code})},now);created++
  }
 }
 return{created}
}
export function accruePointsTasks(db,now=new Date()){return withImmediateTransaction(db,()=>processTasks(db,now))}
export function startPointsScheduler(db){const run=()=>{try{accruePointsTasks(db)}catch(e){console.error('points_scheduler_failed',e.code||e.message)}};run();const timer=setInterval(run,30000);timer.unref();return()=>clearInterval(timer)}
function monthData(db,employeeId,month,now){
 const {start,end}=pointsMonthBounds(month)
 const rows=entries(db,employeeId).filter(r=>r.event_date>=start&&r.event_date<=end)
 const taskRows=db.prepare(`SELECT t.id,t.kind,t.rule_code,t.revision,t.received_at,t.due_at,s.created_at submitted_at FROM employee_points_tasks t LEFT JOIN employee_points_submissions s ON s.task_id=t.id WHERE t.employee_id=? AND NOT EXISTS(SELECT 1 FROM employee_points_task_cancellations c WHERE c.task_id=t.id) ORDER BY t.id`).all(employeeId).filter(t=>{
  const initialDay=t.kind==='bill'?kuchingDate(t.received_at):kuchingDate(new Date(Date.parse(t.due_at)-1))
  return initialDay<=end&&(initialDay>=start||(t.kind==='bill'&&(!t.submitted_at||kuchingDate(t.submitted_at)>=start)))
 })
 const revision=hash({rows:rows.map(r=>[r.id,r.points,r.voided_at,r.appeal_id,r.decision]),taskRows})
 const review=db.prepare('SELECT * FROM employee_points_month_reviews WHERE employee_id=? AND month=? ORDER BY id DESC LIMIT 1').get(employeeId,month)
 const pendingAppeals=rows.filter(r=>r.appeal_id&&!r.decision&&!r.voided_at).length
 const sum=rows.filter(r=>!r.voided_at).reduce((n,r)=>n+r.points,0),open=end>=kuchingDate(now)
 const unresolvedTasks=taskRows.filter(t=>!t.submitted_at).length
 return{month,base:100,adjustment:sum,total:100+sum,revision,open,pendingAppeals,unresolvedTasks,complete:!open&&!pendingAppeals&&!unresolvedTasks&&review?.complete===1&&review.revision===revision,review:review?{complete:Boolean(review.complete),reason:review.reason,actorId:review.actor_id,createdAt:review.created_at,stale:review.revision!==revision}:null}
}
export function pointsMonthly(db,ctx,month,{personal=false}={},now=new Date()){
 actor(db,ctx);if(!personal)pointsManager(db,ctx);pointsMonthBounds(month)
 const employees=db.prepare('SELECT id,name,employee_code FROM employees WHERE (? IS NULL OR id=?) ORDER BY name,id').all(personal?ctx.employeeId:null,personal?ctx.employeeId:null)
 return{month,items:employees.map(e=>({...e,...monthData(db,e.id,month,now)}))}
}
export function certifyPointsMonth(db,ctx,p,now=new Date()){
 pointsManager(db,ctx,true);const reason=text(p.reason),id=Number(p.employeeId)
 if(id===ctx.employeeId)fail('POINTS_SELF',403)
 if(typeof p.complete!=='boolean'||p.confirmed!==true)fail('POINTS_FIELDS')
 return withImmediateTransaction(db,()=>{unlocked(db);processTasks(db,now);const data=monthData(db,id,p.month,now)
  if(!db.prepare('SELECT 1 FROM employees WHERE id=?').get(id))fail('POINTS_EMPLOYEE')
  if(data.open||data.pendingAppeals||data.unresolvedTasks)fail('POINTS_MONTH_OPEN')
  if(data.revision!==p.revision)fail('POINTS_STALE',409)
  db.prepare('INSERT INTO employee_points_month_reviews(employee_id,month,complete,reason,revision,actor_id,created_at) VALUES(?,?,?,?,?,?,?)').run(id,p.month,p.complete?1:0,reason,data.revision,ctx.employeeId,now.toISOString());return{ok:true}
 })
}
function annual(db,now){
 const employees=db.prepare('SELECT id,name,employee_code,employment_start_date,employment_end_date,employment_status,is_active FROM employees ORDER BY id').all()
 const hasHistory=Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name='employee_employment_history'").get())
 const yearEnded=kuchingDate(now)>'2027-12-31'
 const items=employees.map(e=>{
  const periods=hasHistory?db.prepare('SELECT start_date,end_date,last_working_day FROM employee_employment_history WHERE employee_id=? ORDER BY id').all(e.id):[]
  // Current official start is authoritative; rehire periods must never be combined across a gap.
  const period=periods.filter(p=>p.start_date&&p.start_date<='2027-12-31'&&(!p.end_date||p.end_date>='2027-12-31')).at(-1)
  const start=period?.start_date||e.employment_start_date
  const departed=!e.is_active||!['active','on_leave'].includes(e.employment_status)||Boolean(e.employment_end_date&&e.employment_end_date<='2027-12-31')||Boolean(period?.last_working_day&&period.last_working_day<'2027-12-31')
  const fullYear=Boolean(start&&pointsDate(start)&&start<=POINTS_START)
  const months=Array.from({length:12},(_,i)=>monthData(db,e.id,`2027-${String(i+1).padStart(2,'0')}`,now))
  const total=months.reduce((sum,m)=>sum+m.total,0),missing=months.filter(m=>!m.complete).map(m=>m.month)
  const reasons=[...(!yearEnded?['year_open']:[]),...(departed?['departed']:[]),...(!fullYear?['tenure']:[]),...(missing.length?['missing']:[]),...(total<600?['below_600']:[])]
  return{...e,tenureStart:start,months,total,missing,reasons,eligible:reasons.length===0}
 })
 const eligible=items.filter(e=>e.eligible),highest=eligible.length?Math.max(...eligible.map(e=>e.total)):null,winners=eligible.filter(e=>e.total===highest).map(e=>e.id)
 return{year:2027,yearEnded,poolCents:1000000,highest,winners,share:winners.length?{numeratorCents:1000000,denominator:winners.length}:null,items,revision:hash(items.map(e=>({id:e.id,total:e.total,reasons:e.reasons,start:e.tenureStart,end:e.employment_end_date,months:e.months.map(m=>[m.month,m.revision,m.complete])}))) }
}
export function pointsAnnual(db,ctx,now=new Date()){
 pointsManager(db,ctx);const saved=db.prepare('SELECT snapshot_json,created_at FROM employee_points_awards WHERE year=2027').get();return saved?{...JSON.parse(saved.snapshot_json),finalizedAt:saved.created_at,locked:true}:{...annual(db,now),locked:false}
}
export function finalizePointsAwards(db,ctx,p,now=new Date()){
 pointsManager(db,ctx,true);if(ctx.role!=='owner_admin')fail('POINTS_ACCESS',403)
 const requestKey=key(p.requestKey)
 return withImmediateTransaction(db,()=>{
  const old=db.prepare('SELECT * FROM employee_points_awards WHERE year=2027').get();if(old){if(old.request_key===requestKey)return{ok:true};fail('POINTS_LOCKED',409)}
  processTasks(db,now);const report=annual(db,now)
  if(!report.yearEnded||report.items.some(e=>e.months.some(m=>m.pendingAppeals)))fail('POINTS_MONTH_OPEN')
  // Reject finalization while any notice still permits an appeal, even if no appeal is filed yet.
  if(entries(db,null).some(e=>!e.voided_at&&Date.parse(appealWindow(e.notified_at).endsAt)>+now))fail('POINTS_WINDOW',409)
  if(report.revision!==p.revision||p.confirmed!==true)fail('POINTS_STALE',409)
  db.prepare('INSERT INTO employee_points_awards(year,snapshot_json,actor_id,created_at,request_key) VALUES(2027,?,?,?,?)').run(json(report),ctx.employeeId,now.toISOString(),requestKey)
  return{ok:true}
 })
}

export function cancelPointsTask(db,ctx,id,p,now=new Date()){
 pointsManager(db,ctx,true);const reason=text(p.reason);if(p.confirmed!==true)fail('POINTS_FIELDS')
 return withImmediateTransaction(db,()=>{unlocked(db);const t=taskAccess(db,ctx,id);if(t.employee_id===ctx.employeeId)fail('POINTS_SELF',403)
  if(db.prepare('SELECT 1 FROM employee_points_task_cancellations WHERE task_id=?').get(t.id))fail('POINTS_STALE',409)
  db.prepare('INSERT INTO employee_points_task_cancellations(task_id,reason,actor_id,created_at) VALUES(?,?,?,?)').run(t.id,reason,ctx.employeeId,now.toISOString())
  for(const e of db.prepare('SELECT e.id FROM employee_points_entries e JOIN employee_points_events v ON v.id=e.event_id WHERE v.task_id=?').all(t.id))db.prepare('INSERT OR IGNORE INTO employee_points_voids(entry_id,reason,actor_id,created_at) VALUES(?,?,?,?)').run(e.id,reason,ctx.employeeId,now.toISOString())
  return{ok:true}
 })
}

export function pointsNotifications(db,ctx){actor(db,ctx);return{unread:db.prepare('SELECT COUNT(*) n FROM employee_points_entries e WHERE e.employee_id=? AND NOT EXISTS(SELECT 1 FROM employee_points_reads r WHERE r.entry_id=e.id)').get(ctx.employeeId).n}}
export function readPointsNotice(db,ctx,id,now=new Date()){const row=ownEntry(db,ctx,id);if(row.employee_id!==ctx.employeeId)fail('POINTS_ACCESS',403);db.prepare('INSERT OR IGNORE INTO employee_points_reads(entry_id,employee_id,created_at) VALUES(?,?,?)').run(row.id,ctx.employeeId,now.toISOString());return{ok:true}}
