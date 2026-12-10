import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
import {dailyReport,reportAccess,safeDetails,assertReportGrantChange} from '../server/dailyReport.mjs'
import {expenseCorrectionSchema} from '../server/migrationV67.mjs'
import {expenseRequestSchema} from '../server/migrationV68.mjs'
import {correctAdminExpense,ensureAdminExpenseCorrectionSchema,readAdminExpenseCorrection} from '../server/adminExpenseCorrection.mjs'
import {correctPurchaseBill,ensureDocumentCorrectionSchema,getPurchaseCorrection} from '../server/documentCorrectionService.mjs'
import {decideExpenseCorrection,expenseCorrectionHistory,requestExpenseCorrection} from '../server/expenseCorrectionService.mjs'
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(schemaSql);db.exec(`PRAGMA foreign_keys=OFF;
 INSERT INTO company_menu(id,owner_account_id) VALUES(1,1);
 INSERT INTO employees(id,employee_code,name) VALUES(1,'EMP','Driver');
 INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role) VALUES(1,1,'kcadmin','unused','admin','owner_admin');
 INSERT INTO vehicles(id,vehicle_code,registration_number) VALUES(1,'V1','Q123'),(2,'V2','Q456');
 INSERT INTO customers(id,jodoo_customer_id,name,created_at) VALUES(1,'C1','Customer','2026-09-14T16:01:00Z');
 INSERT INTO branches(id,jodoo_branch_id,branch_name,customer_id,created_at) VALUES(1,'B1','Branch One',1,'2026-09-14T16:02:00Z'),(2,'B2','Branch Two',1,'2026-09-10T00:00:00Z');
 INSERT INTO dispatches(id,dispatch_date,vehicle_id,driver_id) VALUES(1,'2026-09-15',1,1),(2,'2026-09-15',2,1);
 INSERT INTO dispatch_days(id,weekly_plan_id,dispatch_date) VALUES(1,1,'2026-09-15');
 INSERT INTO dispatch_trips(id,dispatch_day_id,dispatch_id,execution_status,started_at) VALUES(1,1,1,'in_progress','2026-09-15T08:00:00+08:00'),(2,1,2,'not_started',NULL);
 ALTER TABLE dispatch_stops ADD COLUMN completion_outcome TEXT;
 INSERT INTO dispatch_stops(id,dispatch_id,branch_id,stop_sequence,service_date,dispatch_trip_id,status,completion_outcome) VALUES(1,1,1,1,'2026-09-15',1,'completed','completed'),(2,1,2,2,'2026-09-15',1,'completed','no_goods_notice');
 INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,created_by_name_snapshot,created_at) VALUES(1,'expense',-15000,'2026-09-15','Office','2026-09-15T12:00:00+08:00'),(1,'top_up',90000,'2026-09-15','Office','2026-09-15T12:00:00+08:00');
 INSERT INTO admin_expense_records(service_date,category,description,amount_cents,payment_method,created_by_name_snapshot,created_at) VALUES('2026-09-15','Repair','repair',5000,'Cash','Office','2026-09-15T10:00:00+08:00');
 INSERT INTO audit_logs(action,entity_type,entity_id,before_json,after_json,created_at) VALUES('changed','branch','1','{"name":"Old"}','{"name":"New","password":"secret"}','2026-09-14T16:01:00Z');
 INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,before_json,after_json,created_at) VALUES(1,'1','move','dispatch_stop','1','{"service_date":"2026-09-13"}','{"service_date":"2026-09-16","total_cents":99999}','2026-09-14 16:02:00');
 `)
 const bill=db.prepare(`INSERT INTO purchase_bills(id,bill_number,dispatch_stop_id,dispatch_trip_id,dispatch_day_id,branch_id,driver_employee_id,vehicle_id,service_date,customer_name_snapshot,branch_code_snapshot,branch_name_snapshot,driver_name_snapshot,vehicle_code_snapshot,payment_method,weight_method,print_choice,subtotal_cents,total_cents,status,issued_at) VALUES(?,?,?,1,1,?,1,1,'2026-09-15','Customer','B','Branch','Driver','V1',?,'on_site','no_print',?,?,?,'2026-09-15T10:00:00+08:00')`)
 bill.run(1,'P1',1,1,'Cash',3000,3000,'issued');bill.run(2,'P2',3,1,'Credit',2000,2000,'issued');bill.run(3,'P3',1,1,'Cash',9900,9900,'voided')
 db.exec(`INSERT INTO purchase_bill_items(purchase_bill_id,product_id,product_code_snapshot,product_name_snapshot,unit_snapshot,quantity,unit_price_cents,line_total_cents) VALUES(1,1,'OCC','OCC','kg',100,20,2000),(1,2,'OTHER','OTHER','kg',50,20,1000),(2,3,'BOX','BOX','piece',2,1000,2000),(3,1,'OCC','OCC','kg',495,20,9900)`)
 return db
}
const owner={id:1,role:'owner_admin'}
test('disabled or inactive pinned owners lose privileged reports and grant authority',()=>{
 const db=fixture();try{
  assert.equal(reportAccess(db,owner).owner,true)
  db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=1')
  assert.equal(reportAccess(db,owner).owner,false);assert.equal(reportAccess(db,owner).full,false)
  assert.throws(()=>assertReportGrantChange(db,owner,[],['daily_report_full']),{statusCode:403})
  db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=1;UPDATE employees SET employment_status='inactive' WHERE id=1")
  assert.equal(reportAccess(db,owner).owner,false);assert.equal(reportAccess(db,owner).finance,false)
  assert.throws(()=>assertReportGrantChange(db,owner,['daily_report_finance'],[]),{statusCode:403})
  assert.equal(db.prepare('SELECT owner_account_id FROM company_menu').get().owner_account_id,1)
 }finally{db.close()}
})
test('totals do not multiply multi-line bills; exclude voids, non-kg units, topups and unstarted vehicles',()=>{const db=fixture();const before=db.prepare('SELECT total_changes() n').get().n,r=dailyReport(db,owner,'2026-09-15');assert.equal(r.summary.purchaseCents,5000);assert.equal(r.summary.cashCents,3000);assert.equal(r.summary.creditCents,2000);assert.equal(r.summary.weightKg,150);assert.equal(r.summary.collectedBranches,1);assert.equal(r.summary.vehicles,1);assert.equal(r.summary.trips,1);assert.equal(r.summary.noGoodsBranches,1);assert.equal(r.summary.expenseCents,20000);assert.equal(r.summary.topupCents,90000);assert.equal(r.summary.customers,1);assert.equal(db.prepare('SELECT total_changes() n').get().n,before);db.close()})
test('business dates and operation dates are separate and use Kuching midnight',()=>{const db=fixture();const r=dailyReport(db,owner,'2026-09-15');assert.equal(r.sections.changes.length,2);assert.equal(r.sections.changes.find(r=>r.kind==='dispatch_change_logs').detail.before_json.service_date,'2026-09-13');assert.equal(r.sections.changes.find(r=>r.kind==='audit_logs').detail.after_json.password,undefined);assert.equal(dailyReport(db,owner,'2026-09-14').sections.changes.length,0);db.close()})
test('ordinary roles and unverified owner roles need explicit report grants; revocation takes immediate effect',()=>{const db=fixture();for(const role of ['office','supervisor','operations_admin','owner_admin']){const r=dailyReport(db,{id:2,role},'2026-09-15');assert.equal(r.access.full,false);assert.equal(r.summary.purchaseCents,undefined);assert.equal(r.sections.bills,undefined);assert.ok(r.sections.goods.every(r=>r.amountCents==null));assert.ok(!JSON.stringify(r.sections.changes).includes('99999'))}assert.throws(()=>dailyReport(db,{id:1,role:'driver'},'2026-09-15'),{statusCode:403});db.prepare("INSERT INTO auth_account_permissions(account_id,permission,granted_by) VALUES(2,'daily_report_finance','Owner')").run();assert.equal(reportAccess(db,{id:2,role:'office'}).finance,true);assert.equal(reportAccess(db,{id:2,role:'office'}).full,false);db.exec('DELETE FROM auth_account_permissions');assert.equal(reportAccess(db,{id:2,role:'office'}).finance,false);assert.throws(()=>dailyReport(db,owner,'2026-02-30'),{statusCode:400});db.close()})
test('sanitizer excludes nested credentials and evidence paths',()=>{assert.deepEqual(safeDetails({password:'x',nested:[{token:'y',storage_key:'z',name:'A'}]}),{nested:[{name:'A'}]})})
test('sales delivery and settlement dates stay distinct; review uses actual approved date and route decisions are counted',()=>{const db=fixture();db.exec(`INSERT INTO sales_settlements(buyer_id,buyer_name,vehicle_id,vehicle_plate,bill_number,bill_key,settlement_date,lines_json,total_cents,storage_key,content_type,created_by) VALUES(1,'Buyer',1,'Q123','S1','S1','2026-09-15','[{"deliveryDate":"2026-09-14","weightKg":100,"unitPrice":0.30}]',3000,'private','image/png','Office');INSERT INTO driver_date_requests(id,dispatch_stop_id,employee_id,source_date,target_date,reason,status,requested_at,reviewed_at,reviewed_by) VALUES(1,1,1,'2026-09-13','2026-09-16','closed','approved','2026-09-13T08:00:00+08:00','2026-09-15T09:00:00+08:00','Boss');INSERT INTO driver_date_reviews(request_id,branch_id,approved_date,route_number,scope) VALUES(1,1,'2026-09-17',2,'once');INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,created_at) VALUES(1,'Boss','route_approved','daily_route','2','2026-09-15T08:00:00+08:00');`);const r=dailyReport(db,owner,'2026-09-15');assert.equal(r.summary.salesCents,3000);assert.equal(r.summary.deliveredKg,0);assert.equal(r.summary.approvals,2);assert.equal(r.summary.rescheduledBranches,1);assert.equal(r.sections.approvals.find(r=>r.kind==='driver_date_requests').detail.approvedDate,'2026-09-17');const yesterday=dailyReport(db,owner,'2026-09-14');assert.equal(yesterday.summary.salesCents,0);assert.equal(yesterday.summary.deliveredKg,100);assert.equal(yesterday.sections.deliveries[0].detail.paymentStatus,'not_recorded');db.close()})

