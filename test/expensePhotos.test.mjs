import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import ExcelJS from 'exceljs'
import {schemaSql} from '../server/schema.mjs'
import {ensureExpensePhotoSchema} from '../server/expensePhotoSchema.mjs'
import {addAdminExpense,addCashFloatExpense,configureCashFloat,expenseReceiptFile,cashFloatProofFile,listCashFloatTransactions,listExpenseRecords,expenseRecordsWorkbook,mobileCashFloat} from '../server/cashFloatService.mjs'
import {createMobileSimulation} from '../src/mobileSimulationState.js'

const receipt={name:'fuel-receipt.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='}
const payment={...receipt,name:'payment-confirmation.png'}
const payload={amount:10,category:'Other',description:'Parking',companyName:'Test merchant',referenceNumber:'TEST-1',paymentMethod:'Cash'}
function setup(){
 const db=new DatabaseSync(':memory:'),root=fs.mkdtempSync(path.join(os.tmpdir(),'kcs-expense-photos-'))
 db.exec('PRAGMA foreign_keys=ON;'+schemaSql)
 db.exec("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(1,'TEST-1','Test driver','Driver','active',1)")
 const context={employeeId:1,employeeName:'Test driver'}
 configureCashFloat(1,{targetFloat:500,lowBalanceThreshold:100,currentBalance:500},context,db)
 const save=(kind,photos)=>kind==='employee'?addCashFloatExpense(1,{...payload,...photos},context,db,{uploadsRoot:root}):addAdminExpense({...payload,...photos},context,db,{uploadsRoot:root})
 return{db,root,save,close(){db.close();fs.rmSync(root,{recursive:true,force:true})}}
}
const files=root=>fs.existsSync(path.join(root,'cash-float-proofs'))?fs.readdirSync(path.join(root,'cash-float-proofs')):[]

test('employee and admin accept receipt only, payment only or both; one expense is charged once',async()=>{
 const{db,root,save,close}=setup()
 try{
  for(const kind of ['employee','admin'])for(const photos of [{proof:receipt},{paymentProof:payment},{proof:receipt,paymentProof:payment}]){
   const saved=save(kind,photos),key=saved.recordKey||`employee-${saved.transactionId}`,item=listExpenseRecords({},db).items.find(r=>r.recordKey===key)
   assert.equal(item.hasProof,true);assert.equal(item.hasReceipt,Boolean(photos.proof));assert.equal(item.hasPaymentProof,Boolean(photos.paymentProof))
   for(const [type,original]of [['receipt',photos.proof],['payment-proof',photos.paymentProof]]){
    const file=expenseReceiptFile(key,db,type)
    if(!original){assert.equal(file,null);continue}
    assert.equal(file.contentType,'image/png');assert.deepEqual(fs.readFileSync(path.join(root,file.storageKey)),Buffer.from(original.dataUrl.split(',')[1],'base64'))
   }
   if(kind==='employee')assert.ok(cashFloatProofFile(saved.transactionId,db))
  }
  assert.equal(listExpenseRecords({},db).items.length,6)
  assert.equal(mobileCashFloat(1,db).balanceCents,47000)
  assert.equal(files(root).length,8)
  assert.equal(listCashFloatTransactions({},db).items.filter(r=>r.transactionType==='expense'&&r.hasPaymentProof).length,2)
  assert.equal(listExpenseRecords({columns:JSON.stringify({receiptLabel:['Missing'],paymentProofLabel:['Uploaded']})},db).items.length,2)
  const book=new ExcelJS.Workbook();await book.xlsx.load(await expenseRecordsWorkbook({order:JSON.stringify(['paymentProofLabel','receiptLabel','expenseNumber'])},db,{uploadsRoot:root}))
  const rows=book.getWorksheet('Expense Records'),photos=book.getWorksheet('Receipt Photos')
  assert.equal(rows.getCell('A1').value,'Payment Proof');assert.equal(rows.getCell('B1').value,'Receipt')
  assert.equal(photos.getImages().length,8)
  assert.equal(photos.getColumn(5).values.filter(v=>v==='Payment proof').length,4)
  assert.equal(photos.getColumn(5).values.filter(v=>v==='Receipt').length,4)
  assert.ok(photos.getColumn(4).values.slice(2).every(v=>/^E\d{6}-\d{3}$/.test(v)))
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined)
 }finally{close()}
})

