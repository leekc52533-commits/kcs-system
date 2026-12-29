import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {schemaSql} from '../server/schema.mjs'
import {expenseCorrectionSchema} from '../server/migrationV67.mjs'
import {expenseRequestSchema} from '../server/migrationV68.mjs'
import {ensureExpensePhotoSchema} from '../server/expensePhotoSchema.mjs'
import {correctExpensePhotos,readExpensePhotos,expensePhotoHistoryFile,canEditExpensePhotos,ensureAdminExpenseCorrectionSchema,correctAdminExpense,readAdminExpenseCorrection} from '../server/adminExpenseCorrection.mjs'
import {requestExpenseCorrection} from '../server/expenseCorrectionService.mjs'
import {listExpenseRecords} from '../server/cashFloatService.mjs'
const owner={id:1,role:'owner_admin',employeeName:'Spoofed name'}
function fixture(){
 const db=new DatabaseSync(':memory:')
 db.exec('PRAGMA foreign_keys=ON;'+schemaSql+expenseCorrectionSchema+expenseRequestSchema)
 ensureAdminExpenseCorrectionSchema(db);ensureExpensePhotoSchema(db)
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

const photo={name:'replacement.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
const ops={id:3,role:'operations_admin',username:'operations'},code=value=>e=>e.code===value
const request=(db,key,changes,extra={})=>({revision:readExpensePhotos(db,owner,key).revision,requestKey:'photo-request-001',reason:'Checked original receipt',confirmed:true,changes,...extra})
function setup(t){const db=fixture(),uploadsRoot=fs.mkdtempSync(path.join(os.tmpdir(),'expense-edit-'));t.after(()=>{db.close();fs.rmSync(uploadsRoot,{recursive:true,force:true})});return {db,options:{uploadsRoot}}}
const files=root=>fs.readdirSync(root,{recursive:true}).filter(name=>fs.statSync(path.join(root,name)).isFile())

test('only active full/operations admins edit photos; financial correction access is unchanged',t=>{
 const {db,options}=setup(t),body=request(db,'employee-2',{paymentProof:photo})
 assert.equal(canEditExpensePhotos(db,owner),true);assert.equal(canEditExpensePhotos(db,ops),true)
 for(const role of ['driver','crew','office','supervisor'])assert.throws(()=>correctExpensePhotos(db,{id:1,role},'employee-2',body,options),code('EXPENSE_PHOTO_ACCESS'))
 for(const account of [{id:2,role:'owner_admin'},{id:2,role:'operations_admin'},{id:3,role:'owner_admin'}])assert.equal(canEditExpensePhotos(db,account),false)
 assert.throws(()=>correctAdminExpense(db,ops,'employee-2',body),code('DOCUMENT_CORRECTION_ACCESS'))
 db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=3');assert.equal(canEditExpensePhotos(db,ops),false)
 db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=3;UPDATE employees SET employment_status='inactive' WHERE id=3");assert.equal(canEditExpensePhotos(db,ops),false)
})

test('employee/admin edits add, replace and remove photos once; original evidence and finances survive',t=>{
 const {db,options}=setup(t)
 for(const key of ['employee-2','admin-1']){
  const employee=key.startsWith('employee'),table=employee?'cash_float_transactions':'admin_expense_records',id=employee?2:1,prefix=employee?'proof':'receipt'
  const original=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id),amounts=db.prepare('SELECT id,amount_cents FROM cash_float_transactions ORDER BY id').all()
  const financialReview=readAdminExpenseCorrection(db,owner,key)
  const body=request(db,key,{proof:photo,paymentProof:photo})
  const result=correctExpensePhotos(db,ops,key,body,options),count=files(options.uploadsRoot).length
  assert.equal(correctExpensePhotos(db,ops,key,body,options).replayed,true);assert.equal(files(options.uploadsRoot).length,count)
  assert.throws(()=>correctExpensePhotos(db,owner,key,body,options),code('DOCUMENT_CORRECTION_RETRY'))
  assert.throws(()=>correctExpensePhotos(db,ops,key,{...body,reason:'Different'},options),code('DOCUMENT_CORRECTION_RETRY'))
  const after=db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)
  for(const field of Object.keys(original).filter(field=>!field.startsWith(prefix+'_')&&!field.startsWith('payment_proof_')))assert.deepEqual(after[field],original[field],field)
  assert.deepEqual(db.prepare('SELECT id,amount_cents FROM cash_float_transactions ORDER BY id').all(),amounts)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expense_amount_corrections').get().n,0)
  assert.equal(listExpenseRecords({},db).items.find(row=>row.recordKey===key).totalCorrectionCount,1)
  const history=readExpensePhotos(db,ops,key).history;assert.equal(history[0].actorName,'Operations');assert.deepEqual(history[0].slots,['proof','paymentProof'])
  assert.equal(expensePhotoHistoryFile(db,ops,key,result.correctionId,'before','proof').storageKey,original[prefix+'_storage_key'])
  const saved=expensePhotoHistoryFile(db,owner,key,result.correctionId,'after','proof');assert.ok(fs.existsSync(path.join(options.uploadsRoot,saved.storageKey)))
  assert.throws(()=>expensePhotoHistoryFile(db,{id:2,role:'driver'},key,result.correctionId,'before','proof'),code('EXPENSE_PHOTO_ACCESS'))
  assert.throws(()=>expensePhotoHistoryFile(db,ops,key==='admin-1'?'employee-2':'admin-1',result.correctionId,'before','proof'),code('DOCUMENT_CORRECTION_NOT_FOUND'))
  assert.throws(()=>correctAdminExpense(db,owner,key,{revision:financialReview.revision,requestKey:'stale-finance',reason:'old review',confirmed:true,changes:{remarks:'New'}}),code('DOCUMENT_CORRECTION_STALE'))
  correctExpensePhotos(db,owner,key,request(db,key,{proof:null},{requestKey:'remove-proof'}),options)
  assert.equal(readExpensePhotos(db,owner,key).record.hasReceipt,false);assert.ok(fs.existsSync(path.join(options.uploadsRoot,saved.storageKey)))
  correctExpensePhotos(db,owner,key,request(db,key,{proof:photo,paymentProof:null},{requestKey:'replace-payment-only'}),options)
  assert.equal(readExpensePhotos(db,owner,key).record.hasPaymentProof,false)
  assert.throws(()=>correctExpensePhotos(db,owner,key,request(db,key,{proof:null},{requestKey:'remove-last-photo'}),options),code('EXPENSE_PHOTO_REQUIRED'))
  assert.throws(()=>db.exec('DELETE FROM admin_expense_corrections'),/immutable/)
 }
})