test("a caller owner role without a database grant cannot change report grants, including revocation",()=>{const db=fixture();assert.throws(()=>assertReportGrantChange(db,{id:2,role:"owner_admin"},[],["daily_report_full"]),{statusCode:403});assert.throws(()=>assertReportGrantChange(db,{id:2,role:"owner_admin"},["daily_report_full"],[]),{statusCode:403});assert.throws(()=>assertReportGrantChange(db,{id:2,role:"owner_admin"},[],[" daily_report_full "]),{statusCode:403});assert.doesNotThrow(()=>assertReportGrantChange(db,owner,[],["daily_report_full"]));assert.doesNotThrow(()=>assertReportGrantChange(db,{id:2,role:"owner_admin"},["daily_report_full"],["daily_report_full","employee_manage"]));db.close()})

test('cancelled date-change stops show original request and actual approval without rewriting history',()=>{
 const db=fixture();db.exec(`UPDATE dispatch_stops SET status='cancelled',override_note='driver_date_approved',override_reason='Ok' WHERE id=1;
 INSERT INTO driver_date_requests(id,dispatch_stop_id,employee_id,source_date,target_date,reason,status,requested_at,reviewed_at,review_reason) VALUES(1,1,1,'2026-09-15','2026-09-16','Sebab hari hujan','approved','2026-09-15T09:00:00+08:00','2026-09-16T09:00:00+08:00','Ok');
 INSERT INTO driver_date_reviews(request_id,branch_id,approved_date,route_number,scope) VALUES(1,1,'2026-09-17',2,'once');
 UPDATE dispatch_stops SET status='cancelled',override_reason='Manual cancellation' WHERE id=2;`);
 const before=db.prepare('SELECT total_changes() n').get().n;
 const report=dailyReport(db,owner,'2026-09-15'),detail=report.sections.stops.find(r=>r.id==='1').detail;
 assert.equal(detail.reason,'Sebab hari hujan');assert.equal(detail.reviewReason,'Ok');assert.equal(detail.approvedDate,'2026-09-17');assert.equal(detail.targetDate,'2026-09-16');
 assert.equal(report.sections.stops.find(r=>r.id==='2').detail.reason,'Manual cancellation');assert.equal(db.prepare('SELECT total_changes() n').get().n,before);db.close();
})

