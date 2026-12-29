import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
import {driverArrangementSchemaSql} from '../server/migrationV64.mjs'
import {customerPickupSchemaSql} from '../server/migrationV63.mjs'
import {salesSchemaSql} from '../server/migrationV60.mjs'
import {expenseCorrectionSchema} from '../server/migrationV67.mjs'
import {expenseRequestSchema} from '../server/migrationV68.mjs'
import {ensureGpsExceptionSchema} from '../server/gpsExceptionSchema.mjs'
import {ensureDocumentCorrectionSchema} from '../server/documentCorrectionService.mjs'
import {ensureAdminExpenseCorrectionSchema} from '../server/adminExpenseCorrection.mjs'
import {availableHistoryCategories,listHistoryCategory} from '../server/workHistoryService.mjs'
import {historyCategories} from '../shared/historyCategories.js'
import {historySnapshotText} from '../src/historyRecordText.js'

const owner={id:1,role:'owner_admin'},supervisor={id:2,role:'supervisor'},office={id:3,role:'office'},access={gpsReview:true}
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(schemaSql+driverArrangementSchemaSql+customerPickupSchemaSql+salesSchemaSql+expenseCorrectionSchema+expenseRequestSchema);ensureGpsExceptionSchema(db);ensureDocumentCorrectionSchema(db);ensureAdminExpenseCorrectionSchema(db)
 // Include legacy audit rows whose optional display joins no longer resolve.
 db.exec('PRAGMA foreign_keys=OFF')
 db.exec(`INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(1,'E1','Administrator','Admin','active',1),(2,'E2','Supervisor','Admin','active',1),(3,'E3','Office','Admin','active',1);
 INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password) VALUES(1,1,'fulladmin','unused','admin','owner_admin',0),(2,2,'supervisor','unused','admin','supervisor',0),(3,3,'office','unused','admin','office',0);`)
 return db
}
test('all 13 categories are independent; source-specific permissions are enforced even on direct requests',()=>{
 const db=fixture();try{
  assert.deepEqual(availableHistoryCategories(db,owner,access),historyCategories.map(c=>c[0]))
  assert.equal(availableHistoryCategories(db,{role:'driver'},access).length,0)
  assert.equal(availableHistoryCategories(db,office).includes('leave'),false)
  assert.equal(availableHistoryCategories(db,office).includes('gps-change'),false)
  assert.equal(availableHistoryCategories(db,supervisor,access).includes('purchase-correction'),false)
  for(const category of historyCategories.map(c=>c[0]).filter(c=>!['memo','appointment','close'].includes(c))){
   assert.deepEqual(listHistoryCategory(db,owner,category,access),{items:[]})
   assert.throws(()=>listHistoryCategory(db,{role:'crew'},category,access),e=>e.statusCode===403)
  }
  assert.throws(()=>listHistoryCategory(db,office,'leave'),e=>e.statusCode===403)
  assert.throws(()=>listHistoryCategory(db,office,'gps-change'),e=>e.statusCode===403)
  assert.throws(()=>listHistoryCategory(db,supervisor,'purchase-correction',access),e=>e.statusCode===403)
  assert.throws(()=>listHistoryCategory(db,owner,'all',access),e=>e.statusCode===404)
  db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=1')
  assert.throws(()=>listHistoryCategory(db,owner,'purchase-correction',access),e=>e.statusCode===403)
 }finally{db.close()}
})
test('requests from all dates and statuses stay in their own categories without changing any records',()=>{
 const db=fixture();try{
  db.exec(`INSERT INTO leave_requests(id,employee_id,account_id,start_date,end_date,reason,requested_at,status,reviewed_by,reviewed_at) VALUES(1,3,3,'2026-01-01','2026-01-02','Family','2025-12-31 16:00:00','approved',2,'2026-01-01 02:00:00');
  INSERT INTO driver_date_requests(id,dispatch_stop_id,employee_id,source_date,target_date,reason,status) VALUES(1,999,3,'2026-01-01','2026-01-02','Later','rejected');
  INSERT INTO driver_arrangement_requests(id,dispatch_stop_id,service_date,employee_id,employee_role,trip_id,kind,reason,payload_json,status) VALUES(1,999,'2026-01-01',3,'driver',999,'order','Move','{"direction":"up"}','approved'),(2,999,'2026-01-01',3,'driver',999,'no_goods','Closed','{"storageKey":"SECRET_PHOTO"}','pending');
  INSERT INTO customer_transfer_requests(id,dispatch_stop_id,service_date,requester_employee_id,requester_role,source_trip_id,source_dispatch_id,target_trip_id,target_vehicle_id,reason,status) VALUES(1,999,'2026-01-01',3,'driver',999,999,998,998,'Transfer','approved');
  INSERT INTO gps_arrival_requests(id,stop_id,service_date,employee_id,employee_role,trip_id,vehicle_id,reason,status) VALUES(1,999,'2026-01-01',3,'driver',999,999,'GPS blocked','rejected');
  INSERT INTO master_change_history(entity_type,entity_id,change_type,before_json,after_json,changed_by) VALUES('branch','B999','official_gps_direct_changed','{"latitude":1,"password":"SECRET"}','{"latitude":2}','Administrator');`)
  const before=db.prepare('SELECT total_changes() n').get().n
  for(const [category,status] of [['leave','approved'],['date-change','rejected'],['route-order','approved'],['no-goods','pending'],['vehicle-change','approved'],['gps-release','rejected'],['gps-change','recorded']]){
   const {items}=listHistoryCategory(db,owner,category,access);assert.equal(items.length,1,category);assert.equal(items[0].type,category);assert.equal(items[0].status,status);assert.doesNotMatch(JSON.stringify(items),/SECRET/)
  }
  const leave=listHistoryCategory(db,owner,'leave',access).items[0]
  assert.equal(leave.date,'2026-01-01');assert.equal(leave.reviewedBy,'Supervisor');assert.equal(leave.before.startDate,'2026-01-01')
  assert.equal(db.prepare('SELECT total_changes() n').get().n,before)
 }finally{db.close()}
})
test('correction histories retain safe before/after snapshots and exclude original sales creation',()=>{
 const db=fixture();try{
  const original={bill:{bill_number:'P260101-1',customer_name_snapshot:'Company',total_cents:1250},items:[{product_name_snapshot:'OCC',quantity:10,unit_price_mills:1250,line_total_cents:1250}],proofs:[{storage_key:'SECRET'}]},corrected=structuredClone(original);corrected.bill.total_cents=1500;corrected.items[0].unit_price_mills=1500
  db.prepare('INSERT INTO purchase_bill_corrections(purchase_bill_id,account_id,actor_name,reason,request_key,payload_hash,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(999,1,'Administrator','Price','one','hash',JSON.stringify(original),JSON.stringify(corrected),'2026-01-01T12:00:00Z')
  const sale={bill_number:'S1',buyer_name:'Buyer',total_cents:1500,storage_key:'SECRET',lines_json:JSON.stringify([{slipNumber:'T1',deliveryDate:'2026-01-01',description:'OCC',weightKg:'10.00',unitPrice:'1.500',amount:'15.00'}])}
  db.prepare('INSERT INTO sales_settlement_audit(settlement_id,actor,before_json,after_json) VALUES(?,?,?,?)').run(999,'Admin',null,JSON.stringify(sale))
  db.prepare('INSERT INTO sales_settlement_audit(settlement_id,actor,before_json,after_json) VALUES(?,?,?,?)').run(999,'Admin',JSON.stringify(sale),JSON.stringify({...sale,total_cents:1600}))
  const purchase=listHistoryCategory(db,owner,'purchase-correction',access).items[0]
  assert.equal(purchase.before.items[0].unitPrice,'1.250');assert.equal(purchase.after.total,'15.00');assert.doesNotMatch(JSON.stringify(purchase),/SECRET|payload_hash|request_key/)
  const sales=listHistoryCategory(db,owner,'sales-correction',access).items
  assert.equal(sales.length,1);assert.equal(sales[0].after.items[0].weightKg,'10.00');assert.doesNotMatch(JSON.stringify(sales),/SECRET/)
  for(const lang of ['en','ms','zh'])assert.match(historySnapshotText(sales[0].after,lang),/01-Jan-26/)
 }finally{db.close()}
})

test('expense history uses document numbers and shows each approved correction once within the permitted scope',()=>{
 const db=fixture();try{
  db.exec(`INSERT INTO document_numbers(source_key,document_number,prefix,number_date,sequence,created_at) VALUES('admin-9','E260101-009','E','2026-01-01',9,'2026-01-01');
   INSERT INTO expense_amount_corrections(id,record_key,old_amount_cents,new_amount_cents,reason,account_id,actor_name,created_at) VALUES(1,'admin-9',1000,2000,'Correct price',1,'Administrator','2026-01-01T00:00:00Z'),(2,'admin-9',2000,3000,'Approved request',2,'Supervisor','2026-01-02T00:00:00Z');
   INSERT INTO expense_correction_requests(record_key,old_amount_cents,new_amount_cents,expected_revision,reason,requester_account_id,requester_name,created_at,status,correction_id) VALUES('admin-9',2000,3000,1,'Approved request',3,'Office','2026-01-02T00:00:00Z','approved',2);`)
  db.prepare('INSERT INTO admin_expense_corrections(record_key,request_key,request_fingerprint,reason,account_id,actor_name,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run('admin-9','key','fingerprint','Correct price',1,'Administrator',JSON.stringify({record:{amount:'10.00',amountCents:1000,companyName:'Original'}}),JSON.stringify({record:{amount:'20.00',amountCents:2000,companyName:'Corrected'}}),'2026-01-01T00:00:00Z')
  const full=listHistoryCategory(db,owner,'expense-correction',access).items,limited=listHistoryCategory(db,office,'expense-correction').items
  assert.equal(full.length,2);assert.equal(limited.length,2)
  assert.ok(full.some(r=>r.after.companyName==='Corrected'));assert.ok(limited.every(r=>!r.after.companyName))
  assert.ok(full.every(r=>r.subject.includes('E260101-009')));assert.ok(limited.every(r=>r.subject==='E260101-009'))
  assert.equal(historySnapshotText({employeeName:'up'},'zh'),'员工: up')
 }finally{db.close()}
})
