import {createHash} from 'node:crypto'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {refreshAlert,saveProofs,removeImages} from './cashFloatService.mjs'
import {documentNumber} from './documentNumbers.mjs'
import {expenseVehicles,vehicleExpenseCategories} from './expenseDetails.mjs'
import {isFullAdministrator} from './fullAdministratorAccess.mjs'

export const adminExpenseCorrectionSchema=`
CREATE TABLE IF NOT EXISTS admin_expense_corrections (
 id INTEGER PRIMARY KEY,
 record_key TEXT NOT NULL,
 request_key TEXT NOT NULL,
 request_fingerprint TEXT NOT NULL,
 reason TEXT NOT NULL,
 account_id INTEGER NOT NULL REFERENCES auth_accounts(id),
 actor_name TEXT NOT NULL,
 before_json TEXT NOT NULL,
 after_json TEXT NOT NULL,
 created_at TEXT NOT NULL,
 UNIQUE(record_key,request_key)
);
CREATE INDEX IF NOT EXISTS admin_expense_corrections_record ON admin_expense_corrections(record_key,id);
CREATE TRIGGER IF NOT EXISTS admin_expense_corrections_no_update BEFORE UPDATE ON admin_expense_corrections BEGIN SELECT RAISE(ABORT,'Audit is immutable'); END;
CREATE TRIGGER IF NOT EXISTS admin_expense_corrections_no_delete BEFORE DELETE ON admin_expense_corrections BEGIN SELECT RAISE(ABORT,'Audit is immutable'); END;
`
export const ensureAdminExpenseCorrectionSchema=db=>db.exec(adminExpenseCorrectionSchema)

const fail=(code,statusCode=400)=>Object.assign(new Error(code),{code,statusCode})
const requireAdmin=(db,account)=>{if(!isFullAdministrator(db,account))throw fail('DOCUMENT_CORRECTION_ACCESS',403)}
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value
const digest=value=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
const editable=new Set(['amount','category','description','vehicleId','odometerKm','companyName','referenceNumber','tinNumber','remarks'])
const categories=[...vehicleExpenseCategories,'Other']

function source(db,key){
 const match=/^(employee|admin)-([1-9]\d*)$/.exec(String(key||''))
 if(!match||!Number.isSafeInteger(Number(match[2])))throw fail('DOCUMENT_CORRECTION_NOT_FOUND',404)
 const employee=match[1]==='employee',table=employee?'cash_float_transactions':'admin_expense_records',id=Number(match[2])
 const row=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)
 if(!row)throw fail('DOCUMENT_CORRECTION_NOT_FOUND',404)
 if(employee&&(row.transaction_type!=='expense'||row.amount_cents>=0||row.voided_at||row.reversed_transaction_id||db.prepare('SELECT 1 FROM cash_float_transactions WHERE reversed_transaction_id=?').get(id)))throw fail('DOCUMENT_CORRECTION_STATE',409)
 if(!Number.isSafeInteger(row.amount_cents)||(!employee&&row.amount_cents<=0))throw fail('DOCUMENT_CORRECTION_STATE',409)
 const detail=db.prepare(`SELECT * FROM expense_details WHERE ${employee?'employee_transaction_id':'admin_expense_id'}=?`).get(id)||null
 const amountRevision=db.prepare('SELECT COALESCE(MAX(id),0) id FROM expense_amount_corrections WHERE record_key=?').get(key).id
 const correctionRevision=db.prepare('SELECT COALESCE(MAX(id),0) id FROM admin_expense_corrections WHERE record_key=?').get(key).id
 return {row,detail,employee,table,amountRevision,correctionRevision}
}
function view(db,key,state){
 const {row,detail,employee}=state
 return {recordKey:key,expenseType:employee?'employee':'admin',sourceId:row.id,documentNumber:documentNumber(db,key),employeeId:employee?row.employee_id:null,
  employeeName:employee?(db.prepare('SELECT name FROM employees WHERE id=?').get(row.employee_id)?.name||''):'Admin / Company',serviceDate:row.service_date,createdAt:row.created_at,createdBy:row.created_by_name_snapshot,
  category:detail?.category||row.category||(vehicleExpenseCategories.includes(row.description)?row.description:'Other'),description:row.description||'',amountCents:Math.abs(row.amount_cents),amount:(Math.abs(row.amount_cents)/100).toFixed(2),
  paymentMethod:employee?'Cash Float':row.payment_method,referenceNumber:row.reference_number||'',vehicleId:detail?.vehicle_id??null,vehiclePlate:detail?.vehicle_plate||'',odometerKm:detail?.odometer_km??null,companyName:detail?.company_name||'',tinNumber:detail?.tin_number||'',remarks:detail?.remarks||'',
  hasReceipt:Boolean(employee?row.proof_storage_key:row.receipt_storage_key),hasPaymentProof:Boolean(row.payment_proof_storage_key),hasProof:Boolean((employee?row.proof_storage_key:row.receipt_storage_key)||row.payment_proof_storage_key),paymentProofUrl:`/api/expenses/${key}/payment-proof`,receiptUrl:`/api/expenses/${key}/receipt`,cashPayment:employee||row.payment_method==='Cash'}
}
const snapshot=(state,record)=>({source:state.row,details:state.detail,record})
const revision=state=>digest({source:state.row,details:state.detail,amountRevision:state.amountRevision,correctionRevision:state.correctionRevision})
function pendingRequest(db,key){return db.prepare("SELECT id FROM expense_correction_requests WHERE record_key=? AND status='pending'").get(key)}
function history(db,key){return db.prepare('SELECT * FROM admin_expense_corrections WHERE record_key=? ORDER BY id DESC').all(key).map(row=>({id:row.id,reason:row.reason,actorName:row.actor_name,createdAt:row.created_at,before:JSON.parse(row.before_json).record,after:JSON.parse(row.after_json).record}))}