test('vehicle matrix includes unstarted assignments and attributes branch counts and kg without multiplying bills',()=>{
 const db=fixture();db.exec(`INSERT INTO vehicles(id,vehicle_code,registration_number) VALUES(3,'V3','Q789');INSERT INTO dispatches(id,dispatch_date,vehicle_id,driver_id) VALUES(3,'2026-09-15',3,1);`);
 const r=dailyReport(db,owner,'2026-09-15');assert.equal(r.sections.vehicles.length,3);
 const first=r.sections.vehicles.find(v=>v.id==='1'),idle=r.sections.vehicles.find(v=>v.id==='3');
 assert.equal(first.quantity,150);assert.equal(first.detail.plannedBranches,2);assert.equal(first.detail.collectedBranches,1);assert.equal(first.detail.noGoodsBranches,1);assert.equal(first.detail.cancelledBranches,0);assert.equal(first.detail.trips,1);
 assert.equal(idle.status,'not_started');assert.equal(idle.quantity,0);assert.equal(idle.detail.plannedBranches,0);assert.equal(r.summary.vehicles,1);assert.equal(r.sections.stops[0].detail.vehicleId,1);db.close();
})

test('lifecycle cleanup is excluded from operational cancellations while manual cancellations and history remain',()=>{
 const db=fixture();
 db.exec(`UPDATE dispatch_stops SET status='cancelled',completion_outcome=NULL,superseded_reason='branch_lifecycle_sync' WHERE id=2;
 INSERT INTO dispatch_stops(id,dispatch_id,branch_id,stop_sequence,service_date,dispatch_trip_id,status,override_reason) VALUES(4,2,1,1,'2026-09-15',2,'cancelled','Manual cancellation');
 INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,created_at) VALUES(1,'Boss','branch_lifecycle_synced','dispatch_stop','2','2026-09-15T09:00:00+08:00');`);
 const before=db.prepare('SELECT total_changes() n').get().n;
 const r=dailyReport(db,owner,'2026-09-15');
 assert.equal(r.summary.cancelledBranches,1);
 assert.equal(r.sections.vehicles.find(v=>v.id==='1').detail.cancelledBranches,0);
 assert.equal(r.sections.vehicles.find(v=>v.id==='2').detail.cancelledBranches,1);
 assert.deepEqual(r.sections.stops.filter(s=>s.status==='cancelled').map(s=>s.id),['4']);
 assert.ok(r.sections.changes.some(s=>s.detail.change_type==='branch_lifecycle_synced'));
 assert.equal(db.prepare('SELECT superseded_reason FROM dispatch_stops WHERE id=2').get().superseded_reason,'branch_lifecycle_sync');
 assert.equal(db.prepare('SELECT total_changes() n').get().n,before);
 assert.equal(r.summary.weightKg,150);
 db.close();
});