test('empty, invalid, financial, stale, reversed and pending edits fail without writes',t=>{
 const {db,options}=setup(t),body=request(db,'employee-2',{paymentProof:photo}),before=db.prepare('SELECT * FROM cash_float_transactions WHERE id=2').get()
 for(const changes of [{proof:null,paymentProof:null},{proof:{dataUrl:'bad'}},{amount:'10'},{proof:false},{}])assert.throws(()=>correctExpensePhotos(db,owner,'employee-2',{...body,changes},options))
 for(const extra of [{confirmed:false},{reason:' '},{revision:'bad'}])assert.throws(()=>correctExpensePhotos(db,owner,'employee-2',{...body,...extra},options))
 assert.deepEqual(db.prepare('SELECT * FROM cash_float_transactions WHERE id=2').get(),before);assert.equal(files(options.uploadsRoot).length,0)
 db.exec("UPDATE expense_details SET remarks='changed elsewhere' WHERE employee_transaction_id=2")
 assert.throws(()=>correctExpensePhotos(db,owner,'employee-2',body,options),code('DOCUMENT_CORRECTION_STALE'))
 const fresh=request(db,'employee-2',{paymentProof:photo})
 requestExpenseCorrection(db,ops,'employee-2',{amount:'190.00',reason:'Pending review',expectedAmountCents:20000,revision:0})
 assert.throws(()=>correctExpensePhotos(db,owner,'employee-2',fresh,options),code('DOCUMENT_CORRECTION_PENDING'))
 db.exec("UPDATE cash_float_transactions SET voided_at='2026-12-29' WHERE id=2")
 assert.throws(()=>readExpensePhotos(db,owner,'employee-2'),code('DOCUMENT_CORRECTION_STATE'))
 assert.equal(files(options.uploadsRoot).length,0)
})

test('storage and audit failures roll back metadata and clean newly created files',t=>{
 const {db,options}=setup(t),before=db.prepare('SELECT * FROM admin_expense_records WHERE id=1').get(),body=request(db,'admin-1',{proof:photo,paymentProof:photo})
 const original=fs.writeFileSync;let writes=0
 try{fs.writeFileSync=(...args)=>{if(++writes===2)throw Error('disk full');return original(...args)};assert.throws(()=>correctExpensePhotos(db,owner,'admin-1',body,options),/disk full/)}finally{fs.writeFileSync=original}
 assert.equal(files(options.uploadsRoot).length,0)
 db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON admin_expense_corrections BEGIN SELECT RAISE(ABORT,'audit failed'); END")
 assert.throws(()=>correctExpensePhotos(db,owner,'admin-1',body,options),/audit failed/)
 assert.deepEqual(db.prepare('SELECT * FROM admin_expense_records WHERE id=1').get(),before);assert.equal(files(options.uploadsRoot).length,0)
})
