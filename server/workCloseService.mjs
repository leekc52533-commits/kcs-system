import {assertCargoDayReady} from './cargoControl.mjs'
import {attachWorkCloseReasons} from './workCloseReasons.mjs'
import {createHash} from 'node:crypto'
import {db as defaultDb} from './database.mjs'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {canManageDispatch} from '../shared/dispatchAccess.js'
import {kuchingDate} from '../shared/kuchingTime.js'
const fail=(code,statusCode=409)=>{throw Object.assign(Error(code),{code,statusCode})}
const today=ctx=>ctx.today||kuchingDate()
const reasonOf=p=>{const s=String(p.reason||'').trim();if(!s||s.length>500)fail('WORK_CLOSE_REASON',400);return s}
const manager=ctx=>{if(!canManageDispatch(ctx))fail('PERMISSION_DENIED',403)}
const trip=(db,id)=>db.prepare(`SELECT t.*,d.driver_id,dd.dispatch_date,e.name driverName,v.registration_number plate
 FROM dispatch_trips t JOIN dispatches d ON d.id=t.dispatch_id JOIN dispatch_days dd ON dd.id=t.dispatch_day_id
 LEFT JOIN employees e ON e.id=d.driver_id LEFT JOIN vehicles v ON v.id=d.vehicle_id WHERE t.id=?`).get(Number(id))
