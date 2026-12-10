import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import ExcelJS from 'exceljs'
import {schemaSql} from '../server/schema.mjs'
import {expenseCorrectionSchema} from '../server/migrationV67.mjs'
import {expenseRequestSchema} from '../server/migrationV68.mjs'
import {correctAdminExpense,ensureAdminExpenseCorrectionSchema,readAdminExpenseCorrection} from '../server/adminExpenseCorrection.mjs'
import {decideExpenseCorrection,expenseCorrectionHistory,requestExpenseCorrection} from '../server/expenseCorrectionService.mjs'
import {expenseRecordsWorkbook,listExpenseRecords} from '../server/cashFloatService.mjs'

const owner={id:1,role:'owner_admin',employeeName:'Spoofed name'}
function fixture(){
 const db=new DatabaseSync(':memory:')
 db.exec('PRAGMA foreign_keys=ON;'+schemaSql+expenseCorrectionSchema+expenseRequestSchema)
 ensureAdminExpenseCorrectionSchema(db)
 db.exec(`INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(1,'E1','Real Administrator','Admin','active',1),(2,'E2','Driver','Driver','active',1),(3,'E3','Operations','Admin','active',1);
 INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password) VALUES(1,1,'fulladmin','unused','admin','owner_admin',0),(2,2,'driver','unused','driver','driver',0),(3,3,'operations','unused','admin','operations_admin',0);
 INSERT INTO vehicles(id,vehicle_code,registration_number,operational_status) VALUES(1,'V1','QABC123','active'),(2,'V2','QOLD1','sold');
 INSERT INTO cash_float_accounts(employee_id,target_float_cents,low_balance_threshold_cents) VALUES(2,100000,90000);
 INSERT INTO cash_float_transactions(id,employee_id,transaction_type,amount_cents,service_date,description,reference_number,proof_storage_key,proof_original_name,proof_content_type,proof_size_bytes,created_by_employee_id,created_by_name_snapshot,created_at) VALUES
 (1,2,'opening_balance',100000,'2026-12-01','Opening',NULL,NULL,NULL,NULL,NULL,1,'Original Operator','2026-12-01T00:00:00Z'),
 (2,2,'expense',-20000,'2026-12-02','Fuel','INV-1','receipts/original.png','original.png','image/png',50,2,'Original Driver','2026-12-02T02:00:00Z');
 INSERT INTO expense_details(employee_transaction_id,category,vehicle_id,vehicle_plate,odometer_km,company_name,tin_number,remarks) VALUES(2,'Fuel',1,'QABC123',1200,'Original Shop','TIN-1','Original note');
 INSERT INTO admin_expense_records(id,service_date,category,description,amount_cents,payment_method,reference_number,receipt_storage_key,receipt_original_name,receipt_content_type,receipt_size_bytes,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(1,'2026-12-03','Other','Stationery',3000,'Card','INV-A','receipts/admin.png','admin.png','image/png',50,1,'Original Admin','2026-12-03T02:00:00Z');
 INSERT INTO expense_details(admin_expense_id,category,company_name,remarks) VALUES(1,'Other','Paper Shop','Admin note');`)
 return db
}
function payload(db,key,changes,extra={}){return {revision:readAdminExpenseCorrection(db,owner,key).revision,requestKey:'test-request-001',reason:'Verified original invoice',confirmed:true,confirmedCashPayment:true,changes,...extra}}
const code=expected=>error=>error?.code===expected

test('expense correction checks actual current full-admin access, not caller role alone',()=>{
 const db=fixture()
 try{
  for(const account of [{id:2,role:'owner_admin'},{id:3,role:'owner_admin'},{id:1,role:'operations_admin'},{role:'owner_admin'}])assert.throws(()=>readAdminExpenseCorrection(db,account,'employee-2'),code('DOCUMENT_CORRECTION_ACCESS'))
  const request=payload(db,'employee-2',{amount:'180.00'})
  db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=1')
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',request),code('DOCUMENT_CORRECTION_ACCESS'))
  db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=1;UPDATE employees SET employment_status='inactive' WHERE id=1")
  assert.throws(()=>readAdminExpenseCorrection(db,owner,'employee-2'),code('DOCUMENT_CORRECTION_ACCESS'))
 }finally{db.close()}
})

