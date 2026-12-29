import {historyCategories} from '../shared/historyCategories.js'
import {historyDate} from '../shared/workHistory.js'
import {canManageDispatch} from '../shared/dispatchAccess.js'
import {isFullAdministrator} from './fullAdministratorAccess.mjs'
import {canCorrectExpense} from './expenseCorrectionService.mjs'
import {documentNumberMap} from './documentNumbers.mjs'

const deny=(statusCode=403)=>{const code=statusCode===404?'HISTORY_NOT_FOUND':'HISTORY_ACCESS';throw Object.assign(Error(code),{code,statusCode})}
const parse=value=>{try{return JSON.parse(value||'null')||{}}catch{return {}}}
const join=(...values)=>values.filter(v=>v!==null&&v!==undefined&&v!=='').join(' · ')
const money=value=>value==null?'':(Number(value)/100).toFixed(2)
const pick=(value,keys)=>Object.fromEntries(keys.filter(key=>value[key]!=null).map(key=>[key,value[key]]))
const row=(category,r,extra={})=>({key:category+'-'+r.id,type:category,date:historyDate(r.created_at||r.requested_at||r.changed_at),status:r.status||'recorded',subject:'',detail:r.reason||'',person:r.actor_name||r.actor||r.changed_by||r.requester_name||'',reviewedBy:r.reviewed_by||r.reviewer_name||'',reviewedDate:historyDate(r.reviewed_at),reviewReason:r.review_reason||'',before:{},after:{},...extra})

export function availableHistoryCategories(db,account,{gpsReview=false}={}){
 if(!['owner_admin','operations_admin','supervisor','office'].includes(account?.role))return []
 return historyCategories.map(c=>c[0]).filter(key=>{
  if(key==='leave')return ['owner_admin','operations_admin','supervisor'].includes(account.role)
  if(key==='purchase-correction')return isFullAdministrator(db,account)
  if(key==='expense-correction')return canCorrectExpense(db,account)
  if(key==='gps-change')return gpsReview
  return !['date-change','route-order','vehicle-change','gps-release','no-goods'].includes(key)||canManageDispatch(account)
 })
}

const branchJoin=`LEFT JOIN dispatch_stops s ON s.id=r.dispatch_stop_id LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN customers c ON c.id=b.customer_id`
const branchColumns=`b.jodoo_branch_id branch_code,b.branch_name,c.name customer_name`
const subject=r=>join(r.branch_code,r.customer_name,r.branch_name)

function arrangements(db,category){
 const kind=category==='route-order'?'order':'no_goods'
 return db.prepare(`SELECT r.*,${branchColumns},e.name employee_name,v.registration_number plate
 FROM driver_arrangement_requests r ${branchJoin} LEFT JOIN employees e ON e.id=r.employee_id LEFT JOIN vehicles v ON v.id=r.vehicle_id WHERE r.kind=?`).all(kind)
 .map(r=>row(category,r,{subject:join(subject(r),r.plate),person:r.employee_name||'',after:kind==='order'?pick(parse(r.payload_json),['direction']):{}}))
}

// Only public business fields leave the server. Never expose storage keys, tokens,
// raw snapshots or hidden employee details through a history response.
function purchaseSnapshot(snapshot){
 const bill=snapshot.bill||{}
 return {...pick(bill,['bill_number','service_date','payment_method','weight_method','print_choice']),total:money(bill.total_cents),
  items:(snapshot.items||[]).map(item=>({...pick(item,['product_name_snapshot','quantity']),unitPrice:((item.unit_price_mills??item.unit_price_cents*10)/1000).toFixed(3),total:money(item.line_total_cents)}))}
}
function salesSnapshot(snapshot){
 const lines=Array.isArray(snapshot.lines)?snapshot.lines:parse(snapshot.lines_json)
 return {...pick(snapshot,['buyer_name','vehicle_plate','bill_number','settlement_date','remarks']),rounding:money(snapshot.rounding_cents),total:money(snapshot.total_cents),items:Array.isArray(lines)?lines.map(item=>pick(item,['deliveryDate','slipNumber','description','weightKg','unitPrice','amount'])):[]}
}
function expenseSnapshot(snapshot){return pick(snapshot.record||{},['documentNumber','serviceDate','employeeName','category','description','amount','paymentMethod','referenceNumber','vehiclePlate','odometerKm','companyName','tinNumber','remarks'])}
function gpsSnapshot(snapshot){return pick(snapshot,['latitude','longitude','status','verification_status','address','remark','review_decision','review_reason'])}