test('branch drill-down groups actual branches and excludes unrelated IDs; decisions share summary rows across midnight',()=>{
 const db=fixture();db.exec(`INSERT INTO dispatch_change_logs(dispatch_day_id,actor,change_type,entity_type,entity_id,created_at) VALUES(1,'Boss','route_approved','daily_route','67','2026-09-14 16:00:00'),(1,'Boss','route_approved','daily_route','66','2026-09-15T23:59:59+08:00'),(1,'Boss','route_approved','daily_route','68','2026-09-15T16:00:00Z');`)
 const r=dailyReport(db,owner,'2026-09-15')
 assert.equal(r.summary.changedBranches,1)
 assert.equal(r.sections.changedBranches.length,1)
 assert.equal(r.sections.changedBranches[0].name,'Branch One')
 assert.equal(r.sections.changedBranches[0].detail.changes.length,2)
 assert.equal(r.summary.approvals,2)
 assert.equal(r.sections.decisions.length,2)
 assert.deepEqual(r.sections.decisions.map(r=>r.name),['67','66']);assert.ok(r.sections.decisions.every(r=>r.detail.nameType==='route'))
 db.close()
})

test('orphan special GPS uses temporary customer name and linked GPS exposes public branch code',()=>{
 const db=fixture()
 db.exec(`INSERT INTO special_collection_requests(id,request_type,temporary_customer_name,requested_collection_date,created_by,dedupe_key) VALUES(100,'potential_new','Temporary Shop','2026-09-15','Driver','gps-test');
 INSERT INTO temporary_locations(special_request_id,branch_id,latitude,longitude,location_source,verification_status,captured_at) VALUES(100,NULL,1,110,'device','pending_supervisor','2026-09-14 01:00:00'),(100,1,1,110,'device','pending_supervisor','2026-09-14 01:00:00');`)
 const gps=dailyReport(db,{id:1,role:'owner_admin'},'2026-09-15').sections.approvals.filter(r=>r.kind==='gps')
 assert.ok(gps.some(r=>r.name==='Temporary Shop'))
 assert.ok(gps.some(r=>r.name==='Branch One'&&r.detail.branchCode==='B1'))
 db.close()
})