test('missing or invalid evidence, second-file errors and DB failures leave no expense, charge or orphan files',()=>{
 const{db,root,save,close}=setup()
 try{
  for(const kind of ['employee','admin']){
   assert.throws(()=>save(kind,{}),e=>e.code==='EXPENSE_PHOTO_REQUIRED')
   assert.throws(()=>save(kind,{proof:receipt,paymentProof:{dataUrl:'invalid'}}),e=>e.code==='INVALID_PHOTO')
   const write=fs.writeFileSync;let count=0
   try{fs.writeFileSync=(...args)=>{if(++count===2)throw new Error('Test second write');return write(...args)};assert.throws(()=>save(kind,{proof:receipt,paymentProof:payment}),/Test second write/)}finally{fs.writeFileSync=write}
   assert.equal(files(root).length,0)
   db.exec("CREATE TRIGGER fail_expense_detail BEFORE INSERT ON expense_details BEGIN SELECT RAISE(ABORT,'Test detail failure'); END")
   assert.throws(()=>save(kind,{proof:receipt,paymentProof:payment}),/Test detail failure/)
   db.exec('DROP TRIGGER fail_expense_detail')
   assert.equal(files(root).length,0)
   assert.equal(listExpenseRecords({},db).items.length,0)
   assert.equal(mobileCashFloat(1,db).balanceCents,50000)
  }
 }finally{close()}
})

test('upgrading a legacy database is additive and repeatable; original one-photo records remain viewable',()=>{
 const{db,save,close}=setup()
 try{
  const saved=save('employee',{proof:receipt}),key=`employee-${saved.transactionId}`,original=expenseReceiptFile(key,db)
  for(const table of ['cash_float_transactions','admin_expense_records'])for(const suffix of ['storage_key','original_name','content_type','size_bytes'])db.exec(`ALTER TABLE ${table} DROP COLUMN payment_proof_${suffix}`)
  const before=db.prepare('SELECT * FROM cash_float_transactions WHERE id=?').get(saved.transactionId)
  ensureExpensePhotoSchema(db);ensureExpensePhotoSchema(db)
  const after=db.prepare('SELECT * FROM cash_float_transactions WHERE id=?').get(saved.transactionId)
  for(const [key,value]of Object.entries(before))assert.equal(after[key],value)
  assert.deepEqual(expenseReceiptFile(key,db),original)
  assert.equal(expenseReceiptFile(key,db,'payment-proof'),null)
  assert.equal(listExpenseRecords({},db).items[0].hasReceipt,true)
 }finally{close()}
})

test('mobile simulation accepts either or both photos, rejects neither and resets without touching live records',async()=>{
 const simulation=createMobileSimulation({date:'2026-12-29'}),request=body=>simulation.request('/api/mobile/cash-float/expenses',{method:'POST',body:JSON.stringify({...payload,...body})})
 await assert.rejects(()=>request({}),/at least one photo/)
 for(const photos of [{proof:receipt},{paymentProof:payment},{proof:receipt,paymentProof:payment}])await request(photos)
 const state=await simulation.request('/api/mobile/cash-float')
 assert.equal(state.balanceCents,47000);assert.equal(state.transactions.length,3)
 assert.deepEqual(state.transactions.map(t=>[t.hasReceipt,t.hasPaymentProof]),[[true,false],[false,true],[true,true]])
 assert.equal((await createMobileSimulation({date:'2026-12-29'}).request('/api/mobile/cash-float')).balanceCents,50000)
})