function dispatchChanges(db,category){
 const events=category==='route-order'?['route_order_changed','driver_trial_order_changed']:['daily_route_vehicle_assigned','vehicle_assignment_updated','route_stop_vehicle_moved','vehicle_route_transferred','route_day_handover','support_vehicle_added']
 const records=db.prepare(`SELECT l.*,dd.dispatch_date FROM dispatch_change_logs l LEFT JOIN dispatch_days dd ON dd.id=l.dispatch_day_id WHERE l.change_type IN (${events.map(()=>'?').join(',')})`).all(...events)
 const vehicle=id=>id==null?'':db.prepare('SELECT registration_number FROM vehicles WHERE id=?').get(id)?.registration_number||String(id)
 const employee=id=>id==null?'':db.prepare('SELECT name FROM employees WHERE id=?').get(id)?.name||String(id)
 const stop=id=>{const s=db.prepare('SELECT b.jodoo_branch_id code,b.branch_name name FROM dispatch_stops s LEFT JOIN branches b ON b.id=s.branch_id WHERE s.id=?').get(id);return s?join(s.code,s.name):String(id)}
 const view=value=>{
  if(Array.isArray(value))return {order:value.map(item=>typeof item==='object'?join(stop(item.id||item.stopId),item.sequence||item.stop_order):stop(item)).join(' → ')}
  const result=pick(value,['routeNumber','direction','reason'])
  for(const key of ['vehicleId','sourceVehicleId','targetVehicleId'])if(Object.hasOwn(value,key))result[key]=vehicle(value[key])
  if(Object.hasOwn(value,'driverId'))result.driverId=employee(value.driverId)
  if(Array.isArray(value.assistantIds))result.assistantIds=value.assistantIds.map(employee).join(', ')
  return result
 }
 return records.map(r=>row(category,r,{key:category+'-log-'+r.id,subject:r.entity_type==='vehicle'?vehicle(Number(r.entity_id)):r.entity_type==='dispatch_stop'?stop(Number(r.entity_id)):r.entity_id,detail:parse(r.after_json).reason||'',before:view(parse(r.before_json)),after:{serviceDate:r.dispatch_date,...view(parse(r.after_json))}}))
}