test('full administrator reads financial reports and manages grants without replacing the pinned owner',()=>{
 const db=fixture();try{
  db.exec("INSERT INTO employees(id,employee_code,name,employment_status) VALUES(2,'ADMIN2','Full Admin','active');INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,is_active) VALUES(2,2,'fulladmin','unused','admin','owner_admin',1)")
  const admin={id:2,role:'owner_admin'},report=dailyReport(db,admin,'2026-09-15')
  assert.equal(report.access.full,true);assert.equal(report.access.finance,true);assert.equal(report.summary.purchaseCents,5000)
  assert.doesNotThrow(()=>assertReportGrantChange(db,admin,[],['daily_report_full','daily_report_finance']))
  assert.doesNotThrow(()=>assertReportGrantChange(db,admin,['daily_report_full'],[]))
  assert.equal(db.prepare('SELECT owner_account_id FROM company_menu WHERE id=1').get().owner_account_id,1)
  db.exec("UPDATE auth_accounts SET system_role='operations_admin' WHERE id=2")
  assert.equal(reportAccess(db,admin).full,false)
  assert.throws(()=>assertReportGrantChange(db,admin,[],['daily_report_full']),{statusCode:403})
  db.exec("UPDATE auth_accounts SET system_role='owner_admin',is_active=0 WHERE id=2")
  assert.equal(reportAccess(db,admin).full,false)
  db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=2;UPDATE employees SET employment_status='inactive' WHERE id=2")
  assert.equal(reportAccess(db,admin).full,false)
 }finally{db.close()}
})

