import {createHash} from 'node:crypto'
import {db as defaultDb} from './database.mjs'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {canManageDispatch} from '../shared/dispatchAccess.js'

const fail=(code,statusCode=409)=>{throw Object.assign(Error(code),{code,statusCode})}
function snapshot(requestId,stopId,ctx,db){
 if(!canManageDispatch(ctx))fail('PERMISSION_DENIED',403)
 const request=db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(Number(requestId))
 const stop=db.prepare(`SELECT s.*,dd.dispatch_date serviceDate,t.dispatch_day_id dayId FROM dispatch_stops s
 JOIN dispatch_trips t ON t.id=s.dispatch_trip_id JOIN dispatch_days dd ON dd.id=t.dispatch_day_id WHERE s.id=?`).get(Number(stopId))
 if(!request||!stop||stop.dispatch_trip_id!==request.trip_id)fail('NOT_FOUND',404)
 const bills=db.prepare(`SELECT id,bill_number billNumber,status,service_date serviceDate,issued_at issuedAt,
 customer_name_snapshot customerName,branch_name_snapshot branchName,driver_name_snapshot driverName,
 registration_number_snapshot plate,payment_method paymentMethod,total_cents totalCents
 FROM purchase_bills WHERE dispatch_stop_id=? ORDER BY id`).all(stop.id).map(b=>({...b,
  items:db.prepare(`SELECT product_name_snapshot name,quantity,unit_snapshot unit,COALESCE(unit_price_mills,unit_price_cents*10)/1000.0 price,line_total_cents totalCents FROM purchase_bill_items WHERE purchase_bill_id=? ORDER BY id`).all(b.id),
  proofs:db.prepare('SELECT id FROM purchase_payment_proofs WHERE purchase_bill_id=? ORDER BY id').all(b.id),
  pendingVoid:!!db.prepare("SELECT 1 FROM purchase_bill_void_requests WHERE purchase_bill_id=? AND status='pending'").get(b.id)
 }))
 const pending=['driver_defer_requests','driver_date_requests','driver_arrangement_requests','customer_transfer_requests'].some(table=>db.prepare(`SELECT 1 FROM ${table} WHERE dispatch_stop_id=? AND status='pending'`).get(stop.id))
 const issued=bills.filter(b=>b.status==='issued')
 const blocker=request.status!=='pending'||['completed','cancelled'].includes(stop.status)?'state':issued.length!==1?'bill':pending||bills.some(b=>b.pendingVoid)?'approval':issued[0].paymentMethod==='Cash'&&!issued[0].proofs.length?'proof':!['Cash','Credit'].includes(issued[0].paymentMethod)?'bill':null
 const version=createHash('sha256').update(JSON.stringify({request,stop,bills,pending})).digest('hex')
 return{request,stop,bills,blocker,version}
}
export function getWorkCloseCollection(requestId,stopId,ctx={},db=defaultDb){
 const {bills,blocker,version,stop}=snapshot(requestId,stopId,ctx,db)
 return{bills,blocker,version,serviceDate:stop.serviceDate}
}
export function confirmWorkCloseCollection(requestId,stopId,payload={},ctx={},db=defaultDb){
 return withImmediateTransaction(db,()=>{
  const data=snapshot(requestId,stopId,ctx,db),{stop,request,bills}=data
  if(payload.confirmedCollected!==true)fail('WORK_CLOSE_CONFIRM',400)
  const reason=String(payload.reason||'').trim();if(!reason||reason.length>500)fail('WORK_CLOSE_REASON',400)
  const previous=db.prepare("SELECT after_json FROM dispatch_change_logs WHERE change_type='supervisor_collection_confirmed' AND entity_type='dispatch_stop' AND entity_id=? ORDER BY id DESC LIMIT 1").get(String(stop.id))
  if(stop.status==='completed'&&stop.completion_outcome==='completed'&&previous&&JSON.parse(previous.after_json).requestId===request.id)return{status:'completed',idempotent:true}
  if(payload.version!==data.version)fail('WORK_CLOSE_STALE')
  if(data.blocker)fail('WORK_CLOSE_PROTECTED')
  const bill=bills.find(b=>b.status==='issued'),at=new Date(ctx.now||Date.now()).toISOString()
  db.prepare("UPDATE dispatch_stops SET status='completed',completion_outcome='completed',completed_at=?,completed_by_employee_id=?,payment_status=? WHERE id=?").run(at,ctx.employeeId,bill.paymentMethod==='Cash'?'verified_for_route':'credit',stop.id)
  db.prepare(`INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,before_json,after_json,requires_reapproval)
   VALUES(?,?,'supervisor_collection_confirmed','dispatch_stop',?,?,?,0)`).run(stop.dayId,String(ctx.employeeName||ctx.employeeId),String(stop.id),JSON.stringify(stop),JSON.stringify({requestId:request.id,billId:bill.id,billNumber:bill.billNumber,serviceDate:stop.serviceDate,confirmedAt:at,confirmedBy:ctx.employeeId,confirmedByName:ctx.employeeName||'',reason}))
  return{status:'completed',idempotent:false}
 })
}