export function listHistoryCategory(db,account,category,access={}){
 if(!historyCategories.some(c=>c[0]===category))deny(404)
 if(!availableHistoryCategories(db,account,access).includes(category))deny()
 let items=[]
 if(category==='leave')items=db.prepare(`SELECT r.*,e.name employee_name,re.name reviewer_name FROM leave_requests r LEFT JOIN employees e ON e.id=r.employee_id LEFT JOIN auth_accounts ra ON ra.id=r.reviewed_by LEFT JOIN employees re ON re.id=ra.employee_id`).all().map(r=>row(category,r,{subject:r.employee_name||'',person:r.employee_name||'',reviewedBy:r.reviewer_name||'',before:{startDate:r.start_date},after:{endDate:r.end_date}}))
 else if(category==='date-change')items=db.prepare(`SELECT r.*,${branchColumns},e.name employee_name,v.status system_review_status FROM driver_date_requests r ${branchJoin} LEFT JOIN employees e ON e.id=r.employee_id LEFT JOIN driver_date_system_reviews v ON v.request_id=r.id`).all().map(r=>row(category,r,{subject:subject(r),person:r.employee_name||'',before:{date:r.source_date},after:{date:r.target_date,...(r.system_review_status?{systemReviewStatus:r.system_review_status}:{})}}))
 else if(category==='route-order'||category==='no-goods')items=[...arrangements(db,category),...(category==='route-order'?dispatchChanges(db,category):[])]
 else if(category==='vehicle-change')items=[...db.prepare(`SELECT r.*,${branchColumns},e.name employee_name,sv.registration_number source_plate,tv.registration_number target_plate FROM customer_transfer_requests r ${branchJoin} LEFT JOIN employees e ON e.id=r.requester_employee_id LEFT JOIN vehicles sv ON sv.id=r.source_vehicle_id LEFT JOIN vehicles tv ON tv.id=r.target_vehicle_id`).all().map(r=>row(category,r,{subject:subject(r),person:r.employee_name||'',before:{vehiclePlate:r.source_plate},after:{vehiclePlate:r.target_plate}})),...dispatchChanges(db,category)]
 else if(category==='gps-release')items=db.prepare(`SELECT r.*,b.jodoo_branch_id branch_code,b.branch_name,c.name customer_name,e.name employee_name FROM gps_arrival_requests r LEFT JOIN dispatch_stops s ON s.id=r.stop_id LEFT JOIN branches b ON b.id=s.branch_id LEFT JOIN customers c ON c.id=b.customer_id LEFT JOIN employees e ON e.id=r.employee_id`).all().map(r=>row(category,r,{subject:subject(r),person:r.employee_name||''}))
 else if(category==='gps-change')items=db.prepare(`SELECT h.*,b.branch_name FROM master_change_history h LEFT JOIN branches b ON b.jodoo_branch_id=h.entity_id WHERE h.entity_type='branch' AND (h.change_type LIKE '%gps%' OR h.change_type='temporary_location_adopted')`).all().map(r=>row(category,r,{subject:join(r.entity_id,r.branch_name),before:gpsSnapshot(parse(r.before_json)),after:gpsSnapshot(parse(r.after_json))}))
 else if(category==='purchase-correction')items=db.prepare('SELECT * FROM purchase_bill_corrections').all().map(r=>{const before=parse(r.before_json),after=parse(r.after_json);return row(category,r,{subject:join(after.bill?.bill_number||before.bill?.bill_number,after.bill?.customer_name_snapshot||before.bill?.customer_name_snapshot),before:purchaseSnapshot(before),after:purchaseSnapshot(after)})})
 else if(category==='sales-correction')items=db.prepare('SELECT * FROM sales_settlement_audit WHERE before_json IS NOT NULL').all().map(r=>{const before=parse(r.before_json),after=parse(r.after_json);return row(category,r,{subject:join(after.bill_number||before.bill_number,after.buyer_name||before.buyer_name),detail:after.remarks||'',before:salesSnapshot(before),after:salesSnapshot(after)})})
 else if(category==='expense-correction'){
  const numbers=documentNumberMap(db),number=key=>numbers.get(key)||key
  const requests=db.prepare('SELECT * FROM expense_correction_requests').all()
  items=requests.map(r=>row(category,r,{subject:number(r.record_key),before:{amount:money(r.old_amount_cents)},after:{amount:money(r.new_amount_cents)}}))
  const reviewed=new Set(requests.map(r=>r.correction_id).filter(Boolean))
  // Full corrections contain fields restricted to full administrators by the source API.
  const full=isFullAdministrator(db,account)?db.prepare('SELECT * FROM admin_expense_corrections').all():[]
  const identity=(r,before,after)=>JSON.stringify([r.record_key,r.created_at,r.account_id,r.reason,before,after])
  const coveredAmounts=new Set(full.map(r=>identity(r,parse(r.before_json).record?.amountCents,parse(r.after_json).record?.amountCents)))
  items.push(...db.prepare('SELECT * FROM expense_amount_corrections').all().filter(r=>!reviewed.has(r.id)&&!coveredAmounts.has(identity(r,r.old_amount_cents,r.new_amount_cents))).map(r=>row(category,r,{key:'expense-amount-'+r.id,subject:number(r.record_key),before:{amount:money(r.old_amount_cents)},after:{amount:money(r.new_amount_cents)}})))
  items.push(...full.map(r=>{const before=expenseSnapshot(parse(r.before_json)),after=expenseSnapshot(parse(r.after_json));return row(category,r,{key:'expense-admin-'+r.id,subject:join(after.documentNumber||before.documentNumber||number(r.record_key),after.employeeName||before.employeeName),before,after})}))
 }else deny(404) // Memo/appointment/close continue using their original authorized APIs.
 return {items:items.sort((a,b)=>b.date.localeCompare(a.date)||b.key.localeCompare(a.key,undefined,{numeric:true}))}
}