export function readAdminExpenseCorrection(db,account,key){
 requireAdmin(db,account)
 const current=source(db,key),record=view(db,key,current),vehicles=expenseVehicles(db)
 if(record.vehicleId&&!vehicles.some(vehicle=>vehicle.id===record.vehicleId))vehicles.push({id:record.vehicleId,vehicleCode:record.vehiclePlate,registrationNumber:record.vehiclePlate,historical:true})
 return {record,revision:revision(current),history:history(db,key),vehicles,pendingRequestId:pendingRequest(db,key)?.id||null}
}
export const getAdminExpenseCorrection=readAdminExpenseCorrection

// Photo-only editing is also available to Operations Admin. Do not widen the
// full-administrator permission required for financial/document corrections.
export function canEditExpensePhotos(db,account){
 if(isFullAdministrator(db,account))return true
 if(account?.role!=='operations_admin'||!Number.isSafeInteger(Number(account.id)))return false
 return Boolean(db.prepare(`SELECT 1 FROM auth_accounts a JOIN employees e ON e.id=a.employee_id
  WHERE a.id=? AND a.is_active=1 AND e.employment_status='active'
  AND COALESCE(NULLIF(a.system_role,''),a.role)='operations_admin'`).get(Number(account.id)))
}
const requirePhotoAdmin=(db,account)=>{if(!canEditExpensePhotos(db,account))throw fail('EXPENSE_PHOTO_ACCESS',403)}
const photoPrefix=(employee,slot)=>slot==='paymentProof'?'payment_proof':employee?'proof':'receipt'
function photoHistory(db,key){
 return db.prepare('SELECT * FROM admin_expense_corrections WHERE record_key=? ORDER BY id DESC').all(key).flatMap(row=>{
  const before=JSON.parse(row.before_json),after=JSON.parse(row.after_json),employee=key.startsWith('employee-')
  const slots=['proof','paymentProof'].filter(slot=>before.source[photoPrefix(employee,slot)+'_storage_key']!==after.source[photoPrefix(employee,slot)+'_storage_key'])
  if(!slots.length)return []
  return [{id:row.id,reason:row.reason,actorName:row.actor_name,createdAt:row.created_at,slots,
   ...Object.fromEntries([['before',before],['after',after]].map(([side,state])=>[side,Object.fromEntries(['proof','paymentProof'].map(slot=>[slot,state.source[photoPrefix(employee,slot)+'_storage_key']?`/api/expenses/${key}/photos/history/${row.id}/${side}/${slot}`:null]))]))}]
 })
}
export function readExpensePhotos(db,account,key){
 requirePhotoAdmin(db,account)
 const state=source(db,key)
 return {record:view(db,key,state),revision:revision(state),pendingRequestId:pendingRequest(db,key)?.id||null,history:photoHistory(db,key)}
}
export function expensePhotoHistoryFile(db,account,key,id,side,slot){
 requirePhotoAdmin(db,account)
 if(!/^(employee|admin)-[1-9]\d*$/.test(key)||!['before','after'].includes(side)||!['proof','paymentProof'].includes(slot))throw fail('DOCUMENT_CORRECTION_NOT_FOUND',404)
 const row=db.prepare('SELECT before_json,after_json FROM admin_expense_corrections WHERE record_key=? AND id=?').get(key,Number(id))
 if(!row)throw fail('DOCUMENT_CORRECTION_NOT_FOUND',404)
 const original=JSON.parse(row[side+'_json']).source,prefix=photoPrefix(key.startsWith('employee-'),slot)
 return original[prefix+'_storage_key']?{storageKey:original[prefix+'_storage_key'],contentType:original[prefix+'_content_type']}:null
}
export function correctExpensePhotos(db,account,key,payload={},options={}){
 requirePhotoAdmin(db,account)
 const {changes,requestKey,revision:reviewed}=payload,reason=String(payload.reason??'').trim()
 if(payload.confirmed!==true||!reason||reason.length>500||typeof requestKey!=='string'||!/^[-A-Za-z0-9._:]{8,100}$/.test(requestKey)||!changes||Array.isArray(changes)||typeof changes!=='object'||!Object.keys(changes).length||Object.keys(changes).some(slot=>!['proof','paymentProof'].includes(slot)||changes[slot]!==null&&(typeof changes[slot]!=='object'||Array.isArray(changes[slot]))))throw fail('DOCUMENT_CORRECTION_FIELDS')
 if(typeof reviewed!=='string'||!/^[a-f0-9]{64}$/.test(reviewed))throw fail('DOCUMENT_CORRECTION_STALE',409)
 const fingerprint=digest({kind:'expense-photos',revision:reviewed,changes,reason,confirmed:true})
 let files=[]
 try{return withImmediateTransaction(db,()=>{
  requirePhotoAdmin(db,account)
  const replay=db.prepare('SELECT * FROM admin_expense_corrections WHERE record_key=? AND request_key=?').get(key,requestKey)
  if(replay){
   if(replay.account_id!==Number(account.id)||replay.request_fingerprint!==fingerprint)throw fail('DOCUMENT_CORRECTION_RETRY',409)
   return {correctionId:replay.id,replayed:true}
  }
  const state=source(db,key),before=view(db,key,state)
  if(revision(state)!==reviewed)throw fail('DOCUMENT_CORRECTION_STALE',409)
  if(pendingRequest(db,key))throw fail('DOCUMENT_CORRECTION_PENDING',409)
  const present=slot=>Object.hasOwn(changes,slot)?changes[slot]!==null:Boolean(state.row[photoPrefix(state.employee,slot)+'_storage_key'])
  if(!present('proof')&&!present('paymentProof'))throw fail('EXPENSE_PHOTO_REQUIRED')
  const slots=Object.keys(changes).filter(slot=>changes[slot]!==null||state.row[photoPrefix(state.employee,slot)+'_storage_key'])
  if(!slots.length)throw fail('DOCUMENT_CORRECTION_NO_CHANGE')
  files=saveProofs(changes,options.uploadsRoot)
  for(const slot of slots){
   const file=files[slot==='proof'?0:1],prefix=photoPrefix(state.employee,slot)
   db.prepare(`UPDATE ${state.table} SET ${prefix}_storage_key=?,${prefix}_original_name=?,${prefix}_content_type=?,${prefix}_size_bytes=? WHERE id=?`).run(file.storageKey||null,file.originalName||null,file.contentType||null,file.sizeBytes||null,state.row.id)
  }
  const afterState=source(db,key),after=view(db,key,afterState),when=new Date().toISOString()
  const actor=db.prepare('SELECT a.username,e.name FROM auth_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.id=?').get(Number(account.id))
  const result=db.prepare('INSERT INTO admin_expense_corrections(record_key,request_key,request_fingerprint,reason,account_id,actor_name,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(key,requestKey,fingerprint,reason,Number(account.id),actor.name||actor.username,JSON.stringify(snapshot(state,before)),JSON.stringify(snapshot(afterState,after)),when)
  // Old files stay immutable and can be read through the audited history route.
  return {correctionId:Number(result.lastInsertRowid),replayed:false}
 })}catch(error){removeImages(files);throw error}
}

function amountCents(value){
 const text=String(value??'').trim()
 if(!/^\d+(?:\.\d{1,2})?$/.test(text)||Number(text)<=0||Number(text)>1000000)throw fail('DOCUMENT_CORRECTION_FIELDS')
 return Math.round(Number(text)*100)
}
function normalizedDetails(db,current,changes){
 const next={...current,...changes}
 if(!categories.includes(next.category))throw fail('DOCUMENT_CORRECTION_FIELDS')
 const description=String(next.description??'').trim(),companyName=String(next.companyName??'').trim(),referenceNumber=String(next.referenceNumber??'').trim(),tinNumber=String(next.tinNumber??'').trim(),remarks=String(next.remarks??'').trim()
 if(!companyName||!referenceNumber||companyName.length>250||referenceNumber.length>150||tinNumber.length>100||remarks.length>2000||description.length>2000)throw fail('DOCUMENT_CORRECTION_FIELDS')
 const vehicleId=next.vehicleId==null||String(next.vehicleId).trim()===''?null:Number(next.vehicleId)
 if(vehicleId!==null&&(!Number.isSafeInteger(vehicleId)||vehicleId<=0))throw fail('DOCUMENT_CORRECTION_FIELDS')
 let vehiclePlate=current.vehiclePlate
 if(vehicleId!==current.vehicleId){
  const vehicle=vehicleId===null?null:expenseVehicles(db).find(item=>item.id===vehicleId)
  if(vehicleId!==null&&!vehicle)throw fail('DOCUMENT_CORRECTION_FIELDS')
  vehiclePlate=vehicle?.registrationNumber||vehicle?.vehicleCode||''
 }
 const odometerKm=next.odometerKm==null||String(next.odometerKm).trim()===''?null:Number(next.odometerKm)
 if(odometerKm!==null&&(!Number.isFinite(odometerKm)||odometerKm<0||odometerKm>10000000))throw fail('DOCUMENT_CORRECTION_FIELDS')
 if(next.category!=='Other'&&(vehicleId===null||odometerKm===null))throw fail('DOCUMENT_CORRECTION_FIELDS')
 return {category:next.category,description:next.category==='Other'?(description||'Other'):next.category,vehicleId,vehiclePlate,odometerKm,companyName,referenceNumber,tinNumber,remarks}
}

export function correctAdminExpense(db,account,key,payload={}){
 requireAdmin(db,account)
 const reason=String(payload.reason??'').trim(),requestKey=String(payload.requestKey??''),changes=payload.changes
 if(payload.confirmed!==true||!reason||reason.length>500||!/^[-A-Za-z0-9._:]{8,100}$/.test(requestKey)||!changes||Array.isArray(changes)||typeof changes!=='object'||!Object.keys(changes).length||Object.keys(changes).some(field=>!editable.has(field)))throw fail('DOCUMENT_CORRECTION_FIELDS')
 if(typeof payload.revision!=='string'||!/^[a-f0-9]{64}$/.test(payload.revision))throw fail('DOCUMENT_CORRECTION_STALE',409)
 const fingerprint=digest({revision:payload.revision,reason,changes,confirmed:payload.confirmed,confirmedCashPayment:payload.confirmedCashPayment===true})
 return withImmediateTransaction(db,()=>{
  requireAdmin(db,account)
  const replay=db.prepare('SELECT * FROM admin_expense_corrections WHERE record_key=? AND request_key=?').get(key,requestKey)
  if(replay){
   if(replay.account_id!==Number(account.id)||replay.request_fingerprint!==fingerprint)throw fail('DOCUMENT_CORRECTION_RETRY',409)
   return {record:JSON.parse(replay.after_json).record,correctionId:replay.id,replayed:true}
  }
  const state=source(db,key),before=view(db,key,state)
  if(revision(state)!==payload.revision)throw fail('DOCUMENT_CORRECTION_STALE',409)
  if(pendingRequest(db,key))throw fail('DOCUMENT_CORRECTION_PENDING',409)
  const nextAmount=Object.hasOwn(changes,'amount')?amountCents(changes.amount):before.amountCents
  const amountChanged=nextAmount!==before.amountCents
  if(amountChanged&&before.cashPayment&&payload.confirmedCashPayment!==true)throw fail('DOCUMENT_CORRECTION_CASH_CONFIRM')
  const detailChanged=Object.keys(changes).some(field=>field!=='amount')
  const details=detailChanged?normalizedDetails(db,before,changes):null
  if(!amountChanged&&(!details||Object.keys(details).every(field=>details[field]===before[field])))throw fail('DOCUMENT_CORRECTION_NO_CHANGE')
  const when=new Date().toISOString(),actor=db.prepare('SELECT a.username,e.name FROM auth_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.id=?').get(Number(account.id)),actorName=actor?.name||actor?.username||'Administrator'
  if(amountChanged)db.prepare(`UPDATE ${state.table} SET amount_cents=? WHERE id=?`).run(state.employee?-nextAmount:nextAmount,state.row.id)
  if(details){
   db.prepare(`UPDATE ${state.table} SET description=?,reference_number=?${state.employee?'':',category=?'} WHERE id=?`).run(...(state.employee?[details.description,details.referenceNumber,state.row.id]:[details.description,details.referenceNumber,details.category,state.row.id]))
   const columns=['category','vehicle_id','vehicle_plate','odometer_km','company_name','tin_number','remarks'],values=[details.category,details.vehicleId,details.vehiclePlate||null,details.odometerKm,details.companyName,details.tinNumber||null,details.remarks||null]
   if(state.detail)db.prepare(`UPDATE expense_details SET ${columns.map(column=>column+'=?').join(',')} WHERE id=?`).run(...values,state.detail.id)
   else db.prepare(`INSERT INTO expense_details(employee_transaction_id,admin_expense_id,${columns.join(',')}) VALUES(?,?,?,?,?,?,?,?,?)`).run(state.employee?state.row.id:null,state.employee?null:state.row.id,...values)
  }
  if(amountChanged)db.prepare('INSERT INTO expense_amount_corrections(record_key,old_amount_cents,new_amount_cents,reason,account_id,actor_name,created_at) VALUES(?,?,?,?,?,?,?)').run(key,before.amountCents,nextAmount,reason,Number(account.id),actorName,when)
  const afterState=source(db,key),after=view(db,key,afterState)
  const result=db.prepare('INSERT INTO admin_expense_corrections(record_key,request_key,request_fingerprint,reason,account_id,actor_name,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(key,requestKey,fingerprint,reason,Number(account.id),actorName,JSON.stringify(snapshot(state,before)),JSON.stringify(snapshot(afterState,after)),when)
  if(amountChanged&&state.employee)refreshAlert(db,state.row.employee_id,when)
  return {...readAdminExpenseCorrection(db,account,key),correctionId:Number(result.lastInsertRowid),replayed:false}
 })
}
