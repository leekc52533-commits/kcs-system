import {exportReceiptImage} from './exportReceiptImage.mjs'
import {orderedExportColumns} from '../shared/exportColumnOrder.js'
import {formatWorkbook} from '../shared/workbookPresentation.js'
import {allocateDocumentNumber,documentNumberMap,documentNumber} from './documentNumbers.mjs'
import {expenseServiceDate} from '../shared/cashCalendar.js'
import {cashDay,employeeSpending} from './cashFloatOverview.mjs'
import {applyArchiveColumns} from '../shared/archiveColumns.mjs'
import {normalizeExpenseDetails,saveExpenseDetails,expenseVehicles} from './expenseDetails.mjs'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import {db as defaultDb} from './database.mjs'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {kuchingDate} from '../shared/kuchingTime.js'

const fail=(message,code='INVALID_CASH_FLOAT',statusCode=400)=>{const error=new Error(message);error.code=code;error.statusCode=statusCode;return error}
const nowKuching=(input=new Date())=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuching',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(input)).map(part=>[part.type,part.value]));return`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}+08:00`}
const cents=(value,label='Amount')=>{const amount=Number(value);if(!Number.isFinite(amount)||amount<0||amount>1000000)throw fail(`${label} must be between RM0 and RM1,000,000.`);return Math.round(amount*100)}
const positiveCents=(value,label='Amount')=>{const amount=cents(value,label);if(!amount)throw fail(`${label} must be more than RM0.`);return amount}
const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?String(value):kuchingDate()
const accountRow=(database,employeeId)=>database.prepare(`SELECT a.employee_id employeeId,e.employee_code employeeCode,e.name employeeName,a.target_float_cents targetFloatCents,a.low_balance_threshold_cents lowBalanceThresholdCents,a.is_active isActive,
  COALESCE((SELECT SUM(t.amount_cents) FROM cash_float_transactions t WHERE t.employee_id=a.employee_id),0) balanceCents
  FROM cash_float_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.employee_id=?`).get(Number(employeeId))

function serializeAccount(row,database,date=kuchingDate()){
  if(!row)return null
  const today=database.prepare(`SELECT COALESCE(SUM(CASE WHEN transaction_type='top_up' THEN amount_cents ELSE 0 END),0) topUpCents,
    COALESCE(-SUM(CASE WHEN transaction_type='cash_purchase' THEN amount_cents ELSE 0 END),0) purchaseCents,
    COALESCE(-SUM(CASE WHEN transaction_type='expense' THEN amount_cents ELSE 0 END),0) expenseCents
    FROM cash_float_transactions WHERE employee_id=? AND service_date=?`).get(row.employeeId,date)
  const balance=Number(row.balanceCents),target=Number(row.targetFloatCents),threshold=Number(row.lowBalanceThresholdCents)
  return{employeeId:Number(row.employeeId),employeeCode:row.employeeCode,employeeName:row.employeeName,targetFloatCents:target,lowBalanceThresholdCents:threshold,balanceCents:balance,suggestedTopUpCents:Math.max(0,target-balance),lowBalance:Boolean(row.isActive)&&balance<=threshold,isActive:Boolean(row.isActive),today:{topUpCents:Number(today.topUpCents),purchaseCents:Number(today.purchaseCents),expenseCents:Number(today.expenseCents)}}
}

export function refreshAlert(database,employeeId,when=nowKuching()){
  const row=accountRow(database,employeeId)
  if(!row)return null
  const low=Boolean(row.isActive)&&Number(row.balanceCents)<=Number(row.lowBalanceThresholdCents),active=database.prepare("SELECT id FROM cash_float_alerts WHERE employee_id=? AND status='active'").get(Number(employeeId))
  if(low&&!active){const result=database.prepare(`INSERT INTO cash_float_alerts(employee_id,balance_cents,threshold_cents,target_float_cents,status,triggered_at,last_checked_at) VALUES(?,?,?,?,'active',?,?)`).run(employeeId,row.balanceCents,row.lowBalanceThresholdCents,row.targetFloatCents,when,when);return Number(result.lastInsertRowid)}
  if(low&&active){database.prepare('UPDATE cash_float_alerts SET balance_cents=?,threshold_cents=?,target_float_cents=?,last_checked_at=? WHERE id=?').run(row.balanceCents,row.lowBalanceThresholdCents,row.targetFloatCents,when,active.id);return Number(active.id)}
  if(!low&&active)database.prepare("UPDATE cash_float_alerts SET status='resolved',resolved_at=?,last_checked_at=? WHERE id=?").run(when,when,active.id)
  return null
}