test('employee amount and detail correction is atomic, preserves original evidence, and retries exactly once',()=>{
 const db=fixture()
 try{
  const original=db.prepare('SELECT * FROM cash_float_transactions WHERE id=2').get()
  const request=payload(db,'employee-2',{amount:'180.00',companyName:'Correct Shop',referenceNumber:'INV-2',odometerKm:'1250',tinNumber:'TIN-2',remarks:'Checked receipt'})
  const result=correctAdminExpense(db,owner,'employee-2',request)
  assert.equal(result.record.amountCents,18000);assert.equal(result.record.companyName,'Correct Shop');assert.equal(result.record.referenceNumber,'INV-2');assert.equal(result.record.odometerKm,1250)
  const after=db.prepare('SELECT * FROM cash_float_transactions WHERE id=2').get()
  for(const field of ['id','employee_id','service_date','created_at','created_by_employee_id','created_by_name_snapshot','proof_storage_key','proof_original_name','proof_content_type','proof_size_bytes'])assert.equal(after[field],original[field],field)
  assert.equal(db.prepare('SELECT SUM(amount_cents) n FROM cash_float_transactions WHERE employee_id=2').get().n,82000)
  const audit=db.prepare('SELECT * FROM admin_expense_corrections').get();assert.equal(audit.actor_name,'Real Administrator');assert.deepEqual(JSON.parse(audit.before_json).source,JSON.parse(JSON.stringify(original)));assert.equal(JSON.parse(audit.after_json).source.amount_cents,-18000)
  assert.equal(db.prepare("SELECT balance_cents n FROM cash_float_alerts WHERE employee_id=2 AND status='active'").get().n,82000)
  assert.equal(expenseCorrectionHistory(db,owner,'employee-2').amountCents,18000);assert.equal(expenseCorrectionHistory(db,owner,'employee-2').history.length,1)
  const retry=correctAdminExpense(db,owner,'employee-2',request);assert.equal(retry.correctionId,result.correctionId);assert.equal(retry.replayed,true)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM admin_expense_corrections').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) n FROM expense_amount_corrections').get().n,1)
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,changes:{amount:'181.00'}}),code('DOCUMENT_CORRECTION_RETRY'))
  assert.throws(()=>db.exec('DELETE FROM admin_expense_corrections'),/immutable/)
  assert.throws(()=>db.exec("UPDATE admin_expense_corrections SET reason='changed'"),/immutable/)
 }finally{db.close()}
})

test('explicit confirmations, immutable fields and strict amounts are enforced',()=>{
 const db=fixture()
 try{
  const request=payload(db,'employee-2',{amount:'180.00'})
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,confirmed:false}),code('DOCUMENT_CORRECTION_FIELDS'))
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,confirmedCashPayment:false}),code('DOCUMENT_CORRECTION_CASH_CONFIRM'))
  for(const field of ['employeeId','serviceDate','createdBy','proof','paymentMethod'])assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,changes:{[field]:'changed'}}),code('DOCUMENT_CORRECTION_FIELDS'))
  for(const amount of ['0','-1','1.001','1e3','NaN','1000000.01'])assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,changes:{amount}}),code('DOCUMENT_CORRECTION_FIELDS'))
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',{...request,changes:{amount:'200.00'}}),code('DOCUMENT_CORRECTION_NO_CHANGE'))
  assert.equal(db.prepare('SELECT amount_cents n FROM cash_float_transactions WHERE id=2').get().n,-20000)
 }finally{db.close()}
})

test('stale snapshots and pending existing approval requests block direct corrections',()=>{
 const db=fixture()
 try{
  const request=payload(db,'employee-2',{amount:'180.00'})
  db.exec("UPDATE expense_details SET remarks='Edited elsewhere' WHERE employee_transaction_id=2")
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',request),code('DOCUMENT_CORRECTION_STALE'))
  const refreshed=payload(db,'employee-2',{amount:'180.00'})
  requestExpenseCorrection(db,{id:3,role:'operations_admin',username:'operations'},'employee-2',{amount:'190.00',reason:'Pending review',expectedAmountCents:20000,revision:0})
  assert.ok(readAdminExpenseCorrection(db,owner,'employee-2').pendingRequestId)
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',refreshed),code('DOCUMENT_CORRECTION_PENDING'))
  assert.equal(db.prepare('SELECT amount_cents n FROM cash_float_transactions WHERE id=2').get().n,-20000)
 }finally{db.close()}
})

test('metadata-only and noncash admin corrections preserve cash and payment method',()=>{
 const db=fixture()
 try{
  const result=correctAdminExpense(db,owner,'admin-1',payload(db,'admin-1',{amount:'35.50',description:'Office stationery',companyName:'Correct Paper Shop',referenceNumber:'INV-A2'},{confirmedCashPayment:false}))
  assert.equal(result.record.amountCents,3550);assert.equal(result.record.paymentMethod,'Card');assert.equal(result.record.description,'Office stationery');assert.equal(result.record.cashPayment,false)
  assert.equal(db.prepare('SELECT SUM(amount_cents) n FROM cash_float_transactions').get().n,80000)
  const metadata=correctAdminExpense(db,owner,'employee-2',payload(db,'employee-2',{remarks:'Receipt checked'},{requestKey:'metadata-request',confirmedCashPayment:false}))
  assert.equal(metadata.record.amountCents,20000);assert.equal(metadata.record.remarks,'Receipt checked')
  assert.equal(db.prepare("SELECT COUNT(*) n FROM expense_amount_corrections WHERE record_key='employee-2'").get().n,0)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_expense_corrections WHERE record_key='employee-2'").get().n,1)
 }finally{db.close()}
})

