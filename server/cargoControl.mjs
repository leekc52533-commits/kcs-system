import {ensureCrewTicketSchema,startTicketCrewRegistration,ticketCrewSource} from './crewTicketSchema.mjs'
import {createHash} from 'node:crypto'
import {kuchingDate} from '../shared/kuchingTime.js'
import {salesTicket} from './legacySalesEarnings.mjs'
import {cargoAttributionSql} from './cargoCorrections.mjs'

export const cargoControlSchema=`
CREATE TABLE IF NOT EXISTS cargo_cutover(id INTEGER PRIMARY KEY CHECK(id=1),cutoff_date TEXT NOT NULL,applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,actor TEXT NOT NULL,manifest_json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cargo_archives(batch_id INTEGER PRIMARY KEY REFERENCES cargo_batches(id),snapshot_json TEXT NOT NULL,reason TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS cargo_inventory_decisions(id INTEGER PRIMARY KEY AUTOINCREMENT,batch_id INTEGER NOT NULL REFERENCES cargo_batches(id),decision TEXT NOT NULL CHECK(decision IN ('empty','carry','unloaded')),reason TEXT NOT NULL,actor TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS cargo_ticket_metadata(record_id INTEGER PRIMARY KEY REFERENCES unloading_weight_records(id),factory_key TEXT NOT NULL,ticket_key TEXT NOT NULL,delivery_date TEXT NOT NULL,UNIQUE(ticket_key));
CREATE TABLE IF NOT EXISTS cargo_ticket_reviews(id INTEGER PRIMARY KEY AUTOINCREMENT,record_id INTEGER NOT NULL REFERENCES unloading_weight_records(id),employee_id INTEGER NOT NULL REFERENCES employees(id),payload_json TEXT NOT NULL,source_revision TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reason TEXT NOT NULL,review_reason TEXT,reviewed_by TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS cargo_ticket_pending ON cargo_ticket_reviews(record_id) WHERE status='pending';
CREATE TABLE IF NOT EXISTS cargo_day_reports(id INTEGER PRIMARY KEY AUTOINCREMENT,employee_id INTEGER NOT NULL REFERENCES employees(id),service_date TEXT NOT NULL,revision TEXT NOT NULL,items_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),reviewed_by TEXT,review_reason TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,reviewed_at TEXT);
CREATE TABLE IF NOT EXISTS cargo_control_audit(id INTEGER PRIMARY KEY AUTOINCREMENT,action TEXT NOT NULL,actor TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER IF NOT EXISTS cargo_archives_no_update BEFORE UPDATE ON cargo_archives BEGIN SELECT RAISE(ABORT,'Immutable cargo archive'); END;
CREATE TRIGGER IF NOT EXISTS cargo_archives_no_delete BEFORE DELETE ON cargo_archives BEGIN SELECT RAISE(ABORT,'Permanent cargo archive'); END;
CREATE TRIGGER IF NOT EXISTS cargo_control_no_update BEFORE UPDATE ON cargo_control_audit BEGIN SELECT RAISE(ABORT,'Immutable cargo audit'); END;
CREATE TRIGGER IF NOT EXISTS cargo_control_no_delete BEFORE DELETE ON cargo_control_audit BEGIN SELECT RAISE(ABORT,'Permanent cargo audit'); END;
`
export function ensureCargoControl(db){
 db.exec(cargoControlSchema)
 ensureCrewTicketSchema(db)
 if(!db.prepare('PRAGMA table_info(cargo_batches)').all().some(c=>c.name==='operational_archived'))db.exec('ALTER TABLE cargo_batches ADD COLUMN operational_archived INTEGER NOT NULL DEFAULT 0 CHECK(operational_archived IN (0,1))')
 const index=db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='cargo_current_vehicle'").get()
 if(!index?.sql.includes('operational_archived'))db.exec("DROP INDEX IF EXISTS cargo_current_vehicle; CREATE UNIQUE INDEX cargo_current_vehicle ON cargo_batches(vehicle_id) WHERE status IN ('prepared','active') AND operational_archived=0")
}
const fail=(code,statusCode=409)=>{throw Object.assign(Error(code),{code,statusCode})}
const day=ctx=>ctx.today||kuchingDate()
const actor=ctx=>String(ctx.employeeName||ctx.employeeId||ctx.actor||'')
const manager=ctx=>{if(!['supervisor','operations_admin','owner_admin'].includes(ctx.role))fail('CARGO_DENIED',403)}
const reason=p=>{const s=String(p.reason||'').trim();if(!s||s.length>500)fail('CARGO_CONTROL_REASON',400);return s}
export const cargoRevision=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const atomic=(db,fn)=>{if(db.isTransaction)return fn();db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}
const audit=(db,ctx,action,before,after)=>db.prepare('INSERT INTO cargo_control_audit(action,actor,before_json,after_json) VALUES(?,?,?,?)').run(action,actor(ctx),JSON.stringify(before),JSON.stringify(after))
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
export function cargoPolicy(db){return db.prepare("SELECT 1 FROM sqlite_master WHERE name='cargo_cutover'").get()?db.prepare('SELECT cutoff_date cutoffDate,applied_at appliedAt FROM cargo_cutover WHERE id=1').get()||null:null}
const stockDecision=(db,id)=>db.prepare('SELECT * FROM cargo_inventory_decisions WHERE batch_id=? ORDER BY id DESC LIMIT 1').get(id)
export function pendingCargoInventory(db,vehicleId=null){
 if(!cargoPolicy(db))return []
 return db.prepare("SELECT b.* FROM cargo_batches b JOIN cargo_archives a ON a.batch_id=b.id WHERE b.status='active'"+(vehicleId==null?'':' AND b.vehicle_id=?')).all(...(vehicleId==null?[]:[vehicleId])).filter(b=>!['empty','unloaded'].includes(stockDecision(db,b.id)?.decision))
}
function batchSnapshot(db,b){return{...b,members:db.prepare('SELECT * FROM cargo_batch_members WHERE batch_id=? ORDER BY employee_id').all(b.id),unloads:db.prepare('SELECT u.*,w.service_date,w.confirmed_weight_kg,w.photo_storage_key,w.status weight_status FROM cargo_batch_unloads u JOIN unloading_weight_records w ON w.id=u.record_id WHERE batch_id=? ORDER BY record_id').all(b.id)}}
export function previewCargoCutover(db,cutoffDate){
 if(!validDate(cutoffDate))fail('CARGO_CONTROL_DATE',400)
 const hasArchive=db.prepare('PRAGMA table_info(cargo_batches)').all().some(c=>c.name==='operational_archived')
 const batches=db.prepare("SELECT * FROM cargo_batches WHERE "+(hasArchive?'operational_archived=0 AND ':'')+"COALESCE(collection_date,date(created_at,'+8 hours'))<? ORDER BY id").all(cutoffDate).map(b=>batchSnapshot(db,{...b,operational_archived:b.operational_archived||0}))
 const affected=batches.flatMap(b=>b.unloads.filter(u=>u.service_date>=cutoffDate).map(u=>({batchId:b.id,recordId:u.record_id,deliveryDate:u.service_date,ticket:u.ticket_number})))
 const manifest={cutoffDate,batches,affected,payments:db.prepare('SELECT * FROM earnings_payments ORDER BY period_start,employee_id').all(),weights:db.prepare('SELECT * FROM unloading_weight_records ORDER BY id').all()}
 return{...manifest,revision:cargoRevision(manifest)}
}
function archiveBatch(db,b,ctx,why){
 if(b.operational_archived)return
 const snapshot=batchSnapshot(db,b)
 db.prepare('INSERT INTO cargo_archives(batch_id,snapshot_json,reason,actor) VALUES(?,?,?,?)').run(b.id,JSON.stringify(snapshot),why,actor(ctx))
 db.prepare('UPDATE cargo_batches SET operational_archived=1 WHERE id=?').run(b.id)
 audit(db,ctx,'cargo_archived',snapshot,{batchId:b.id,reason:why})
}
export function applyCargoCutover(db,{cutoffDate,revision},ctx){manager(ctx);return atomic(db,()=>{
 if(cargoPolicy(db))fail('CARGO_CONTROL_APPLIED')
 const plan=previewCargoCutover(db,cutoffDate);if(plan.revision!==revision)fail('CARGO_CONTROL_STALE')
 db.prepare('INSERT INTO cargo_cutover(id,cutoff_date,actor,manifest_json) VALUES(1,?,?,?)').run(cutoffDate,actor(ctx),JSON.stringify(plan))
 for(const b of plan.batches)archiveBatch(db,b,ctx,'Historical cutover; original unloading state retained')
 audit(db,ctx,'cargo_cutover',{}, {cutoffDate,revision,batchIds:plan.batches.map(b=>b.id),affected:plan.affected})
 return{archived:plan.batches.length,affected:plan.affected.length,inventoryPending:pendingCargoInventory(db).length}
})}
export function assertCargoStart(db,ctx,t,b){
 if(!cargoPolicy(db))return
 // Historical stock is kept in its old batch; it must not block a new load.
 // Ordinary current loads still require a daily carry-over declaration.
 if(b?.status==='active'&&(b.collection_date!==day(ctx)||b.driver_employee_id!==Number(ctx.employeeId)))fail('CARGO_REVIEW_REQUIRED')
}
const norm=s=>String(s||'').trim().toUpperCase().replace(/\s+/g,' ')
export function reserveCargoTicket(db,row,ticket,deliveryDate){
 const factory=norm(row.unloading_location_name_snapshot),key=salesTicket(ticket)
 if(!key||!validDate(deliveryDate))fail('CARGO_CONTROL_DATE',400)
 const duplicate=db.prepare('SELECT record_id,ticket_number FROM cargo_batch_unloads WHERE record_id<>?').all(row.id).some(u=>salesTicket(u.ticket_number)===key)
 if(duplicate||db.prepare('SELECT 1 FROM cargo_ticket_metadata WHERE ticket_key=? AND record_id<>?').get(key,row.id))fail('CARGO_DUPLICATE')
 db.prepare('INSERT INTO cargo_ticket_metadata(record_id,factory_key,ticket_key,delivery_date) VALUES(?,?,?,?) ON CONFLICT(record_id) DO UPDATE SET factory_key=excluded.factory_key,ticket_key=excluded.ticket_key,delivery_date=excluded.delivery_date').run(row.id,factory,key,deliveryDate)
}
export function assertCargoLink(db,ctx,row,b,p){
 if(!cargoPolicy(db))return
 if(b.operational_archived||b.status==='closed'||b.collection_date!==row.service_date||row.service_date!==day(ctx)||b.driver_employee_id!==row.driver_employee_id)fail('CARGO_REVIEW_REQUIRED')
 if(db.prepare("SELECT 1 FROM cargo_ticket_reviews WHERE record_id=? AND status='pending'").get(row.id))fail('CARGO_REVIEW_PENDING')
 // Crew register the saved factory ticket after unloading; no batch-code prerequisite.
 reserveCargoTicket(db,row,p.ticketNumber,row.service_date)
}
const recordSource=(db,id)=>({record:db.prepare('SELECT * FROM unloading_weight_records WHERE id=?').get(id),link:db.prepare('SELECT * FROM cargo_batch_unloads WHERE record_id=?').get(id)||null,corrections:db.prepare('SELECT * FROM cargo_unload_correction_revisions WHERE record_id=? ORDER BY id').all(id)})
function canReadRecord(db,ctx,r){return r&&(r.driver_employee_id===Number(ctx.employeeId)||['supervisor','operations_admin','owner_admin'].includes(ctx.role))}
export function requestCargoTicketReview(db,ctx,p){return atomic(db,()=>{
 if(!cargoPolicy(db))fail('CARGO_CONTROL_INACTIVE')
 const source=recordSource(db,Number(p.recordId)),r=source.record;if(!canReadRecord(db,ctx,r))fail('CARGO_DENIED',403)
 const why=reason(p),b=db.prepare('SELECT * FROM cargo_batches WHERE id=?').get(Number(p.batchId))
 if(!b||b.vehicle_id!==r.vehicle_id||b.status==='prepared')fail('CARGO_NOT_FOUND')
 if(!validDate(p.deliveryDate)||p.deliveryDate>day(ctx)||p.deliveryDate<b.collection_date)fail('CARGO_CONTROL_DATE',400)
 const weight=Number(p.weightKg);if(!Number.isFinite(weight)||weight<=0||weight>200000||Math.abs(weight*100-Math.round(weight*100))>1e-6||!String(p.ticketNumber||'').trim()||String(p.ticketNumber).length>100)fail('CARGO_TICKET',400)
 if(!['partial','full','supplement'].includes(p.unloadMode)||(b.status==='closed')!==(p.unloadMode==='supplement'))fail('CARGO_TICKET',400)
 const pending=db.prepare("SELECT * FROM cargo_ticket_reviews WHERE record_id=? AND status='pending'").get(r.id);if(pending)return{id:pending.id,status:pending.status}
 const payload={batchId:b.id,deliveryDate:p.deliveryDate,ticketNumber:String(p.ticketNumber).trim(),weightKg:weight,unloadMode:p.unloadMode,batchRevision:cargoRevision(batchSnapshot(db,b)),source}
 const id=Number(db.prepare('INSERT INTO cargo_ticket_reviews(record_id,employee_id,payload_json,source_revision,reason) VALUES(?,?,?,?,?)').run(r.id,ctx.employeeId,JSON.stringify(payload),cargoRevision(source),why).lastInsertRowid)
 audit(db,ctx,'cargo_ticket_review_requested',source,{id,payload,reason:why});return{id,status:'pending'}
})}
export function reviewCargoTicket(db,ctx,id,p){manager(ctx);return atomic(db,()=>{
 const q=db.prepare('SELECT * FROM cargo_ticket_reviews WHERE id=?').get(Number(id));if(!q)fail('CARGO_NOT_FOUND',404)
 if(q.status!=='pending')return{id:q.id,status:q.status,idempotent:true}
 if(!['approved','rejected'].includes(p.decision))fail('CARGO_STATE',400)
 const why=reason(p),v=JSON.parse(q.payload_json),source=recordSource(db,q.record_id),r=source.record,b=db.prepare('SELECT * FROM cargo_batches WHERE id=?').get(v.batchId)
 if(p.decision==='approved'){
  if(!b||cargoRevision(source)!==q.source_revision||cargoRevision(batchSnapshot(db,b))!==v.batchRevision)fail('CARGO_CONTROL_STALE')
  if(!source.link&&r.status!=='pending_confirmation')fail('CARGO_CONTROL_STALE')
  if(!db.prepare("SELECT 1 FROM cargo_batch_members WHERE batch_id=? AND role='driver' AND employee_id=?").get(b.id,b.driver_employee_id))fail('CARGO_CREW_REQUIRED')
  if(!p.confirmedParticipants)fail('CARGO_CONTROL_CONFIRM',400)
  // Never alter a source already included in an immutable payment snapshot.
  const paid=db.prepare('SELECT snapshot_json FROM earnings_payments').all().some(x=>JSON.parse(x.snapshot_json).details?.some(d=>Number(d.recordId)===r.id||salesTicket(d.ticket)===salesTicket(v.ticketNumber)))
  if(paid)fail('CARGO_PAYMENT_LOCKED')
  reserveCargoTicket(db,r,v.ticketNumber,v.deliveryDate)
  if(source.link){
   if(salesTicket(source.link.ticket_number)!==salesTicket(v.ticketNumber)||Number(r.confirmed_weight_kg)!==v.weightKg)fail('CARGO_CONTROL_STALE')
   const attr=cargoAttributionSql(db),old=db.prepare(`SELECT ${attr.batchId} id FROM cargo_batch_unloads u ${attr.join} WHERE u.record_id=?`).get(r.id)
   if(old.id!==b.id)db.prepare('INSERT INTO cargo_unload_correction_revisions(record_id,previous_batch_id,batch_id,reference,reason,approved_by,before_json) VALUES(?,?,?,?,?,?,?)').run(r.id,old.id,b.id,`cargo-review-${q.id}`,why,actor(ctx),JSON.stringify(source))
  }else{
   db.prepare('INSERT INTO cargo_batch_unloads(record_id,batch_id,ticket_number,mode,submitted_by_employee_id) VALUES(?,?,?,?,?)').run(r.id,b.id,v.ticketNumber,v.unloadMode,q.employee_id)
   db.prepare("UPDATE unloading_weight_records SET status='confirmed',confirmed_weight_kg=?,confirmed_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending_confirmation'").run(v.weightKg,r.id)
  }
  if(!source.link||ticketCrewSource(db,r.id))startTicketCrewRegistration(db,r.id,b)
  if(v.unloadMode==='full'&&b.status==='active'){
   db.prepare("UPDATE cargo_batches SET status='closed',closed_at=CURRENT_TIMESTAMP WHERE id=?").run(b.id)
   if(b.operational_archived)db.prepare("INSERT INTO cargo_inventory_decisions(batch_id,decision,reason,actor) VALUES(?,'unloaded',?,?)").run(b.id,why,actor(ctx))
  }
 }
 db.prepare('UPDATE cargo_ticket_reviews SET status=?,review_reason=?,reviewed_by=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run(p.decision,why,actor(ctx),q.id)
 audit(db,ctx,'cargo_ticket_review_'+p.decision,source,{reviewId:q.id,payload:v,reason:why});return{id:q.id,status:p.decision}
})}
export function decideCargoInventory(db,ctx,id,p){manager(ctx);return atomic(db,()=>{
 const b=db.prepare('SELECT * FROM cargo_batches WHERE id=? AND operational_archived=1').get(Number(id));if(!b)fail('CARGO_NOT_FOUND',404)
 const why=reason(p);if(!['empty','carry'].includes(p.decision)||!p.confirmed)fail('CARGO_CONTROL_CONFIRM',400)
 db.prepare('INSERT INTO cargo_inventory_decisions(batch_id,decision,reason,actor) VALUES(?,?,?,?)').run(b.id,p.decision,why,actor(ctx))
 audit(db,ctx,'cargo_inventory_decision',b,{decision:p.decision,reason:why});return{ok:true}
})}
export function cargoDayIssues(db,employeeId,date){
 const policy=cargoPolicy(db);if(!policy||date<policy.cutoffDate)return []
 const pending=db.prepare("SELECT id,vehicle_id vehicleId,status,weighed_at weighedAt FROM unloading_weight_records WHERE driver_employee_id=? AND service_date=? AND status='pending_confirmation' ORDER BY id").all(employeeId,date).map(r=>({key:'record:'+r.id,kind:'ticket',...r}))
 const batches=db.prepare("SELECT id,code,vehicle_id vehicleId,status,collection_date collectionDate FROM cargo_batches WHERE operational_archived=0 AND status='active' AND driver_employee_id=? AND collection_date=? ORDER BY id").all(employeeId,date).map(b=>({key:'batch:'+b.id,kind:'batch',...b}))
 return [...pending,...batches]
}
function dayApproved(db,id,date,issues){const report=db.prepare("SELECT * FROM cargo_day_reports WHERE employee_id=? AND service_date=? AND status='approved' ORDER BY id DESC LIMIT 1").get(id,date);if(!report)return false;const approved=JSON.parse(report.items_json);return issues.every(i=>approved.some(a=>a.key===i.key&&a.itemRevision===cargoRevision(i)))}
export function cargoDaysOutstanding(db,employeeId,before,{includeToday=false}={}){
 const policy=cargoPolicy(db);if(!policy)return []
 const dates=db.prepare(`SELECT DISTINCT service_date date FROM unloading_weight_records WHERE driver_employee_id=? AND service_date>=? AND service_date${includeToday?'<=':'<'}? UNION SELECT DISTINCT collection_date date FROM cargo_batches WHERE driver_employee_id=? AND collection_date>=? AND collection_date${includeToday?'<=':'<'}? ORDER BY date`).all(employeeId,policy.cutoffDate,before,employeeId,policy.cutoffDate,before)
 return dates.flatMap(({date})=>{const items=cargoDayIssues(db,employeeId,date);return items.length&&!dayApproved(db,employeeId,date,items)?[{date,items,revision:cargoRevision(items)}]:[]})
}
export function assertCargoDayReady(db,ctx,date){const issues=cargoDayIssues(db,ctx.employeeId,date);if(issues.length&&!dayApproved(db,ctx.employeeId,date,issues))fail('CARGO_DAY_REQUIRED')}
export function submitCargoDay(db,ctx,p){return atomic(db,()=>{
 if(!validDate(p.date)||p.date>day(ctx))fail('CARGO_CONTROL_DATE',400)
 const issues=cargoDayIssues(db,ctx.employeeId,p.date);if(!issues.length||p.revision!==cargoRevision(issues))fail('CARGO_CONTROL_STALE')
 if(!Array.isArray(p.items)||p.items.length!==issues.length||new Set(p.items.map(x=>x.key)).size!==issues.length)fail('CARGO_CONTROL_REASON',400)
 const items=issues.map(i=>{const r=p.items.find(x=>x.key===i.key);if(!r||!['missing_ticket','carry','no_load','duplicate'].includes(r.outcome)||i.kind==='ticket'&&!['missing_ticket','duplicate'].includes(r.outcome))fail('CARGO_CONTROL_REASON',400);return{...i,itemRevision:cargoRevision(i),outcome:r.outcome,reason:reason(r)}})
 const old=db.prepare("SELECT id,status FROM cargo_day_reports WHERE employee_id=? AND service_date=? AND revision=? AND status IN ('pending','approved') ORDER BY id DESC LIMIT 1").get(ctx.employeeId,p.date,p.revision);if(old)return old
 const id=Number(db.prepare('INSERT INTO cargo_day_reports(employee_id,service_date,revision,items_json) VALUES(?,?,?,?)').run(ctx.employeeId,p.date,p.revision,JSON.stringify(items)).lastInsertRowid)
 audit(db,ctx,'cargo_day_requested',issues,{id,items});return{id,status:'pending'}
})}
export function reviewCargoDay(db,ctx,id,p){manager(ctx);return atomic(db,()=>{
 const r=db.prepare('SELECT * FROM cargo_day_reports WHERE id=?').get(Number(id));if(!r)fail('CARGO_NOT_FOUND',404);if(r.status!=='pending')return{id:r.id,status:r.status,idempotent:true}
 if(!['approved','rejected'].includes(p.decision))fail('CARGO_STATE',400)
 const why=reason(p),items=JSON.parse(r.items_json),current=cargoDayIssues(db,r.employee_id,r.service_date)
 if(p.decision==='approved'&&cargoRevision(current)!==r.revision)fail('CARGO_CONTROL_STALE')
 if(p.decision==='approved')for(const item of items.filter(i=>i.kind==='batch')){
  const b=db.prepare('SELECT * FROM cargo_batches WHERE id=?').get(item.id);if(item.outcome==='no_load'&&(db.prepare('SELECT 1 FROM cargo_batch_unloads WHERE batch_id=?').get(b.id)||db.prepare("SELECT 1 FROM purchase_bills WHERE dispatch_trip_id=? AND status='issued'").get(b.start_trip_id)))fail('CARGO_CONTROL_STALE');archiveBatch(db,b,ctx,'Daily cargo exception: '+item.reason)
  db.prepare('INSERT INTO cargo_inventory_decisions(batch_id,decision,reason,actor) VALUES(?,?,?,?)').run(b.id,item.outcome==='no_load'?'empty':'carry',why,actor(ctx))
 }
 db.prepare('UPDATE cargo_day_reports SET status=?,reviewed_by=?,review_reason=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=?').run(p.decision,actor(ctx),why,r.id)
 audit(db,ctx,'cargo_day_'+p.decision,r,{items,reason:why});return{id:r.id,status:p.decision}
})}
function displayDayItem(db,item){return item.kind==='batch'?{...item,plate:db.prepare('SELECT plate_snapshot plate FROM cargo_batches WHERE id=?').get(item.id)?.plate||''}:item}
export function cargoControlContext(db,ctx,{management=false}={}){
 if(management)manager(ctx)
 const policy=cargoPolicy(db);if(!policy)return{enabled:false,days:[],tickets:[],reports:[],inventory:[]}
 const tickets=db.prepare('SELECT q.*,w.registration_number_snapshot plate,w.photo_storage_key,w.unloading_location_name_snapshot factory FROM cargo_ticket_reviews q JOIN unloading_weight_records w ON w.id=q.record_id'+(management?'':' WHERE q.employee_id=?')+' ORDER BY q.id DESC LIMIT 200').all(...(management?[]:[ctx.employeeId])).map(q=>({...q,payload:JSON.parse(q.payload_json),target:reviewBatch(db,db.prepare('SELECT * FROM cargo_batches WHERE id=?').get(JSON.parse(q.payload_json).batchId)),photoUrl:management?`/api/unloading-weights/${q.record_id}/photo`:null}))
 const reports=db.prepare('SELECT r.*,e.name employeeName FROM cargo_day_reports r JOIN employees e ON e.id=r.employee_id'+(management?'':' WHERE r.employee_id=?')+' ORDER BY r.id DESC LIMIT 200').all(...(management?[]:[ctx.employeeId])).map(r=>({...r,items:JSON.parse(r.items_json).map(i=>displayDayItem(db,i))}))
 const inventory=management?pendingCargoInventory(db).map(b=>({...b,decision:stockDecision(db,b.id)||null,members:db.prepare('SELECT name_snapshot name,role FROM cargo_batch_members WHERE batch_id=?').all(b.id)})):[]
 const drafts=management?[]:db.prepare("SELECT id FROM unloading_weight_records WHERE driver_employee_id=? AND status='pending_confirmation' AND NOT EXISTS(SELECT 1 FROM cargo_ticket_reviews q WHERE q.record_id=unloading_weight_records.id AND q.status='pending') ORDER BY id DESC LIMIT 100").all(ctx.employeeId).map(r=>cargoRecordForReview(db,ctx,r.id))
 const affected=management?db.prepare('SELECT id FROM unloading_weight_records WHERE service_date>=? ORDER BY id DESC').all(policy.cutoffDate).filter(r=>cargoReviewRequired(db,r.id)).map(r=>cargoRecordForReview(db,ctx,r.id).record):[]
 return{enabled:true,policy,drafts,affected,days:management?[]:cargoDaysOutstanding(db,ctx.employeeId,day(ctx),{includeToday:true}).map(d=>({...d,items:d.items.map(i=>displayDayItem(db,i))})),tickets,reports,inventory}
}

function reviewBatch(db,b){return {id:b.id,code:b.code,vehicleId:b.vehicle_id,plate:b.plate_snapshot,status:b.status,operationalArchived:Boolean(b.operational_archived),collectionDate:b.collection_date,driverName:b.driver_name_snapshot,eligibleCrew:JSON.parse(b.eligible_crew_json||'[]'),members:db.prepare('SELECT employee_id employeeId,name_snapshot name,role FROM cargo_batch_members WHERE batch_id=? ORDER BY role,employee_id').all(b.id)}}
export function cargoRecordForReview(db,ctx,id){
 const r=db.prepare('SELECT * FROM unloading_weight_records WHERE id=?').get(Number(id));if(!canReadRecord(db,ctx,r))fail('CARGO_DENIED',403)
 const attr=cargoAttributionSql(db),link=db.prepare(`SELECT u.ticket_number ticketNumber,u.mode unloadMode,${attr.batchId} batchId FROM cargo_batch_unloads u ${attr.join} WHERE u.record_id=?`).get(r.id)
 const meta=db.prepare('SELECT delivery_date deliveryDate FROM cargo_ticket_metadata WHERE record_id=?').get(r.id)
 return{record:{id:r.id,code:`UL-${r.service_date.replaceAll('-','')}-${String(r.id).padStart(6,'0')}`,serviceDate:r.service_date,vehicleId:r.vehicle_id,plate:r.registration_number_snapshot,driverName:r.driver_name_snapshot,weightKg:r.confirmed_weight_kg??r.recognized_weight_kg??'',status:r.status,...link,deliveryDate:meta?.deliveryDate||r.service_date,photoUrl:['supervisor','operations_admin','owner_admin'].includes(ctx.role)?`/api/unloading-weights/${r.id}/photo`:null},batches:db.prepare("SELECT * FROM cargo_batches WHERE vehicle_id=? AND status<>'prepared' ORDER BY id DESC").all(r.vehicle_id).map(b=>reviewBatch(db,b))}
}
export function cargoReviewRequired(db,recordId){
 const policy=cargoPolicy(db);if(!policy)return false
 const last=db.prepare('SELECT status FROM cargo_ticket_reviews WHERE record_id=? ORDER BY id DESC LIMIT 1').get(recordId)
 if(last?.status==='pending')return true
 if(last?.status==='approved')return false
 const attr=cargoAttributionSql(db)
 return Boolean(db.prepare(`SELECT 1 FROM cargo_batch_unloads u ${attr.join} JOIN cargo_batches b ON b.id=${attr.batchId} JOIN unloading_weight_records w ON w.id=u.record_id WHERE u.record_id=? AND b.operational_archived=1 AND w.service_date>=?`).get(recordId,policy.cutoffDate))
}