const image=photo=>{if(!photo)return null;const match=/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(photo.dataUrl||''));if(!match)throw fail('A valid JPEG, PNG or WebP proof is required.','INVALID_PHOTO');const bytes=Buffer.from(match[2],'base64');if(!bytes.length||bytes.length>8*1024*1024)throw fail('Proof image must be no larger than 8 MB.','INVALID_PHOTO');const type=match[1],valid=type==='image/jpeg'&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff||type==='image/png'&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||type==='image/webp'&&bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';if(!valid)throw fail('Proof content does not match its file type.','INVALID_PHOTO');return{bytes,type,extension:type.split('/')[1].replace('jpeg','jpg'),originalName:String(photo.name||'proof')}}
function saveImage(photo,uploadsRoot){const file=image(photo);if(!file)return{};if(!uploadsRoot)throw fail('Secure upload storage is unavailable.','UPLOAD_UNAVAILABLE',500);const folder=path.resolve(uploadsRoot,'cash-float-proofs'),name=`${crypto.randomUUID()}.${file.extension}`,absolute=path.resolve(folder,name);if(!absolute.startsWith(folder+path.sep))throw fail('Invalid upload path.','INVALID_PHOTO');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(absolute,file.bytes,{flag:'wx'});return{absolute,storageKey:`cash-float-proofs/${name}`,originalName:file.originalName,contentType:file.type,sizeBytes:file.bytes.length}}

export function removeImages(files){for(const file of files)if(file.absolute&&fs.existsSync(file.absolute))fs.unlinkSync(file.absolute)}
export function saveProofs(payload,uploadsRoot){
  // Validate both before creating files; clean up if the second write fails.
  image(payload.proof);image(payload.paymentProof)
  const files=[]
  try{files.push(saveImage(payload.proof,uploadsRoot));files.push(saveImage(payload.paymentProof,uploadsRoot));return files}
  catch(error){removeImages(files);throw error}
}

export function listCashFloatAccounts(filters={},database=defaultDb){
  const date=validDate(filters.date),rows=database.prepare(`SELECT e.id employeeId,e.employee_code employeeCode,e.name employeeName,a.target_float_cents targetFloatCents,a.low_balance_threshold_cents lowBalanceThresholdCents,COALESCE(a.is_active,0) isActive,
    COALESCE((SELECT SUM(t.amount_cents) FROM cash_float_transactions t WHERE t.employee_id=e.id),0) balanceCents
    FROM cash_float_members m JOIN employees e ON e.id=m.employee_id LEFT JOIN cash_float_accounts a ON a.employee_id=e.id
    WHERE m.is_selected=1 AND e.is_active=1 AND e.employment_status='active'
    ORDER BY CASE WHEN lower(COALESCE(e.job_role,''))='driver' THEN 0 ELSE 1 END,e.name`).all()
  return{date,spending:employeeSpending(database,validDate(filters.from||date),validDate(filters.to||date)),vehicles:expenseVehicles(database),items:rows.map(row=>row.targetFloatCents==null?{employeeId:Number(row.employeeId),employeeCode:row.employeeCode,employeeName:row.employeeName,configured:false}: {...serializeAccount(row,database,date),day:cashDay(database,row.employeeId,date),configured:true})}
}

export function listCashFloatEmployees(database=defaultDb){return{items:database.prepare(`SELECT e.id employeeId,e.employee_code employeeCode,e.name employeeName,e.job_role jobRole,
  CASE WHEN m.is_selected=1 THEN 1 ELSE 0 END selected,CASE WHEN a.employee_id IS NULL THEN 0 ELSE 1 END configured,
  COALESCE((SELECT SUM(t.amount_cents) FROM cash_float_transactions t WHERE t.employee_id=e.id),0) balanceCents
  FROM employees e LEFT JOIN cash_float_members m ON m.employee_id=e.id LEFT JOIN cash_float_accounts a ON a.employee_id=e.id
  WHERE e.is_active=1 AND e.employment_status='active'
  ORDER BY CASE WHEN lower(COALESCE(e.job_role,''))='driver' THEN 0 WHEN lower(COALESCE(e.job_role,'')) IN ('crew','assistant') THEN 1 ELSE 2 END,e.name`).all().map(item=>({...item,employeeId:Number(item.employeeId),selected:Boolean(item.selected),configured:Boolean(item.configured),balanceCents:Number(item.balanceCents)}))}}

export function setCashFloatEmployees(employeeIds=[],context={},database=defaultDb){
  if(!Array.isArray(employeeIds))throw fail('Employee selection must be a list.')
  const selected=[...new Set(employeeIds.map(Number).filter(Number.isInteger).filter(id=>id>0))],when=nowKuching(context.now),actorId=Number(context.employeeId)||null
  const valid=selected.length?database.prepare(`SELECT id FROM employees WHERE is_active=1 AND employment_status='active' AND id IN (${selected.map(()=>'?').join(',')})`).all(...selected).map(item=>Number(item.id)):[]
  if(valid.length!==selected.length)throw fail('One or more selected employees are not active.','INVALID_EMPLOYEE')
  return withImmediateTransaction(database,()=>{
    database.prepare('UPDATE cash_float_members SET is_selected=0,updated_by_employee_id=?,updated_at=? WHERE is_selected=1').run(actorId,when)
    const save=database.prepare(`INSERT INTO cash_float_members(employee_id,is_selected,updated_by_employee_id,updated_at) VALUES(?,1,?,?) ON CONFLICT(employee_id) DO UPDATE SET is_selected=1,updated_by_employee_id=excluded.updated_by_employee_id,updated_at=excluded.updated_at`)
    for(const employeeId of selected)save.run(employeeId,actorId,when)
    database.prepare('UPDATE cash_float_accounts SET is_active=CASE WHEN employee_id IN (SELECT employee_id FROM cash_float_members WHERE is_selected=1) THEN 1 ELSE 0 END,updated_at=?').run(when)
    database.prepare(`UPDATE cash_float_alerts SET status='resolved',resolved_at=?,last_checked_at=? WHERE status='active' AND employee_id NOT IN (SELECT employee_id FROM cash_float_members WHERE is_selected=1)`).run(when,when)
    for(const employeeId of selected)if(accountRow(database,employeeId))refreshAlert(database,employeeId,when)
    return listCashFloatEmployees(database)
  })
}