function owner(db,t,ctx){
 if(!t||ctx.role!=='driver'||t.driver_id!==Number(ctx.employeeId)||t.dispatch_date!==today(ctx)||!db.prepare("SELECT 1 FROM employees WHERE id=? AND is_active=1 AND employment_status='active'").get(ctx.employeeId))fail('PERMISSION_DENIED',403)
}
function stops(db,id,prior=false){return db.prepare(`SELECT s.*,b.branch_name name,b.jodoo_branch_id branchCode,b.status branchStatus,b.is_active branchActive,b.lifecycle_status lifecycle,
 EXISTS(SELECT 1 FROM purchase_bills p WHERE p.dispatch_stop_id=s.id) hasBill,
 EXISTS(SELECT 1 FROM purchase_bills p WHERE p.dispatch_stop_id=s.id AND p.status='issued' AND p.payment_method='Cash' AND NOT EXISTS(SELECT 1 FROM purchase_payment_proofs pp WHERE pp.purchase_bill_id=p.id)) missingProof
 FROM dispatch_stops s JOIN branches b ON b.id=s.branch_id WHERE s.dispatch_trip_id=? AND s.status NOT IN ('completed','cancelled') ORDER BY s.id`).all(id).map(s=>{
 const pending=['driver_defer_requests','driver_date_requests','driver_arrangement_requests','customer_transfer_requests'].some(table=>db.prepare(`SELECT 1 FROM ${table} WHERE dispatch_stop_id=? AND status='pending'`).get(s.id))
 const evidence=['stop_documents','stop_step_records','driver_no_goods_proofs','no_goods_notices'].some(table=>db.prepare(`SELECT 1 FROM ${table} WHERE dispatch_stop_id=?`).get(s.id))
 const worked=!['locked','available'].includes(s.status)||s.arrived_at||s.arrival_captured_at||s.arrival_latitude!=null||s.arrival_longitude!=null||s.arrived_by_employee_id||s.completed_at||s.completion_outcome||s.payment_status||s.invoice_number||s.collected_weight_kg!=null||(!prior&&s.override_note==='driver_deferred')||evidence
 const issue=s.missingProof?'proof':s.hasBill?'bill':worked?'work':pending?'approval':s.branchStatus!=='active'||!s.branchActive||s.lifecycle!=='ACTIVE'?'inactive':null
 return{id:s.id,branchId:s.branch_id,branchCode:s.branchCode,name:s.name,routeNumber:s.route_number,issue,canArrange:!issue,status:s.status}
})}
const version=rows=>createHash('sha256').update(JSON.stringify(rows)).digest('hex')
function view(db,t,prior=false){const rows=stops(db,t.id,prior);return{tripId:t.id,date:t.dispatch_date,driverName:t.driverName,plate:t.plate,tripStatus:t.execution_status,stops:rows,version:version(rows)}}
function audit(db,t,ctx,type,data){db.prepare("INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,after_json,requires_reapproval) VALUES(?,?,?,'dispatch_trip',?,?,0)").run(t.dispatch_day_id,String(ctx.employeeName||ctx.employeeId),type,String(t.id),JSON.stringify(data))}
export function getWorkClose(id,ctx={},db=defaultDb){
 const t=trip(db,id);owner(db,t,ctx)
 const request=db.prepare('SELECT id,status,reason,review_reason reviewReason,submitted_stops_json FROM trip_work_close_requests WHERE trip_id=? ORDER BY id DESC LIMIT 1').get(t.id)
 if(request){request.reportedStops=JSON.parse(request.submitted_stops_json).filter(s=>s.driverReason);delete request.submitted_stops_json}
 return{...view(db,t),request:request||null}
}
export function requestWorkClose(id,payload={},ctx={},db=defaultDb){return withImmediateTransaction(db,()=>{
 const t=trip(db,id);owner(db,t,ctx)
 if(t.execution_status!=='in_progress')fail('WORK_CLOSE_STATE')
 assertCargoDayReady(db,ctx,t.dispatch_date)
 const old=db.prepare("SELECT id,status FROM trip_work_close_requests WHERE trip_id=? AND status='pending'").get(t.id);if(old)return old
 const data=view(db,t);if(payload.version!==data.version)fail('WORK_CLOSE_STALE')
 const rows=attachWorkCloseReasons(data.stops,payload.reasons)
 const reason=typeof payload.reason==='string'?payload.reason.trim():'';if(reason.length>500)fail('WORK_CLOSE_REASON',400)
 const result=db.prepare('INSERT INTO trip_work_close_requests(trip_id,employee_id,service_date,reason,submitted_stops_json) VALUES(?,?,?,?,?)').run(t.id,ctx.employeeId,t.dispatch_date,reason,JSON.stringify(rows))
 const requestId=Number(result.lastInsertRowid);audit(db,t,ctx,'work_close_requested',{requestId,reason,stops:rows});return{id:requestId,status:'pending'}
})}
export function listWorkClose(ctx={},db=defaultDb){manager(ctx);return db.prepare("SELECT * FROM trip_work_close_requests WHERE status='pending' ORDER BY id").all().map(r=>({...view(db,trip(db,r.trip_id),r.service_date<today(ctx)),reportedStops:JSON.parse(r.submitted_stops_json).filter(s=>s.driverReason),id:r.id,reason:r.reason,requestedAt:r.requested_at}))}
export function workCloseTargets(ctx={},db=defaultDb){manager(ctx);return db.prepare(`SELECT t.id tripId,v.registration_number plate,e.name driverName FROM dispatch_trips t JOIN dispatch_days dd ON dd.id=t.dispatch_day_id JOIN dispatches d ON d.id=t.dispatch_id JOIN vehicles v ON v.id=d.vehicle_id JOIN employees e ON e.id=d.driver_id WHERE dd.dispatch_date=? AND dd.status='in_progress' AND t.execution_status='in_progress' AND t.completed_at IS NULL AND e.is_active=1 AND e.employment_status='active' AND (LOWER(TRIM(e.job_role))='driver' OR EXISTS(SELECT 1 FROM employee_job_roles er WHERE er.employee_id=e.id AND er.role='Driver' AND er.is_active=1)) AND v.operational_status IN ('active','available') AND v.status IN ('available','assigned') ORDER BY v.registration_number,t.id`).all(today(ctx))}
// Approved reports remain readable when drivers submit missing reasons the next day.
export function listWorkCloseHistory(ctx={},db=defaultDb,{all=false}={}){
 manager(ctx)
 const rows=db.prepare(`SELECT r.*,e.name driverName,v.registration_number plate FROM trip_work_close_requests r LEFT JOIN employees e ON e.id=r.employee_id LEFT JOIN dispatch_trips t ON t.id=r.trip_id LEFT JOIN dispatches d ON d.id=t.dispatch_id LEFT JOIN vehicles v ON v.id=d.vehicle_id WHERE ${all?"r.status IN ('approved','rejected')":"r.status='approved'"} ORDER BY r.reviewed_at DESC,r.id DESC ${all?'':'LIMIT 30'}`).all()
 return rows.map(r=>({id:r.id,tripId:r.trip_id,date:r.service_date,driverName:r.driverName,plate:r.plate,status:r.status,reason:r.reason,reportedStops:JSON.parse(r.submitted_stops_json).filter(s=>s.driverReason),requestedAt:r.requested_at,reviewedAt:r.reviewed_at,reviewedBy:r.reviewed_by,reviewReason:r.review_reason}))
}
export function reviewWorkClose(id,payload={},ctx={},db=defaultDb){manager(ctx);const decision=payload.decision
 if(!['approved','rejected'].includes(decision))fail('WORK_CLOSE_STATE',400)
 const reason=decision==='rejected'?reasonOf(payload):''
 return withImmediateTransaction(db,()=>{
  const r=db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(Number(id));if(!r)fail('NOT_FOUND',404)
  if(r.status===decision)return{id:r.id,status:decision,idempotent:true};if(r.status!=='pending')fail('WORK_CLOSE_STALE')
  const t=trip(db,r.trip_id),prior=r.service_date<today(ctx)
  if(decision==='rejected'&&JSON.parse(r.submitted_stops_json).some(s=>s.driverReason))fail('WORK_CLOSE_ACTIONS')
  if(!t||t.driver_id!==r.employee_id||t.dispatch_date!==r.service_date||t.dispatch_date>today(ctx))fail('WORK_CLOSE_STALE')
  if(decision==='approved'){
   assertCargoDayReady(db,{...ctx,employeeId:r.employee_id},r.service_date)
   if(!['in_progress','completed',...(prior?['not_started']:[])].includes(t.execution_status))fail('WORK_CLOSE_STALE')
   const data=view(db,t,prior);if(payload.version!==data.version)fail('WORK_CLOSE_STALE')
   // Approval closes work only. Every stop, bill, proof and outstanding request is retained.
   if(t.execution_status!=='completed')db.prepare("UPDATE dispatch_trips SET execution_status='completed',completed_at=CURRENT_TIMESTAMP,completed_by_employee_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(ctx.employeeId,t.id)
   if(!db.prepare("SELECT 1 FROM dispatch_trips WHERE dispatch_id=? AND execution_status<>'completed'").get(t.dispatch_id))db.prepare("UPDATE dispatches SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(t.dispatch_id)
   if(!db.prepare("SELECT 1 FROM dispatch_trips t WHERE t.dispatch_day_id=? AND t.execution_status<>'completed' AND (t.execution_status='in_progress' OR EXISTS(SELECT 1 FROM dispatch_stops s WHERE s.dispatch_trip_id=t.id AND s.status<>'cancelled'))").get(t.dispatch_day_id))db.prepare("UPDATE dispatch_days SET status='completed',updated_at=CURRENT_TIMESTAMP WHERE id=?").run(t.dispatch_day_id)
  }
  db.prepare('UPDATE trip_work_close_requests SET status=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=?,review_reason=?,actions_json=? WHERE id=?').run(decision,String(ctx.employeeName||ctx.employeeId),reason,'[]',r.id)
  audit(db,t,ctx,'work_close_'+decision,{requestId:r.id,reason,actions:[],outstandingStopIds:stops(db,t.id,prior).map(s=>s.id)});return{id:r.id,status:decision}
 })
}