test('document corrections appear once on the correction date while original-day totals and approval history remain accurate',()=>{
 const db=fixture(),admin={...owner,employeeName:'Administrator'}
 try{
  db.exec(expenseCorrectionSchema+expenseRequestSchema)
  ensureDocumentCorrectionSchema(db);ensureAdminExpenseCorrectionSchema(db)
  db.exec("UPDATE cash_float_transactions SET proof_storage_key='private/receipt.png' WHERE id=1")
  const purchase=getPurchaseCorrection(2,admin,db)
  correctPurchaseBill(2,{reviewToken:purchase.reviewToken,requestKey:'report-purchase-0001',reason:'Verified original quantity',confirmed:true,items:purchase.items.map(i=>({id:i.id,quantity:3,unitPrice:i.unitPrice})),weightMethod:purchase.bill.weightMethod,printChoice:purchase.bill.printChoice},admin,db)
  const amount=readAdminExpenseCorrection(db,admin,'employee-1')
  correctAdminExpense(db,admin,'employee-1',{revision:amount.revision,requestKey:'report-expense-amount',reason:'Verified receipt amount',confirmed:true,confirmedCashPayment:true,changes:{amount:'160.00'}})
  const metadata=readAdminExpenseCorrection(db,admin,'employee-1')
  correctAdminExpense(db,admin,'employee-1',{revision:metadata.revision,requestKey:'report-expense-details',reason:'Correct receipt information',confirmed:true,changes:{category:'Other',description:'Stationery',companyName:'Paper Shop',referenceNumber:'INV-1',tinNumber:'private-tax-id'}})
  const oldHistory=expenseCorrectionHistory(db,admin,'employee-1')
  const request=requestExpenseCorrection(db,admin,'employee-1',{amount:'170.00',expectedAmountCents:16000,revision:oldHistory.revision,reason:'Second receipt adjustment'})
  decideExpenseCorrection(db,admin,request.requestId,'approve',{reason:'Verified'})
  const correctionDate=db.prepare("SELECT date(created_at,'+8 hours') day FROM purchase_bill_corrections LIMIT 1").get().day
  const report=dailyReport(db,admin,correctionDate),changes=report.sections.changes
  const purchaseChange=changes.find(r=>r.kind==='purchase_bill_corrections')
  assert.equal(purchaseChange.name,'P2 · Branch One')
  assert.equal(purchaseChange.detail.serviceDate,'2026-09-15')
  assert.equal(purchaseChange.detail.before_json.bill.total_cents,2000)
  assert.equal(purchaseChange.detail.after_json.bill.total_cents,3000)
  const expenses=changes.filter(r=>r.kind==='admin_expense_corrections')
  assert.equal(expenses.length,2)
  assert.ok(expenses.every(r=>r.name==='employee-1'&&r.detail.serviceDate==='2026-09-15'))
  assert.equal(changes.filter(r=>r.kind==='expense_amount_corrections').length,1)
  assert.equal(changes.find(r=>r.kind==='expense_amount_corrections').detail.new_amount_cents,17000)
  assert.ok(report.sections.approvals.some(r=>r.kind==='expense_correction_requests'&&r.status==='approved'))
  assert.equal(db.prepare('SELECT COUNT(*) n FROM expense_amount_corrections').get().n,2)
  assert.ok(!JSON.stringify(changes).includes('private/receipt.png'))
  assert.ok(!JSON.stringify(changes).includes('private-tax-id'))
  const original=dailyReport(db,admin,'2026-09-15')
  assert.equal(original.summary.creditCents,3000);assert.equal(original.summary.purchaseCents,6000);assert.equal(original.summary.expenseCents,22000)
  assert.equal(original.sections.changes.filter(r=>r.kind==='purchase_bill_corrections'||r.kind==='admin_expense_corrections').length,correctionDate==='2026-09-15'?3:0)
  const office=dailyReport(db,{id:2,role:'office'},correctionDate)
  assert.ok(!office.sections.changes.some(r=>['purchase_bill_corrections','admin_expense_corrections','expense_amount_corrections'].includes(r.kind)))
 }finally{db.close()}
})
