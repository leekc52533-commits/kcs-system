import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
import {applyV28Migration} from '../server/migrationV28.mjs'
import {seedV22MasterData} from '../server/migrationV22.mjs'
import {getPurchaseCorrection,correctPurchaseBill,ensureDocumentCorrectionSchema} from '../server/documentCorrectionService.mjs'
import {requestBillVoid,decideBillVoid} from '../server/purchaseBillVoidService.mjs'
import {listPurchaseBillArchive} from '../server/purchaseBillArchiveService.mjs'
import {earningsReport} from '../server/earningsService.mjs'

const actor={id:1,employeeId:2,role:'owner_admin'},date='2026-09-07'
function fixture({cash=false,ledger=cash,standalone=false}={}){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+schemaSql);applyV28Migration(db);seedV22MasterData(db)
 db.exec(`INSERT INTO customers(jodoo_customer_id,name,payment_type) VALUES('C1','Customer','Credit');
 INSERT INTO branches(jodoo_branch_id,customer_id,branch_name,payment_type) VALUES('B1',1,'Branch','Credit');
 INSERT INTO vehicles(vehicle_code,registration_number) VALUES('V1','ABC123');
 INSERT INTO employees(employee_code,name,job_role,employment_status,is_active) VALUES('D','Driver','Driver','active',1),('A','Administrator','Admin','active',1),('O','Operations','Admin','active',1);
 INSERT INTO auth_accounts(employee_id,username,password_hash,role,system_role,is_active) VALUES(2,'full-admin','hash','admin','owner_admin',1),(3,'operations','hash','admin','operations_admin',1),(1,'driver','hash','driver','driver',1);
 INSERT INTO dispatches(dispatch_date,vehicle_id,driver_id,status) VALUES('2026-09-07',1,1,'completed');
 INSERT INTO dispatch_stops(dispatch_id,branch_id,stop_sequence,status,arrived_at,arrival_latitude,arrival_longitude,completed_at,collected_weight_kg,invoice_number,service_date) VALUES(1,1,1,'completed','2026-09-07T09:00:00+08:00',1.5,110.5,'2026-09-07T09:10:00+08:00',100,'P260907-001','2026-09-07');`)
 const product=db.prepare("SELECT id,material_id FROM material_products WHERE product_code='OCC'").get()
 db.prepare(`INSERT INTO purchase_bills(bill_number,dispatch_stop_id,branch_id,customer_id,driver_employee_id,vehicle_id,service_date,customer_name_snapshot,branch_code_snapshot,branch_name_snapshot,driver_name_snapshot,vehicle_code_snapshot,registration_number_snapshot,payment_method,weight_method,print_choice,subtotal_cents,total_cents,issued_at) VALUES('P260907-001',?,1,1,1,1,?,'Customer','B1','Branch','Driver','V1','ABC123',?,'on_site','no_print',2000,2000,'2026-09-07T09:05:00+08:00')`).run(standalone?null:1,date,cash?'Cash':'Credit')
 db.prepare(`INSERT INTO purchase_bill_items(purchase_bill_id,product_id,material_id,product_code_snapshot,product_name_snapshot,unit_snapshot,quantity,unit_price_cents,unit_price_mills,line_total_cents) VALUES(1,?,?,'OCC','Old Corrugated Carton','KG',100,20,200,2000)`).run(product.id,product.material_id)
 if(cash)db.exec("INSERT INTO purchase_payment_proofs(purchase_bill_id,uploaded_by_employee_id,storage_key,original_name,content_type,size_bytes,created_at) VALUES(1,1,'payment-proofs/original.png','original.png','image/png',100,'2026-09-07T09:06:00+08:00')")
 if(ledger)db.exec(`INSERT INTO cash_float_accounts(employee_id,target_float_cents,low_balance_threshold_cents) VALUES(1,50000,10000);
 INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,created_by_name_snapshot,created_at) VALUES(1,'opening_balance',50000,'2026-09-07','Manager','2026-09-07T08:00:00+08:00');
 INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,purchase_bill_id,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(1,'cash_purchase',-2000,'2026-09-07',1,1,'Driver','2026-09-07T09:05:00+08:00');`)
 ensureDocumentCorrectionSchema(db)
 return db
}
const input=db=>{const data=getPurchaseCorrection(1,actor,db);return {reviewToken:data.reviewToken,requestKey:'purchase-correction-00001',reason:'Verified original weight and rate',confirmed:true,confirmedCashPayment:true,items:data.items.map(i=>({id:i.id,quantity:'125.25',unitPrice:'0.421'})),weightMethod:data.bill.weightMethod,printChoice:data.bill.printChoice}}
const balance=db=>db.prepare('SELECT SUM(amount_cents) n FROM cash_float_transactions WHERE employee_id=1').get().n