export function configureCashFloat(employeeId,payload={},context={},database=defaultDb){
  const employee=database.prepare("SELECT id,name FROM employees WHERE id=? AND is_active=1 AND employment_status='active'").get(Number(employeeId));if(!employee)throw fail('Active employee not found.','NOT_FOUND',404)
  const target=positiveCents(payload.targetFloat,'Target Float'),threshold=cents(payload.lowBalanceThreshold,'Low Balance Alert');if(threshold>=target)throw fail('Low Balance Alert must be lower than Target Float.')
  const existing=accountRow(database,employeeId),opening=existing?null:cents(payload.currentBalance,'Current Balance'),when=nowKuching(context.now),actorId=Number(context.employeeId)||null,actorName=String(context.employeeName||'Office')
  return withImmediateTransaction(database,()=>{database.prepare(`INSERT INTO cash_float_members(employee_id,is_selected,updated_by_employee_id,updated_at) VALUES(?,1,?,?) ON CONFLICT(employee_id) DO UPDATE SET is_selected=1,updated_by_employee_id=excluded.updated_by_employee_id,updated_at=excluded.updated_at`).run(employeeId,actorId,when);database.prepare(`INSERT INTO cash_float_accounts(employee_id,target_float_cents,low_balance_threshold_cents,is_active,updated_by_employee_id,updated_at) VALUES(?,?,?,1,?,?) ON CONFLICT(employee_id) DO UPDATE SET target_float_cents=excluded.target_float_cents,low_balance_threshold_cents=excluded.low_balance_threshold_cents,is_active=1,updated_by_employee_id=excluded.updated_by_employee_id,updated_at=excluded.updated_at`).run(employeeId,target,threshold,actorId,when);if(opening>0)database.prepare(`INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,payment_channel,description,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,'opening_balance',?,?,'Adjustment','Opening balance when Cash Float was activated',?,?,?)`).run(employeeId,opening,validDate(payload.serviceDate),actorId,actorName,when);refreshAlert(database,employeeId,when);return serializeAccount(accountRow(database,employeeId),database)})
}