test('historical vehicles and legacy amount-only records remain correctable, invalid new detail choices are rejected',()=>{
 const db=fixture()
 try{
  db.exec("UPDATE vehicles SET operational_status='sold' WHERE id=1")
  assert.equal(readAdminExpenseCorrection(db,owner,'employee-2').vehicles.find(v=>v.id===1).historical,true)
  assert.doesNotThrow(()=>correctAdminExpense(db,owner,'employee-2',payload(db,'employee-2',{remarks:'Retain old vehicle'})))
  const fresh=payload(db,'employee-2',{vehicleId:2},{requestKey:'new-vehicle-choice'})
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',fresh),code('DOCUMENT_CORRECTION_FIELDS'))
  db.exec('DELETE FROM expense_details WHERE employee_transaction_id=2')
  assert.doesNotThrow(()=>correctAdminExpense(db,owner,'employee-2',payload(db,'employee-2',{amount:'190.00'},{requestKey:'legacy-amount-only'})))
 }finally{db.close()}
})

test('voided and reversed expenses remain protected and audit failure rolls back all changes',()=>{
 const db=fixture()
 try{
  db.exec("UPDATE cash_float_transactions SET voided_at='2026-12-04' WHERE id=2")
  assert.throws(()=>readAdminExpenseCorrection(db,owner,'employee-2'),code('DOCUMENT_CORRECTION_STATE'))
  db.exec("UPDATE cash_float_transactions SET voided_at=NULL WHERE id=2;INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,reversed_transaction_id,created_by_name_snapshot,created_at) VALUES(2,'reversal',20000,'2026-12-04',2,'Operator','2026-12-04')")
  assert.throws(()=>readAdminExpenseCorrection(db,owner,'employee-2'),code('DOCUMENT_CORRECTION_STATE'))
  db.exec('DELETE FROM cash_float_transactions WHERE reversed_transaction_id=2')
  const request=payload(db,'employee-2',{amount:'180.00',remarks:'Rollback this'})
  db.exec("CREATE TRIGGER simulated_admin_expense_audit_failure BEFORE INSERT ON admin_expense_corrections BEGIN SELECT RAISE(ABORT,'Test audit unavailable'); END")
  assert.throws(()=>correctAdminExpense(db,owner,'employee-2',request),/Test audit unavailable/)
  assert.equal(db.prepare('SELECT amount_cents n FROM cash_float_transactions WHERE id=2').get().n,-20000)
  assert.equal(db.prepare('SELECT remarks FROM expense_details WHERE employee_transaction_id=2').get().remarks,'Original note')
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expense_amount_corrections').get().n,0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_alerts').get().n,0)
  db.exec('DROP TRIGGER simulated_admin_expense_audit_failure')
  assert.doesNotThrow(()=>correctAdminExpense(db,owner,'employee-2',request))
 }finally{db.close()}
})

test('expense archive, filters and export count metadata corrections without double-counting admin amount changes',async()=>{
 const db=fixture()
 try{
  correctAdminExpense(db,owner,'employee-2',payload(db,'employee-2',{remarks:'Metadata correction'},{requestKey:'metadata-count-001',confirmedCashPayment:false}))
  let record=listExpenseRecords({},db).items.find(item=>item.recordKey==='employee-2')
  assert.deepEqual([record.correctionCount,record.adminCorrectionCount,record.adminMetadataCorrectionCount,record.totalCorrectionCount],[0,1,1,1])
  assert.deepEqual(listExpenseRecords({columns:JSON.stringify({correctionStatus:['Corrected']})},db).items.map(item=>item.recordKey),['employee-2'])
  correctAdminExpense(db,owner,'employee-2',payload(db,'employee-2',{amount:'180.00'},{requestKey:'amount-count-001'}))
  record=listExpenseRecords({},db).items.find(item=>item.recordKey==='employee-2')
  assert.deepEqual([record.correctionCount,record.adminCorrectionCount,record.adminMetadataCorrectionCount,record.totalCorrectionCount],[1,2,1,2])
  const legacy=requestExpenseCorrection(db,owner,'employee-2',{amount:'170.00',reason:'Existing correction workflow',expectedAmountCents:18000,revision:1})
  decideExpenseCorrection(db,owner,legacy.requestId,'approve',{reason:'Checked'})
  const records=listExpenseRecords({sortKey:'correctionStatus',sortDirection:'desc'},db)
  assert.equal(records.items[0].recordKey,'employee-2');record=records.items[0]
  assert.deepEqual([record.correctionCount,record.adminCorrectionCount,record.adminMetadataCorrectionCount,record.totalCorrectionCount],[2,2,1,3])
  assert.deepEqual(listExpenseRecords({columns:JSON.stringify({correctionStatus:['Unchanged']})},db).items.map(item=>item.recordKey),['admin-1'])
  const book=new ExcelJS.Workbook();await book.xlsx.load(await expenseRecordsWorkbook({columns:JSON.stringify({correctionStatus:['Corrected']})},db))
  const sheet=book.worksheets[0],column=sheet.getRow(1).values.indexOf('Correction History')
  assert.ok(column>0);assert.equal(sheet.rowCount,3);assert.equal(sheet.getRow(2).getCell(column).value,'Corrected (3)')
 }finally{db.close()}
})