test('Credit correction keeps document identity and proof, audits original and updates reports on original service date',()=>{
 const db=fixture(),bill=db.prepare('SELECT * FROM purchase_bills').get(),stop=db.prepare('SELECT * FROM dispatch_stops').get(),beforeEarnings=earningsReport(db,actor,date)
 try{
  const result=correctPurchaseBill(1,input(db),actor,db)
  assert.equal(result.totalCents,5273)
  const after=db.prepare('SELECT * FROM purchase_bills').get()
  for(const key of ['bill_number','service_date','issued_at','branch_id','customer_id','driver_employee_id','vehicle_id','dispatch_stop_id','payment_method'])assert.equal(after[key],bill[key],key)
  const nextStop=db.prepare('SELECT * FROM dispatch_stops').get();assert.equal(nextStop.collected_weight_kg,125.25)
  assert.deepEqual({...nextStop,collected_weight_kg:stop.collected_weight_kg},{...stop})
  const audit=db.prepare('SELECT * FROM purchase_bill_corrections').get(),before=JSON.parse(audit.before_json),saved=JSON.parse(audit.after_json)
  assert.equal(before.bill.total_cents,2000);assert.equal(before.items[0].quantity,100);assert.equal(saved.bill.total_cents,5273);assert.equal(saved.stop.collected_weight_kg,125.25)
  assert.equal(audit.actor_name,'Administrator');assert.equal(audit.account_id,actor.id)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_transactions').get().n,0)
  const archive=listPurchaseBillArchive({from:date,to:date,paymentMethod:'Credit',exportRange:'1'},db)
  assert.equal(archive.items[0].serviceDate,date);assert.equal(archive.items[0].items[0].quantity,125.25);assert.equal(archive.items[0].totalCents,5273)
  const afterEarnings=earningsReport(db,actor,date);assert.deepEqual({...afterEarnings,asOf:beforeEarnings.asOf},beforeEarnings)
  const read=getPurchaseCorrection(1,actor,db);assert.equal(read.history[0].before.items[0].unitPrice,0.2);assert.equal(read.history[0].after.items[0].unitPrice,0.421)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{db.close()}
})

test('Cash correction adjusts only the original debit, is idempotent, retains proof and remains correctly voidable',()=>{
 const db=fixture({cash:true}),p=input(db),originalLedger=db.prepare('SELECT * FROM cash_float_transactions WHERE purchase_bill_id=1').get(),proof=db.prepare('SELECT * FROM purchase_payment_proofs').get()
 try{
  const first=correctPurchaseBill(1,p,actor,db),again=correctPurchaseBill(1,p,actor,db)
  assert.equal(again.idempotent,true);assert.equal(first.correctionId,again.correctionId)
  assert.equal(balance(db),50000-5273);assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_transactions').get().n,2)
  const updated=db.prepare('SELECT * FROM cash_float_transactions WHERE purchase_bill_id=1').get()
  assert.deepEqual({...updated,amount_cents:originalLedger.amount_cents},{...originalLedger})
  assert.equal(updated.amount_cents,-5273);assert.deepEqual(db.prepare('SELECT * FROM purchase_payment_proofs').get(),proof)
  const audit=db.prepare('SELECT before_json,after_json FROM purchase_bill_corrections').get()
  assert.equal(JSON.parse(audit.before_json).ledger.amount_cents,-2000);assert.equal(JSON.parse(audit.after_json).ledger.amount_cents,-5273)
  const request=requestBillVoid(1,{reason:'Subsequent cancellation'},actor,db);decideBillVoid(request.id,'approved',{},actor,db)
  assert.equal(balance(db),50000);assert.equal(db.prepare("SELECT amount_cents FROM cash_float_transactions WHERE transaction_type='reversal'").get().amount_cents,5273)
  assert.equal(correctPurchaseBill(1,p,actor,db).idempotent,true)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{db.close()}
})

test('Cash without an original deduction never creates a synthetic debit or credit',()=>{
 const db=fixture({cash:true,ledger:false})
 try{correctPurchaseBill(1,input(db),actor,db);assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_transactions').get().n,0);assert.equal(db.prepare('SELECT total_cents FROM purchase_bills').get().total_cents,5273)}finally{db.close()}
})

test('Cash amount confirmation and mismatched ledger block all changes',()=>{
 for(const kind of ['confirmation','mismatch','reversal']){
  const db=fixture({cash:true})
  try{
   if(kind==='mismatch')db.prepare('UPDATE cash_float_transactions SET amount_cents=-100 WHERE purchase_bill_id=1').run()
   if(kind==='reversal')db.exec("INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,reversed_transaction_id,created_by_name_snapshot,created_at) VALUES(1,'reversal',2000,'2026-09-07',2,'M','now')")
   if(['mismatch','reversal'].includes(kind)){assert.throws(()=>getPurchaseCorrection(1,actor,db),{code:'DOC_CORRECTION_CASH_CONFLICT'});continue}
   const p=input(db);if(kind==='confirmation')delete p.confirmedCashPayment
   assert.throws(()=>correctPurchaseBill(1,p,actor,db),{code:'DOC_CORRECTION_CASH_CONFIRM'})
   assert.equal(db.prepare('SELECT total_cents FROM purchase_bills').get().total_cents,2000);assert.equal(db.prepare('SELECT COUNT(*) n FROM purchase_bill_corrections').get().n,0)
  }finally{db.close()}
 }
})

test('confirmed historical Cash correction records the true negative balance and alert, and void reverses the corrected debit',()=>{
 const db=fixture({cash:true})
 try{
  db.prepare("UPDATE cash_float_transactions SET amount_cents=2000 WHERE transaction_type='opening_balance'").run()
  db.prepare('UPDATE cash_float_accounts SET low_balance_threshold_cents=1000 WHERE employee_id=1').run()
  const p=input(db),result=correctPurchaseBill(1,p,actor,db)
  assert.equal(result.totalCents,5273);assert.equal(balance(db),-3273)
  assert.equal(db.prepare('SELECT amount_cents FROM cash_float_transactions WHERE purchase_bill_id=1').get().amount_cents,-5273)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_transactions').get().n,2)
  const alert=db.prepare('SELECT * FROM cash_float_alerts WHERE employee_id=1').get()
  assert.equal(alert.status,'active');assert.equal(alert.balance_cents,-3273)
  const audit=db.prepare('SELECT before_json,after_json FROM purchase_bill_corrections').get()
  assert.equal(JSON.parse(audit.before_json).ledger.amount_cents,-2000);assert.equal(JSON.parse(audit.after_json).ledger.amount_cents,-5273)
  const request=requestBillVoid(1,{reason:'Subsequent cancellation'},actor,db)
  decideBillVoid(request.id,'approved',{},actor,db)
  assert.equal(balance(db),2000)
  assert.equal(db.prepare("SELECT amount_cents FROM cash_float_transactions WHERE transaction_type='reversal'").get().amount_cents,5273)
  assert.equal(db.prepare('SELECT status FROM cash_float_alerts WHERE id=?').get(alert.id).status,'resolved')
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 }finally{db.close()}
})

test('live full-admin authorization rejects forged, revoked and departed sessions',()=>{
 const db=fixture(),p=input(db)
 try{
  for(const ctx of [{id:2,role:'owner_admin'},{id:3,role:'owner_admin'},{id:1,role:'operations_admin'},{role:'owner_admin'},{}]){
   assert.throws(()=>getPurchaseCorrection(1,ctx,db),{code:'DOC_CORRECTION_ACCESS'});assert.throws(()=>correctPurchaseBill(1,p,ctx,db),{code:'DOC_CORRECTION_ACCESS'})
  }
  db.prepare('UPDATE auth_accounts SET is_active=0 WHERE id=1').run();assert.throws(()=>correctPurchaseBill(1,p,actor,db),{code:'DOC_CORRECTION_ACCESS'})
  db.prepare('UPDATE auth_accounts SET is_active=1 WHERE id=1').run();db.prepare("UPDATE employees SET employment_status='inactive' WHERE id=2").run();assert.throws(()=>correctPurchaseBill(1,p,actor,db),{code:'DOC_CORRECTION_ACCESS'})
 }finally{db.close()}
})

test('review tokens protect concurrent bill, line, stop, proof and void changes',()=>{
 for(const sql of ["UPDATE purchase_bills SET print_choice='print' WHERE id=1","UPDATE purchase_bill_items SET quantity=99 WHERE id=1","UPDATE dispatch_stops SET collected_weight_kg=99 WHERE id=1","INSERT INTO purchase_payment_proofs(purchase_bill_id,uploaded_by_employee_id,storage_key,original_name,content_type,size_bytes,created_at) VALUES(1,1,'proof/new.png','p.png','image/png',10,'now')"]){
  const db=fixture(),p=input(db)
  try{db.exec(sql);assert.throws(()=>correctPurchaseBill(1,p,actor,db),{code:'DOC_CORRECTION_REVIEW'});assert.equal(db.prepare('SELECT COUNT(*) n FROM purchase_bill_corrections').get().n,0)}finally{db.close()}
 }
 const db=fixture(),p=input(db)
 try{requestBillVoid(1,{reason:'Wrong customer'},actor,db);assert.throws(()=>correctPurchaseBill(1,p,actor,db),{code:'DOC_CORRECTION_STATE'})}finally{db.close()}
})

test('invalid precision, membership, identities, reason and duplicate keys cannot silently change a bill',()=>{
 const db=fixture(),p=input(db)
 try{
  for(const patch of [{items:[]},{items:[...p.items,...p.items]},{items:[{id:2,quantity:'1',unitPrice:'0.2'}]},{items:[{...p.items[0],quantity:'1.001'}]},{items:[{...p.items[0],unitPrice:'0.0001'}]},{items:[{...p.items[0],productId:99}]},{serviceDate:'2026-09-08'},{paymentMethod:'Cash'},{reason:' '},{reason:'x'.repeat(501)},{confirmed:false},{requestKey:'short'}])assert.throws(()=>correctPurchaseBill(1,{...p,...patch},actor,db))
  assert.equal(db.prepare('SELECT total_cents FROM purchase_bills').get().total_cents,2000)
  correctPurchaseBill(1,p,actor,db)
  assert.throws(()=>correctPurchaseBill(1,{...p,reason:'Different command'},actor,db),{code:'DOC_CORRECTION_DUPLICATE'})
  assert.equal(db.prepare('SELECT COUNT(*) n FROM purchase_bill_corrections').get().n,1)
  assert.throws(()=>db.exec("UPDATE purchase_bill_corrections SET reason='rewrite'"),/cannot be changed/)
  assert.throws(()=>db.exec('DELETE FROM purchase_bill_corrections'),/cannot be deleted/)
 }finally{db.close()}
})

test('audit failure rolls back bill, items, stop, ledger and alert together',()=>{
 const db=fixture({cash:true}),p=input(db)
 const tables=['purchase_bills','purchase_bill_items','dispatch_stops','cash_float_transactions','cash_float_alerts'],before=Object.fromEntries(tables.map(t=>[t,db.prepare('SELECT * FROM '+t).all()]))
 try{
  db.exec("CREATE TRIGGER fail_correction BEFORE INSERT ON purchase_bill_corrections BEGIN SELECT RAISE(ABORT,'audit unavailable'); END;")
  assert.throws(()=>correctPurchaseBill(1,p,actor,db),/audit unavailable/)
  for(const table of tables)assert.deepEqual(db.prepare('SELECT * FROM '+table).all(),before[table],table)
 }finally{db.close()}
})

test('standalone backfill corrections do not attach or alter another stop',()=>{
 const db=fixture({standalone:true}),stop=db.prepare('SELECT * FROM dispatch_stops').get()
 try{correctPurchaseBill(1,input(db),actor,db);assert.equal(db.prepare('SELECT dispatch_stop_id FROM purchase_bills').get().dispatch_stop_id,null);assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').get(),stop)}finally{db.close()}
})

test('header-only or price-only correction does not overwrite a separately recorded stop weight',()=>{
 const db=fixture()
 try{
  db.prepare('UPDATE dispatch_stops SET collected_weight_kg=101 WHERE id=1').run()
  const p=input(db);p.items=p.items.map(i=>({...i,quantity:'100',unitPrice:'0.200'}));p.printChoice='print'
  correctPurchaseBill(1,p,actor,db)
  assert.equal(db.prepare('SELECT collected_weight_kg FROM dispatch_stops').get().collected_weight_kg,101)
  const next=input(db);next.requestKey='purchase-correction-00002';next.items=next.items.map(i=>({...i,quantity:'100',unitPrice:'0.333'}));correctPurchaseBill(1,next,actor,db)
  assert.equal(db.prepare('SELECT collected_weight_kg FROM dispatch_stops').get().collected_weight_kg,101)
 }finally{db.close()}
})

test('two-decimal weight and three-decimal price round each line exactly in integer cents',()=>{
 const db=fixture()
 try{
  const p=input(db);p.items=p.items.map(i=>({...i,quantity:'999999.99',unitPrice:'99999.999'}))
  const result=correctPurchaseBill(1,p,actor,db)
  assert.equal(result.totalCents,Number((99999999n*99999999n+500n)/1000n))
 }finally{db.close()}
})