function addTransaction(employeeId,type,signedAmount,payload,context,database,uploadsRoot){
  const account=accountRow(database,employeeId);if(!account||!account.isActive)throw fail('Cash Float must be configured for this employee first.','CASH_FLOAT_NOT_CONFIGURED',409)
  const [proof,paymentProof]=saveProofs(type==='expense'?payload:{proof:payload.proof},uploadsRoot),when=nowKuching(context.now),actorId=Number(context.employeeId)||null,actorName=String(context.employeeName||'Office'),description=String(payload.description||'').trim(),reference=String(payload.referenceNumber||'').trim()||null
  try{return withImmediateTransaction(database,()=>{const result=database.prepare(`INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,payment_channel,description,reference_number,proof_storage_key,proof_original_name,proof_content_type,proof_size_bytes,payment_proof_storage_key,payment_proof_original_name,payment_proof_content_type,payment_proof_size_bytes,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(employeeId,type,signedAmount,validDate(payload.serviceDate),payload.paymentChannel||'System',description||null,reference,proof.storageKey||null,proof.originalName||null,proof.contentType||null,proof.sizeBytes||null,paymentProof.storageKey||null,paymentProof.originalName||null,paymentProof.contentType||null,paymentProof.sizeBytes||null,actorId,actorName,when);if(type==='expense')allocateDocumentNumber(database,'E','employee-'+Number(result.lastInsertRowid),context.now||new Date());if(type==='expense')saveExpenseDetails(database,'employee',Number(result.lastInsertRowid),payload.expenseDetails);const alertId=refreshAlert(database,employeeId,when);return{documentNumber:type==='expense'?documentNumber(database,'employee-'+Number(result.lastInsertRowid)):null,transactionId:Number(result.lastInsertRowid),alertId,account:serializeAccount(accountRow(database,employeeId),database)}})}catch(error){removeImages([proof,paymentProof]);throw error}
}

export function addCashFloatTopUp(employeeId,payload={},context={},database=defaultDb,options={}){const channel=String(payload.paymentChannel||'');if(!['Cash','TNG','Bank Transfer'].includes(channel))throw fail('Select Cash, TNG or Bank Transfer.');return addTransaction(employeeId,'top_up',positiveCents(payload.amount),{...payload,paymentChannel:channel},context,database,options.uploadsRoot)}
export function addCashFloatExpense(employeeId,payload={},context={},database=defaultDb,options={}){payload={...payload,serviceDate:expenseServiceDate(payload.serviceDate,{now:context.now||new Date(),allowPast:context.allowPast!==false})};if(!payload.proof&&!payload.paymentProof)throw fail('Upload at least one photo: receipt or payment proof.','EXPENSE_PHOTO_REQUIRED');const details=normalizeExpenseDetails(payload,database);return addTransaction(employeeId,'expense',-positiveCents(payload.amount),{...payload,...details,expenseDetails:details,paymentChannel:'System'},context,database,options.uploadsRoot)}

export const ADMIN_PAYMENT_METHODS=['Cash','Bank Transfer','TNG','Card']
export function addAdminExpense(payload={},context={},database=defaultDb,options={}){
  if(!payload.proof&&!payload.paymentProof)throw fail('Upload at least one photo: receipt or payment proof.','EXPENSE_PHOTO_REQUIRED')
  const details=normalizeExpenseDetails(payload,database),{category,description}=details,paymentMethod=String(payload.paymentMethod||'')
  if(![...EXPENSE_CATEGORIES,'Other'].includes(category))throw fail('Select an Expense category.')
  if(!description)throw fail('Expense description is required.')
  if(!ADMIN_PAYMENT_METHODS.includes(paymentMethod))throw fail('Select Cash, Bank Transfer, TNG or Card.')
  const [receipt,paymentProof]=saveProofs(payload,options.uploadsRoot),when=nowKuching(context.now),actorId=Number(context.employeeId)||null,actorName=String(context.employeeName||'Office'),reference=String(payload.referenceNumber||'').trim()||null
  try{return withImmediateTransaction(database,()=>{const result=database.prepare(`INSERT INTO admin_expense_records(service_date,category,description,amount_cents,payment_method,reference_number,receipt_storage_key,receipt_original_name,receipt_content_type,receipt_size_bytes,payment_proof_storage_key,payment_proof_original_name,payment_proof_content_type,payment_proof_size_bytes,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(validDate(payload.serviceDate),category,description,positiveCents(payload.amount),paymentMethod,reference,receipt.storageKey||null,receipt.originalName||null,receipt.contentType||null,receipt.sizeBytes||null,paymentProof.storageKey||null,paymentProof.originalName||null,paymentProof.contentType||null,paymentProof.sizeBytes||null,actorId,actorName,when);allocateDocumentNumber(database,'E','admin-'+Number(result.lastInsertRowid),context.now||new Date());saveExpenseDetails(database,'admin',Number(result.lastInsertRowid),details);return{recordKey:`admin-${Number(result.lastInsertRowid)}`,documentNumber:documentNumber(database,'admin-'+Number(result.lastInsertRowid)),amountCents:positiveCents(payload.amount)}})}catch(error){removeImages([receipt,paymentProof]);throw error}
}

export function recordCashPurchase(purchaseBill,database=defaultDb,{now=new Date()}={}){
  if(String(purchaseBill.paymentMethod)!=='Cash')return null
  const account=accountRow(database,purchaseBill.driverEmployeeId);if(!account||!account.isActive)return null
  const existing=database.prepare('SELECT id FROM cash_float_transactions WHERE purchase_bill_id=?').get(Number(purchaseBill.id));if(existing)return Number(existing.id)
  const when=nowKuching(now),result=database.prepare(`INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,purchase_bill_id,payment_channel,description,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,'cash_purchase',?,?,?,?,?,?,?,?)`).run(purchaseBill.driverEmployeeId,-Math.abs(Number(purchaseBill.totalCents)),purchaseBill.serviceDate,purchaseBill.id,'System',`Purchase ${purchaseBill.billNumber}`,purchaseBill.driverEmployeeId,purchaseBill.driverName||'Driver',when);refreshAlert(database,purchaseBill.driverEmployeeId,when);return Number(result.lastInsertRowid)
}

export function mobileCashFloat(employeeId,database=defaultDb){const row=accountRow(database,employeeId);if(!row||!row.isActive)return{configured:false};const account=serializeAccount(row,database),transactions=database.prepare(`SELECT id,transaction_type transactionType,amount_cents amountCents,service_date serviceDate,description,created_at createdAt FROM cash_float_transactions WHERE employee_id=? ORDER BY id DESC LIMIT 8`).all(Number(employeeId)).map(item=>({...item,id:Number(item.id),amountCents:Number(item.amountCents)}));return{configured:true,...account,transactions,vehicles:expenseVehicles(database)}}

export function listCashFloatTransactions(filters={},database=defaultDb){const clauses=['1=1'],params=[],from=String(filters.from||''),to=String(filters.to||'');const employeeId=Number(filters.employeeId);if(employeeId>0){clauses.push('t.employee_id=?');params.push(employeeId)}const items=database.prepare(`SELECT t.id,t.employee_id employeeId,e.name employeeName,t.transaction_type transactionType,t.amount_cents amountCents,t.service_date serviceDate,t.payment_channel paymentChannel,t.description,t.reference_number referenceNumber,COALESCE(t.proof_storage_key,(SELECT p.storage_key FROM purchase_payment_proofs p WHERE p.purchase_bill_id=t.purchase_bill_id LIMIT 1)) proofStorageKey,t.payment_proof_storage_key paymentProofStorageKey,t.created_by_name_snapshot createdBy,t.created_at createdAt,t.voided_at voidedAt,pb.bill_number billNumber FROM cash_float_transactions t JOIN employees e ON e.id=t.employee_id LEFT JOIN purchase_bills pb ON pb.id=t.purchase_bill_id WHERE ${clauses.join(' AND ')} ORDER BY t.service_date DESC,t.id DESC`).all(...params);return applyArchiveColumns('ledger',items.map(item=>({...item,id:Number(item.id),employeeId:Number(item.employeeId),amountCents:Number(item.amountCents),hasProof:Boolean(item.proofStorageKey||item.paymentProofStorageKey),hasReceipt:Boolean(item.proofStorageKey),hasPaymentProof:Boolean(item.paymentProofStorageKey)})),filters)}

export const EXPENSE_CATEGORIES=['Fuel','Services','Repair','Spare Parts','Road Tax','Puspakom','Insurance']

export function listExpenseRecords(filters={},database=defaultDb){
  const known=EXPENSE_CATEGORIES.map(item=>`'${item.replaceAll("'","''")}'`).join(','),clauses=['1=1'],params=[],from=String(filters.from||''),to=String(filters.to||''),category=String(filters.category||''),expenseType=String(filters.expenseType||''),search=String(filters.search||'').trim()


  if(filters.vehicleId!=null){const vehicleId=Number(filters.vehicleId);if(!Number.isSafeInteger(vehicleId)||vehicleId<=0)throw fail('Invalid vehicle.','EXPENSE_DETAILS_INVALID');clauses.push('r.vehicleId=?');params.push(vehicleId)}
  const employeeId=Number(filters.employeeId);if(employeeId>0){clauses.push('r.employeeId=?');params.push(employeeId)}
  if([...EXPENSE_CATEGORIES,'Other'].includes(category)){clauses.push('r.category=?');params.push(category)}
  if(['employee','admin'].includes(expenseType)){clauses.push('r.expenseType=?');params.push(expenseType)}
  if(search){clauses.push("(lower(COALESCE(r.employeeName,'')) LIKE ? OR lower(r.description) LIKE ? OR lower(COALESCE(r.referenceNumber,'')) LIKE ? OR lower(r.createdBy) LIKE ? OR lower(COALESCE(r.vehiclePlate,'')) LIKE ? OR lower(COALESCE(r.companyName,'')) LIKE ? OR lower(COALESCE(r.tinNumber,'')) LIKE ? OR lower(COALESCE(r.remarks,'')) LIKE ?)");const term=`%${search.toLowerCase()}%`;params.push(term,term,term,term,term,term,term,term)}
  const items=database.prepare(`SELECT * FROM (
    SELECT 'employee-'||t.id recordKey,'employee' expenseType,t.id sourceId,t.employee_id employeeId,e.employee_code employeeCode,e.name employeeName,ABS(t.amount_cents) amountCents,t.service_date serviceDate,COALESCE(x.category,CASE WHEN t.description IN (${known}) THEN t.description ELSE 'Other' END) category,t.description,NULL paymentMethod,t.reference_number referenceNumber,t.proof_storage_key proofStorageKey,t.proof_content_type proofContentType,t.payment_proof_storage_key paymentProofStorageKey,t.payment_proof_content_type paymentProofContentType,t.created_by_name_snapshot createdBy,t.created_at createdAt,x.vehicle_id vehicleId,x.vehicle_plate vehiclePlate,x.odometer_km odometerKm,x.company_name companyName,x.tin_number tinNumber,x.remarks
    FROM cash_float_transactions t JOIN employees e ON e.id=t.employee_id LEFT JOIN expense_details x ON x.employee_transaction_id=t.id WHERE t.transaction_type='expense'
    UNION ALL
    SELECT 'admin-'||a.id recordKey,'admin' expenseType,a.id sourceId,NULL employeeId,NULL employeeCode,'Admin / Company' employeeName,a.amount_cents amountCents,a.service_date serviceDate,a.category,a.description,a.payment_method paymentMethod,a.reference_number referenceNumber,a.receipt_storage_key proofStorageKey,a.receipt_content_type proofContentType,a.payment_proof_storage_key paymentProofStorageKey,a.payment_proof_content_type paymentProofContentType,a.created_by_name_snapshot createdBy,a.created_at createdAt,x.vehicle_id vehicleId,x.vehicle_plate vehiclePlate,x.odometer_km odometerKm,x.company_name companyName,x.tin_number tinNumber,x.remarks
    FROM admin_expense_records a LEFT JOIN expense_details x ON x.admin_expense_id=a.id
  ) r WHERE ${clauses.join(' AND ')} ORDER BY r.serviceDate DESC,r.createdAt DESC`).all(...params).map(item=>({...item,sourceId:Number(item.sourceId),employeeId:item.employeeId==null?null:Number(item.employeeId),amountCents:Number(item.amountCents),hasProof:Boolean(item.proofStorageKey||item.paymentProofStorageKey),hasReceipt:Boolean(item.proofStorageKey),hasPaymentProof:Boolean(item.paymentProofStorageKey)}))
  const employees=database.prepare(`SELECT e.id employeeId,e.employee_code employeeCode,e.name employeeName,CASE WHEN a.is_active=1 AND m.is_selected=1 THEN 1 ELSE 0 END configured FROM employees e LEFT JOIN cash_float_accounts a ON a.employee_id=e.id LEFT JOIN cash_float_members m ON m.employee_id=e.id WHERE EXISTS(SELECT 1 FROM cash_float_transactions t WHERE t.employee_id=e.id AND t.transaction_type='expense') OR (e.is_active=1 AND e.employment_status='active' AND m.is_selected=1) ORDER BY e.name`).all().map(item=>({...item,employeeId:Number(item.employeeId),configured:Boolean(item.configured)}))
  const correctionCounts=database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='expense_amount_corrections'").get()?new Map(database.prepare('SELECT record_key,COUNT(*) n FROM expense_amount_corrections GROUP BY record_key').all().map(r=>[r.record_key,r.n])):new Map()
  const adminCorrectionCounts=database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='admin_expense_corrections'").get()?new Map(database.prepare("SELECT record_key,COUNT(*) n,SUM(CASE WHEN json_extract(before_json,'$.record.amountCents')=json_extract(after_json,'$.record.amountCents') THEN 1 ELSE 0 END) metadata_n FROM admin_expense_corrections GROUP BY record_key").all().map(r=>[r.record_key,r])):new Map()
  const numbers=documentNumberMap(database)
  // Admin amount corrections are also in the original amount history; count only metadata-only entries again.
  for(const item of items){const admin=adminCorrectionCounts.get(item.recordKey);item.correctionCount=correctionCounts.get(item.recordKey)||0;item.adminCorrectionCount=admin?.n||0;item.adminMetadataCorrectionCount=admin?.metadata_n||0;item.totalCorrectionCount=item.correctionCount+item.adminMetadataCorrectionCount;item.documentNumber=numbers.get(item.recordKey)||null}
  const table=applyArchiveColumns('expense',items,filters);return{items:table.items,filterOptions:table.filterOptions,employees,vehicles:expenseVehicles(database),totalCents:table.items.reduce((sum,item)=>sum+item.amountCents,0)}
}

export function listCashFloatAlerts(database=defaultDb){return{items:database.prepare(`SELECT a.id,a.employee_id employeeId,e.name employeeName,a.balance_cents balanceCents,a.threshold_cents thresholdCents,a.target_float_cents targetFloatCents,a.triggered_at triggeredAt FROM cash_float_alerts a JOIN employees e ON e.id=a.employee_id JOIN cash_float_members m ON m.employee_id=a.employee_id AND m.is_selected=1 JOIN cash_float_accounts f ON f.employee_id=a.employee_id AND f.is_active=1 WHERE a.status='active' ORDER BY a.triggered_at`).all().map(item=>({...item,id:Number(item.id),employeeId:Number(item.employeeId),balanceCents:Number(item.balanceCents),thresholdCents:Number(item.thresholdCents),targetFloatCents:Number(item.targetFloatCents),suggestedTopUpCents:Math.max(0,Number(item.targetFloatCents)-Number(item.balanceCents))}))}}

export function cashFloatProofFile(transactionId,database=defaultDb){return database.prepare(`SELECT COALESCE(t.proof_storage_key,t.payment_proof_storage_key,p.storage_key) storageKey,CASE WHEN t.proof_storage_key IS NOT NULL THEN t.proof_content_type WHEN t.payment_proof_storage_key IS NOT NULL THEN t.payment_proof_content_type ELSE p.content_type END contentType FROM cash_float_transactions t LEFT JOIN purchase_payment_proofs p ON p.purchase_bill_id=t.purchase_bill_id WHERE t.id=? AND COALESCE(t.proof_storage_key,t.payment_proof_storage_key,p.storage_key) IS NOT NULL`).get(Number(transactionId))||null}
export function expenseReceiptFile(recordKey,database=defaultDb,kind='receipt'){
  const match=/^(employee|admin)-(\d+)$/.exec(String(recordKey||''));if(!match||!['receipt','payment-proof'].includes(kind))return null
  const employee=match[1]==='employee',table=employee?'cash_float_transactions':'admin_expense_records',prefix=kind==='payment-proof'?'payment_proof':employee?'proof':'receipt'
  return database.prepare(`SELECT ${prefix}_storage_key storageKey,${prefix}_content_type contentType FROM ${table} WHERE id=? AND ${prefix}_storage_key IS NOT NULL ${employee?"AND transaction_type='expense'":''}`).get(Number(match[2]))||null
}

export async function cashFloatWorkbook(filters={},database=defaultDb){if(filters.from||filters.to){const from=expenseServiceDate(filters.from),to=expenseServiceDate(filters.to);if(from>to)throw fail('Invalid date range.','CASH_DATE_INVALID');}const transactions=listCashFloatTransactions(filters,database).items,workbook=new ExcelJS.Workbook();workbook.creator='KCS Dispatch System';const ledger=workbook.addWorksheet('Cash Float Ledger');ledger.columns=[{header:'Date',key:'date',width:12},{header:'Employee',key:'employee',width:26},{header:'Type',key:'type',width:18},{header:'Amount',key:'amount',width:14},{header:'Channel',key:'channel',width:16},{header:'PO No.',key:'bill',width:20},{header:'Description',key:'description',width:35},{header:'Reference',key:'reference',width:20},{header:'Entered By',key:'createdBy',width:24},{header:'Time',key:'time',width:22},{header:'Proof',key:'proof',width:20}];ledger.columns=orderedExportColumns(ledger.columns.map(c=>({header:c.header,key:c.key,width:c.width})),filters.order||['date','employee','type','amount','channel','bill','description','createdBy','time','proof'],{serviceDateLabel:'date',employeeName:'employee',transactionTypeLabel:'type',amountLabel:'amount',paymentChannel:'channel',ledgerReference:'bill',createdAtLabel:'time',receiptLabel:'proof'});transactions.forEach(item=>ledger.addRow({date:item.serviceDate,employee:item.employeeName,type:item.transactionType,amount:item.amountCents/100,channel:item.paymentChannel||'',bill:item.billNumber||item.referenceNumber||'',description:item.description||'',reference:item.referenceNumber||'',createdBy:item.createdBy,time:item.createdAt,proof:item.hasProof?'Uploaded':'Missing'}));for(const sheet of [ledger]){sheet.autoFilter={from:'A1',to:{row:Math.max(1,sheet.rowCount),column:sheet.columnCount}};sheet.views=[{state:'frozen',ySplit:1}];sheet.getRow(1).eachCell(cell=>{cell.font={bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176B5B'}}})}for(let row=2;row<=ledger.rowCount;row++)ledger.getRow(row).getCell('amount').numFmt='"RM" #,##0.00' ;return Buffer.from(await formatWorkbook(workbook).xlsx.writeBuffer())}

export async function expenseRecordsWorkbook(filters={},database=defaultDb,{uploadsRoot,requestId}={}){
  const started=performance.now(),log=(phase,extra={})=>console.info(JSON.stringify({event:'expense_export_phase',requestId,phase,durationMs:Math.round(performance.now()-started),...extra}))
  const data=listExpenseRecords(filters,database),workbook=new ExcelJS.Workbook();workbook.creator='KCS Dispatch System'
  log('query_done',{records:data.items.length});let originalBytes=0,embeddedBytes=0,photoCount=0,fallbackCount=0
  const records=workbook.addWorksheet('Expense Records');records.columns=[{header:'Date',key:'date',width:12},{header:'Type',key:'type',width:16},{header:'Employee ID',key:'code',width:15},{header:'Employee / Admin',key:'employee',width:27},{header:'Category',key:'category',width:18},{header:'Description',key:'description',width:35},{header:'Amount',key:'amount',width:15},{header:'Payment Method',key:'paymentMethod',width:18},{header:'Reference',key:'reference',width:20},{header:'Entered By',key:'createdBy',width:24},{header:'Entered Time',key:'createdAt',width:22},{header:'Receipt',key:'receipt',width:15},{header:'Payment Proof',key:'paymentProof',width:20},{header:'Vehicle',key:'vehiclePlate',width:18},{header:'Odometer (km)',key:'odometerKm',width:18},{header:'Company Name',key:'companyName',width:30},{header:'TIN',key:'tinNumber',width:22},{header:'Remarks',key:'remarks',width:40},{header:'Expense No.',key:'expenseNumber',width:22},{header:'Correction history',key:'correctionStatus',width:25}]
  records.columns=orderedExportColumns(records.columns.map(c=>({header:c.header,key:c.key,width:c.width})),filters.order||['expenseNumber','serviceDateLabel','expenseTypeLabel','employeeName','category','description','amountLabel','correctionStatus','paymentMethod','referenceNumber','vehiclePlate','odometerKm','companyName','tinNumber','remarks','createdBy','createdAtLabel','receiptLabel','paymentProofLabel'],{serviceDateLabel:'date',expenseTypeLabel:'type',employeeName:'employee',amountLabel:'amount',referenceNumber:'reference',createdAtLabel:'createdAt',receiptLabel:'receipt',paymentProofLabel:'paymentProof'})
  for(const item of data.items)records.addRow({expenseNumber:item.documentNumber||`EXP-${item.expenseType==='employee'?'E':'A'}-${String(item.sourceId).padStart(6,'0')}`,correctionStatus:item.totalCorrectionCount?`Corrected (${item.totalCorrectionCount})`:'Unchanged',vehiclePlate:item.vehiclePlate,odometerKm:item.odometerKm,companyName:item.companyName,tinNumber:item.tinNumber,remarks:item.remarks,date:item.serviceDate,type:item.expenseType==='admin'?'Admin Expense':'Employee Expense',code:item.employeeCode||'',employee:item.employeeName,category:item.category,description:item.description||'',amount:item.amountCents/100,paymentMethod:item.paymentMethod||'',reference:item.referenceNumber||'',createdBy:item.createdBy||'',createdAt:item.createdAt,receipt:item.hasReceipt?'Receipt attached':'',paymentProof:item.hasPaymentProof?'Payment proof attached':''})
  records.addRow({description:'TOTAL',amount:data.totalCents/100});records.getRow(records.rowCount).font={bold:true}
  records.autoFilter={from:'A1',to:{row:Math.max(1,records.rowCount-1),column:records.columnCount}};records.views=[{state:'frozen',ySplit:1}];records.getRow(1).eachCell(cell=>{cell.font={bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176B5B'}}});for(let row=2;row<=records.rowCount;row++){records.getRow(row).getCell('date').numFmt='dd-mm-yy';records.getRow(row).getCell('amount').numFmt='"RM" #,##0.00'}
  const photos=workbook.addWorksheet('Receipt Photos');photos.columns=[{header:'Date',key:'date',width:12},{header:'Employee',key:'employee',width:27},{header:'Receipt / Payment Photo',key:'photo',width:58},{header:'Expense No.',key:'expenseNumber',width:22},{header:'Evidence Type',key:'kind',width:22}];photos.getRow(1).eachCell(cell=>{cell.font={bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF176B5B'}}});photos.views=[{state:'frozen',ySplit:1}]
  const root=path.resolve(uploadsRoot||'')
  for(const item of data.items)for(const proof of [
    {key:item.proofStorageKey,type:item.proofContentType,label:'Receipt'},
    {key:item.paymentProofStorageKey,type:item.paymentProofContentType,label:'Payment proof'},
  ]){
    if(!proof.key)continue
    const absolute=path.resolve(root,proof.key)
    if(!absolute.startsWith(root+path.sep)||!fs.existsSync(absolute))continue
    const row=photos.addRow({date:item.serviceDate,employee:item.employeeName,photo:`Embedded ${proof.label.toLowerCase()}`,expenseNumber:item.documentNumber||item.recordKey,kind:proof.label}),extension=proof.type==='image/png'?'png':proof.type==='image/jpeg'?'jpeg':null
    row.height=230;row.getCell(1).numFmt='dd-mm-yy'
    if(extension){const image=await exportReceiptImage(absolute,extension);originalBytes+=image.originalBytes;embeddedBytes+=image.buffer.length;photoCount++;if(image.fallback)fallbackCount++;const imageId=workbook.addImage({buffer:image.buffer,extension:image.extension});photos.addImage(imageId,{tl:{col:2,row:row.number-1},ext:{width:420,height:300}})}
    else row.getCell(3).value=`WebP ${proof.label.toLowerCase()}: view in KCS system`
  }

  log('photos_done',{photoCount,originalBytes,embeddedBytes,fallbackCount})
  formatWorkbook(workbook);log('format_done')
  const buffer=Buffer.from(await workbook.xlsx.writeBuffer());log('pack_done',{outputBytes:buffer.length})
  return buffer
}

// Reversal links the original deduction, retaining its unique bill reference.
export function reverseVoidedPurchase(header,context={},database=defaultDb){
 const original=database.prepare('SELECT * FROM cash_float_transactions WHERE purchase_bill_id=?').get(header.id)
 if(!original)return null
 if(header.payment_method!=='Cash'||original.transaction_type!=='cash_purchase'||original.amount_cents!==-header.total_cents||original.employee_id!==header.driver_employee_id)throw fail('Cash ledger does not match the bill.','VOID_LEDGER_CONFLICT',409)
 const prior=database.prepare('SELECT * FROM cash_float_transactions WHERE reversed_transaction_id=?').all(original.id)
 if(prior.length){if(prior.length!==1||prior[0].transaction_type!=='reversal'||prior[0].amount_cents!==-original.amount_cents||prior[0].employee_id!==original.employee_id)throw fail('Cash ledger reversal requires review.','VOID_LEDGER_CONFLICT',409);return Number(prior[0].id)}
 const when=nowKuching(context.now||new Date())
 const result=database.prepare(`INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,reversed_transaction_id,payment_channel,description,reference_number,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,'reversal',?,?,?,'System',?,?,?,?,?)`).run(original.employee_id,-original.amount_cents,kuchingDate(context.now||new Date()),original.id,`Void ${header.bill_number}`,header.bill_number,context.employeeId,context.employeeName,when)
 refreshAlert(database,original.employee_id,when)
 return Number(result.lastInsertRowid)
}
