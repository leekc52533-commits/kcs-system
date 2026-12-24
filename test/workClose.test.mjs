import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {driverArrangementSchemaSql} from '../server/migrationV64.mjs'
import {customerPickupSchemaSql} from '../server/migrationV63.mjs'
import {outstandingClosures,driverClosures,submitPriorTrip} from '../server/previousTripClose.mjs'
import {schemaSql} from '../server/schema.mjs'
import {applyV28Migration} from '../server/migrationV28.mjs'
import {seedV22MasterData} from '../server/migrationV22.mjs'
import {approveDay,generateWeek,saveDraftAdjustments} from '../server/dispatchService.mjs'
import {arriveAtStop,completeDriverStop,startDriverTrip,deferDriverStop} from '../server/driverExecutionService.mjs'
import {createPurchaseBill} from '../server/purchaseBillingService.mjs'

const date='2026-11-16',now=new Date('2026-11-16T01:00:00Z'),context={employeeId:1,role:'driver',today:date,now}

function fixture(){
  const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+schemaSql+driverArrangementSchemaSql+customerPickupSchemaSql);applyV28Migration(db);seedV22MasterData(db)
  db.prepare("INSERT INTO areas(jodoo_area_id,name) VALUES('A','A')").run()
  db.prepare("INSERT INTO customers(jodoo_customer_id,name,payment_type,default_payment_type) VALUES('C1','Cash Company','Cash','Cash'),('C2','Credit Company','Credit','Credit')").run()
  db.prepare("INSERT INTO branches(jodoo_branch_id,customer_id,area_id,branch_name,address,latitude,longitude,payment_type) VALUES('B1',1,1,'Cash Branch','A',3.1,101.6,'Cash'),('B2',2,1,'Credit Branch','B',3.1,101.6,'Credit')").run()
  db.prepare("INSERT INTO branch_schedules(jodoo_schedule_id,branch_id,source_branch_id,frequency,days_of_week) VALUES('S1',1,'B1','Weekly','Monday'),('S2',2,'B2','Weekly','Monday')").run()
  db.prepare("INSERT INTO vehicles(vehicle_code,status,operational_status) VALUES('V','available','active')").run()
  db.prepare("INSERT INTO employees(employee_code,name,job_role,employment_status,is_active) VALUES('D','Driver','Driver','active',1)").run()
  const product=db.prepare("SELECT id,material_id FROM material_products WHERE product_code='OCC'").get(),level=db.prepare("INSERT INTO material_price_levels(material_id,product_id,price_amount,price_cents,effective_date,is_fixed) VALUES(?,?,0.20,20,'2026-01-01',1)").run(product.material_id,product.id)
  for(const customerId of [1,2])db.prepare('INSERT INTO customer_product_pricing(customer_id,product_id,standard_price_level_id) VALUES(?,?,?)').run(customerId,product.id,Number(level.lastInsertRowid))
  for(const branchId of [1,2])db.prepare('INSERT OR IGNORE INTO branch_product_availability(branch_id,product_id,is_selectable) VALUES(?,?,1)').run(branchId,product.id)
  generateWeek({startDate:date},db);const stops=db.prepare('SELECT id FROM dispatch_stops ORDER BY id').all().map(row=>row.id)
  saveDraftAdjustments({adjustments:stops.map(stopId=>({stopId,vehicleId:1,tripNumber:1})),reason:'test',changedBy:'test'},db);db.prepare('UPDATE dispatches SET driver_id=1').run();approveDay(date,{approvedBy:'Supervisor',reason:'ready'},db)
  const tripId=db.prepare('SELECT id FROM dispatch_trips WHERE EXISTS(SELECT 1 FROM dispatch_stops WHERE dispatch_trip_id=dispatch_trips.id)').get().id;startDriverTrip(tripId,context,db)
  return{db,tripId,stops,productId:product.id}
}
const arrive=(db,id)=>arriveAtStop(id,{latitude:3.1001,longitude:101.6001,accuracy:10,captured_at:'2026-11-16T00:59:30Z'},context,db)

import {searchPickupCustomers,pickupCustomerDetails,collectExistingCustomer,listExistingPickups,listCustomerTransfers,reviewCustomerTransfer} from '../server/existingCustomerPickupService.mjs'
import {applyV63Migration} from '../server/migrationV63.mjs'
const manager={role:'supervisor',employeeId:1,employeeName:'Supervisor',today:date},other={...context,employeeId:2}
function twoCars(){
 const f=fixture(),{db,tripId,stops}=f,t=db.prepare('SELECT * FROM dispatch_trips WHERE id=?').get(tripId)
 db.exec("INSERT INTO employees(employee_code,name,job_role,employment_status,is_active) VALUES('D2','Other Driver','Driver','active',1); INSERT INTO vehicles(vehicle_code,registration_number,status,operational_status) VALUES('V2','ABC222','available','active');")
 const dispatchId=Number(db.prepare("INSERT INTO dispatches(dispatch_date,vehicle_id,driver_id,status) VALUES(?,2,2,'in_progress')").run(date).lastInsertRowid)
 const targetId=Number(db.prepare("INSERT INTO dispatch_trips(dispatch_day_id,dispatch_id,trip_number,execution_status,started_at,started_by_employee_id) VALUES(?,?,1,'in_progress',?,2)").run(t.dispatch_day_id,dispatchId,now.toISOString()).lastInsertRowid)
 db.prepare('UPDATE dispatch_stops SET dispatch_id=?,dispatch_trip_id=?,route_number=2 WHERE id=?').run(dispatchId,targetId,stops[1])
 return {...f,targetId}
}

import {getWorkClose,requestWorkClose,listWorkClose,listWorkCloseHistory,reviewWorkClose} from '../server/workCloseService.mjs'
function setup(){const f=fixture();f.db.exec("INSERT INTO weekly_route_plans(name,source_name,created_by) VALUES('Current','Test','Supervisor');INSERT INTO weekly_route_definitions(plan_id,route_number,display_name) VALUES(1,1,'One'),(1,2,'Two');UPDATE dispatch_stops SET route_number=CASE WHEN branch_id=1 THEN 1 ELSE 2 END");return f}
function submit(f){const data=getWorkClose(f.tripId,context,f.db);return requestWorkClose(f.tripId,{version:data.version,reasons:data.stops.map(s=>({stopId:s.id,reason:'Could not return'}))},context,f.db)}
// Fixture for requests created by versions that did not yet require per-customer reasons.
function submitLegacy(f,ctx=context){const data=getWorkClose(f.tripId,ctx,f.db);const r=f.db.prepare('INSERT INTO trip_work_close_requests(trip_id,employee_id,service_date,reason,submitted_stops_json) VALUES(?,?,?,?,?)').run(f.tripId,ctx.employeeId,ctx.today,'Legacy report',JSON.stringify(data.stops));return{id:Number(r.lastInsertRowid),status:'pending'}}
function review(f,r,actions,ctx=manager){return reviewWorkClose(r.id,{decision:'approved',reason:'Arranged outstanding customers',version:listWorkClose(ctx,f.db).find(x=>x.id===r.id).version,actions},ctx,f.db)}
function moves(f){return getWorkClose(f.tripId,context,f.db).stops.map(s=>({stopId:s.id,kind:'reschedule',targetDate:'2026-11-17',routeNumber:s.routeNumber}))}
test('one request covers both routes, requires active assigned driver and is idempotent',()=>{
 const f=setup(),{db}=f;try{
 assert.throws(()=>getWorkClose(f.tripId,other,db),{code:'PERMISSION_DENIED'})
 assert.throws(()=>getWorkClose(f.tripId,{...context,role:'crew'},db),{code:'PERMISSION_DENIED'})
 assert.throws(()=>listWorkClose(context,db),{code:'PERMISSION_DENIED'})
 assert.throws(()=>requestWorkClose(f.tripId,{reason:'x',version:'old'},context,db),{code:'WORK_CLOSE_STALE'})
 const r=submit(f);assert.equal(submit(f).id,r.id);assert.equal(listWorkClose(manager,db)[0].stops.length,2)
 assert.deepEqual(new Set(getWorkClose(f.tripId,context,db).stops.map(s=>s.routeNumber)),new Set([1,2]))
 assert.equal(db.prepare('SELECT COUNT(*) n FROM trip_work_close_requests').get().n,1)
 }finally{db.close()}
})
test('direct approval needs no reason or actions, preserves all stops and schedules, and is retry safe',()=>{
 const f=setup(),{db}=f;try{
 const before=db.prepare('SELECT * FROM dispatch_stops').all(),schedules=db.prepare('SELECT * FROM branch_schedules').all(),r=submit(f)
 assert.throws(()=>reviewWorkClose(r.id,{decision:'approved'},context,db),{code:'PERMISSION_DENIED'})
 const payload={decision:'approved',version:listWorkClose(manager,db)[0].version}
 reviewWorkClose(r.id,payload,manager,db)
 assert.equal(db.prepare('SELECT execution_status FROM dispatch_trips WHERE id=?').get(f.tripId).execution_status,'completed')
 assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').all(),before)
 assert.deepEqual(db.prepare('SELECT * FROM branch_schedules').all(),schedules)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM driver_date_requests').get().n,0)
 const approved=db.prepare('SELECT * FROM trip_work_close_requests').get()
 assert.equal(approved.review_reason,'');assert.equal(approved.actions_json,'[]')
 assert.equal(reviewWorkClose(r.id,payload,manager,db).idempotent,true)
 assert.deepEqual(db.prepare('SELECT * FROM trip_work_close_requests').get(),approved)
 }finally{db.close()}
})
test('stale approval changes neither trip nor request',()=>{
 const f=setup(),{db}=f;try{const r=submit(f)
 assert.throws(()=>reviewWorkClose(r.id,{decision:'approved',version:'old'},manager,db),{code:'WORK_CLOSE_STALE'})
 assert.equal(db.prepare('SELECT execution_status FROM dispatch_trips WHERE id=?').get(f.tripId).execution_status,'in_progress')
 assert.equal(db.prepare('SELECT status FROM trip_work_close_requests').get().status,'pending')
 }finally{db.close()}
})
test('approval allows billed and arrived stops without rewriting bills, stops or cash',()=>{
 const f=setup(),{db}=f;try{const r=submit(f),old=listWorkClose(manager,db)[0]
 arrive(db,f.stops[0]);createPurchaseBill(f.stops[0],{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:100}]},context,db)
 const stops=db.prepare('SELECT * FROM dispatch_stops').all(),bills=db.prepare('SELECT * FROM purchase_bills').all(),cash=db.prepare('SELECT * FROM cash_float_transactions').all()
 assert.throws(()=>reviewWorkClose(r.id,{decision:'approved',version:old.version},manager,db),{code:'WORK_CLOSE_STALE'})
 reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
 assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').all(),stops)
 assert.deepEqual(db.prepare('SELECT * FROM purchase_bills').all(),bills)
 assert.deepEqual(db.prepare('SELECT * FROM cash_float_transactions').all(),cash)
 }finally{db.close()}
})
test('pending customer requests do not block work approval and remain pending',()=>{
 const f=setup(),{db}=f;try{const r=submit(f)
 db.prepare('INSERT INTO driver_date_requests(dispatch_stop_id,employee_id,source_date,target_date,reason) VALUES(?,1,?,?,?)').run(f.stops[0],date,'2026-11-17','test')
 const before=db.prepare('SELECT * FROM driver_date_requests').all()
 reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
 assert.deepEqual(db.prepare('SELECT * FROM driver_date_requests').all(),before)
 }finally{db.close()}
})
test('supervisor approves prior-day unstarted work without creating a new schedule',()=>{
 const f=setup(),{db}=f;try{const r=submit(f)
 db.prepare("UPDATE dispatch_trips SET execution_status='not_started' WHERE id=?").run(f.tripId)
 const ctx={...manager,today:'2026-11-17'}
 reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(ctx,db)[0].version},ctx,db)
 assert.equal(db.prepare('SELECT status FROM trip_work_close_requests').get().status,'approved')
 assert.equal(db.prepare('SELECT count(*) n FROM driver_date_requests').get().n,0)
 }finally{db.close()}
})
test('approval never transfers an unfinished customer to another running vehicle',()=>{
 const f=twoCars(),{db}=f;try{const r=submit(f),before=db.prepare('SELECT * FROM dispatch_stops').all()
 reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
 assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').all(),before)
 assert.equal(db.prepare('SELECT execution_status FROM dispatch_trips WHERE id=?').get(f.targetId).execution_status,'in_progress')
 }finally{db.close()}
})

import {applyV77Migration} from '../server/migrationV77.mjs'
test('schema 77 is additive and repeat startup preserves pending work requests and audit',()=>{
 const f=setup(),{db}=f;try{const r=submit(f),before=db.prepare('SELECT * FROM trip_work_close_requests').all(),stopsBefore=db.prepare('SELECT * FROM dispatch_stops').all()
 db.exec('INSERT INTO schema_meta(version) VALUES(76)');applyV77Migration(db);applyV77Migration(db)
 assert.equal(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v,77)
 assert.deepEqual(db.prepare('SELECT * FROM trip_work_close_requests').all(),before)
 assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').all(),stopsBefore)
 assert.equal(submit(f).id,r.id)
 }finally{db.close()}
})

test('reasons submitted before approval remain valid afterwards and collections are not fabricated',()=>{
 const f=setup(),{db}=f,today='2026-11-17',ctx={...context,today}
 try{
  db.prepare("UPDATE dispatch_stops SET override_note='driver_deferred',status='available' WHERE id=?").run(f.stops[1])
  const day=db.prepare('SELECT id FROM dispatch_days WHERE dispatch_date=?').get(today).id
  db.prepare("UPDATE dispatch_days SET status='approved' WHERE id=?").run(day)
  const d=db.prepare("INSERT INTO dispatches(dispatch_date,vehicle_id,driver_id,status) VALUES(?,1,1,'draft')").run(today).lastInsertRowid
  const next=Number(db.prepare("INSERT INTO dispatch_trips(dispatch_day_id,dispatch_id,trip_number) VALUES(?,?,1)").run(day,d).lastInsertRowid)
  db.prepare('INSERT INTO dispatch_stops(dispatch_id,dispatch_trip_id,branch_id,stop_sequence) VALUES(?,?,1,1)').run(d,next)
  assert.throws(()=>startDriverTrip(next,ctx,db),{code:'PRIOR_TRIP_CLOSE_REQUIRED'})
  const [old]=driverClosures(ctx,db);assert.equal(old.stops.length,2)
  const reasons=old.stops.map((s,i)=>({stopId:s.id,reason:['Closed','Could not return'][i]}))
  assert.throws(()=>submitPriorTrip(f.tripId,{reasons:reasons.slice(1)},ctx,db),{code:'WORK_CLOSE_REASON'})
  assert.throws(()=>submitPriorTrip(f.tripId,{reasons},other,db),{code:'WORK_CLOSE_STALE'})
  submitPriorTrip(f.tripId,{reasons},ctx,db)
  assert.equal(startDriverTrip(next,ctx,db).status,'in_progress')
  const item=listWorkClose({...manager,today},db)[0];assert.equal(item.reportedStops[1].driverReason,'Could not return');assert.ok(item.stops.every(s=>s.canArrange))
  reviewWorkClose(item.id,{decision:'approved',reason:'Collect tomorrow',version:item.version,actions:item.stops.map(s=>({stopId:s.id,kind:'reschedule',targetDate:'2026-11-18',routeNumber:s.routeNumber}))},{...manager,today},db)
  assert.equal(listWorkClose(manager,db).length,0)
  assert.deepEqual(driverClosures(ctx,db),[])
  assert.equal(db.prepare('SELECT completed_at FROM dispatch_stops WHERE id=?').get(f.stops[1]).completed_at,null)
 }finally{db.close()}
})
test('driver can close prior trip with no unfinished stops without rewriting collections',()=>{
 const f=setup(),{db}=f,ctx={...context,today:'2026-11-18'}
 try{
  db.prepare("UPDATE dispatch_stops SET status='completed',completed_at='2026-11-16T08:30:00Z' WHERE dispatch_trip_id=?").run(f.tripId)
  assert.equal(driverClosures(ctx,db)[0].stops.length,0)
  assert.equal(submitPriorTrip(f.tripId,{reasons:[]},ctx,db).status,'completed')
  assert.deepEqual(driverClosures(ctx,db),[])
  assert.equal(db.prepare('SELECT completed_at FROM dispatch_stops WHERE id=?').get(f.stops[0]).completed_at,'2026-11-16T08:30:00Z')
 }finally{db.close()}
})
test('approved work still blocks next-day departure until every customer reason is supplied, without a second approval',()=>{
 const f=setup(),{db}=f,today='2026-11-17',ctx={...context,today}
 try{
  db.prepare("UPDATE dispatch_stops SET override_note='driver_deferred' WHERE id=?").run(f.stops[1])
  const r=submitLegacy(f)
  reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
  const tripBefore=db.prepare('SELECT * FROM dispatch_trips WHERE id=?').get(f.tripId),requestBefore=db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(r.id)
  const day=db.prepare('SELECT id FROM dispatch_days WHERE dispatch_date=?').get(today).id
  db.prepare("UPDATE dispatch_days SET status='approved' WHERE id=?").run(day)
  const d=db.prepare("INSERT INTO dispatches(dispatch_date,vehicle_id,driver_id,status) VALUES(?,1,1,'draft')").run(today).lastInsertRowid
  const next=Number(db.prepare('INSERT INTO dispatch_trips(dispatch_day_id,dispatch_id,trip_number) VALUES(?,?,1)').run(day,d).lastInsertRowid)
  db.prepare('INSERT INTO dispatch_stops(dispatch_id,dispatch_trip_id,branch_id,stop_sequence) VALUES(?,?,1,1)').run(d,next)
  assert.throws(()=>startDriverTrip(next,ctx,db),{code:'PRIOR_TRIP_CLOSE_REQUIRED'})
  const [old]=driverClosures(ctx,db);assert.equal(old.tripId,f.tripId)
  const reasons=old.stops.map(s=>({stopId:s.id,reason:'Could not return'}))
  assert.throws(()=>submitPriorTrip(f.tripId,{reasons:reasons.slice(1)},ctx,db),{code:'WORK_CLOSE_REASON'})
  assert.equal(submitPriorTrip(f.tripId,{reasons},ctx,db).status,'approved')
  assert.deepEqual(driverClosures(ctx,db),[])
  assert.equal(startDriverTrip(next,ctx,db).status,'in_progress')
  assert.deepEqual(db.prepare('SELECT * FROM dispatch_trips WHERE id=?').get(f.tripId),tripBefore)
  const after=db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(r.id)
  assert.equal(after.status,'approved');assert.equal(after.reviewed_at,requestBefore.reviewed_at);assert.equal(after.reviewed_by,requestBefore.reviewed_by)
  assert.equal(db.prepare('SELECT count(*) n FROM trip_work_close_requests').get().n,1)
  assert.equal(listWorkCloseHistory(manager,db)[0].reportedStops[1].driverReason,'Could not return')
 }finally{db.close()}
})

test('rollout uses dispatch date: exempt Nov 10, keep its pending request, enforce Nov 11',()=>{
 const f=setup(),{db}=f
 try{
  const day=db.prepare('SELECT dispatch_day_id id FROM dispatch_trips WHERE id=?').get(f.tripId).id
  db.prepare('UPDATE dispatch_days SET dispatch_date=? WHERE id=?').run('2026-11-10',day)
  const legacyCtx={...context,today:'2026-11-10'}
  const version=getWorkClose(f.tripId,legacyCtx,db).version
  const request=submitLegacy(f,legacyCtx)
  assert.deepEqual(driverClosures({...context,today:'2026-11-11'},db),[])
  assert.deepEqual(outstandingClosures(db,'2026-11-12'),[])
  assert.equal(listWorkClose({...manager,today:'2026-11-12'},db)[0].id,request.id)
  assert.equal(db.prepare('SELECT completed_at FROM dispatch_stops WHERE id=?').get(f.stops[0]).completed_at,null)
  db.prepare('UPDATE dispatch_days SET dispatch_date=? WHERE id=?').run('2026-11-11',day)
  assert.deepEqual(driverClosures({...context,today:'2026-11-11'},db),[])
  assert.equal(driverClosures({...context,today:'2026-11-12'},db)[0].tripId,f.tripId)
 }finally{db.close()}
})

import {completePriorCreditBill,getPurchaseBilling} from '../server/purchaseBillingService.mjs'
test('prior close allows only the assigned driver to confirm a missed Credit bill once, without inventing arrival or notifying dispatch of an uncollected customer',()=>{
 const f=setup(),{db}=f,ctx={...context,today:'2026-11-17',now:new Date('2026-11-17T01:00:00Z')},[cash,credit]=f.stops
 const payload={confirmedCollected:true,weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:20}]}
 try{
  assert.throws(()=>completePriorCreditBill(cash,payload,ctx,db),{code:'PRIOR_CREDIT_ONLY'})
  assert.throws(()=>completePriorCreditBill(credit,payload,{...ctx,employeeId:2},db))
  assert.throws(()=>completePriorCreditBill(credit,{...payload,confirmedCollected:false},ctx,db))
  assert.equal(getPurchaseBilling(credit,{...ctx,priorClose:true},db).stop.paymentMethod,'Credit')
  const bill=completePriorCreditBill(credit,payload,ctx,db)
  assert.equal(bill.stopId,credit);assert.equal(bill.serviceDate,date);assert.match(bill.issuedAt,/^2026-11-17/)
  assert.equal(db.prepare('SELECT arrived_at FROM dispatch_stops WHERE id=?').get(credit).arrived_at,null)
  assert.throws(()=>completePriorCreditBill(credit,payload,ctx,db))
  assert.equal(db.prepare('SELECT COUNT(*) n FROM purchase_bills WHERE dispatch_stop_id=?').get(credit).n,1)
  assert.deepEqual(driverClosures(ctx,db)[0].stops.map(s=>s.id),[cash])
 }finally{db.close()}
})
test('prior credit close reuses yesterday’s issued bill and refuses to duplicate a separate backfill',()=>{
 const f=setup(),{db}=f,ctx={...context,today:'2026-11-17'},[cash,credit]=f.stops
 try{
  db.prepare("UPDATE dispatch_stops SET status='completed' WHERE id=?").run(cash)
  arrive(db,credit)
  const first=createPurchaseBill(credit,{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:12}]},context,db)
  db.prepare('UPDATE purchase_bills SET dispatch_stop_id=NULL WHERE id=?').run(first.id)
  assert.throws(()=>completePriorCreditBill(credit,{confirmedCollected:true},ctx,db),{code:'BACKFILL_DUPLICATE'})
  db.prepare('UPDATE purchase_bills SET dispatch_stop_id=? WHERE id=?').run(credit,first.id)
  assert.equal(getPurchaseBilling(credit,{...ctx,priorClose:true},db).bill.billNumber,first.billNumber)
  assert.equal(completePriorCreditBill(credit,{confirmedCollected:true},ctx,db).id,first.id)
  assert.equal(db.prepare('SELECT count(*) n FROM purchase_bills').get().n,1)
 }finally{db.close()}
})

import {getWorkCloseCollection,confirmWorkCloseCollection} from '../server/workCloseCollection.mjs'
test('supervisor reviews existing bill and completes only its original stop once, preserving bills, GPS, cash and service date',()=>{
 const f=setup(),{db}=f,[cash,credit]=f.stops,r=submit(f)
 try{
  db.prepare("UPDATE dispatch_stops SET status='completed' WHERE id=?").run(cash)
  arrive(db,credit)
  const bill=createPurchaseBill(credit,{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:12}]},context,db)
  const before=db.prepare('SELECT * FROM dispatch_stops WHERE id=?').get(credit),billsBefore=db.prepare('SELECT * FROM purchase_bills').all()
  const ctx={...manager,today:'2026-11-17',now:new Date('2026-11-17T03:00:00Z')}
  const view=getWorkCloseCollection(r.id,credit,ctx,db),payload={version:view.version,reason:'Verified original bill and collection',confirmedCollected:true}
  assert.equal(view.bills[0].billNumber,bill.billNumber);assert.equal(view.bills[0].items[0].quantity,12);assert.equal(view.blocker,null)
  assert.throws(()=>getWorkCloseCollection(r.id,credit,context,db),{code:'PERMISSION_DENIED'})
  assert.throws(()=>getWorkCloseCollection(r.id,999,ctx,db),{code:'NOT_FOUND'})
  assert.throws(()=>confirmWorkCloseCollection(r.id,credit,payload,context,db),{code:'PERMISSION_DENIED'})
  assert.throws(()=>confirmWorkCloseCollection(r.id,credit,{...payload,confirmedCollected:false},ctx,db),{code:'WORK_CLOSE_CONFIRM'})
  assert.throws(()=>confirmWorkCloseCollection(r.id,credit,{...payload,version:'old'},ctx,db),{code:'WORK_CLOSE_STALE'})
  confirmWorkCloseCollection(r.id,credit,payload,ctx,db)
  const after=db.prepare('SELECT * FROM dispatch_stops WHERE id=?').get(credit)
  assert.equal(after.status,'completed');assert.equal(after.completed_at,ctx.now.toISOString());assert.equal(after.arrived_at,before.arrived_at);assert.equal(after.arrival_latitude,before.arrival_latitude)
  assert.deepEqual(db.prepare('SELECT * FROM purchase_bills').all(),billsBefore)
  assert.equal(confirmWorkCloseCollection(r.id,credit,payload,ctx,db).idempotent,true)
  const logs=db.prepare("SELECT after_json FROM dispatch_change_logs WHERE change_type='supervisor_collection_confirmed'").all();assert.equal(logs.length,1)
  assert.equal(JSON.parse(logs[0].after_json).confirmedBy,manager.employeeId);assert.equal(JSON.parse(logs[0].after_json).serviceDate,date)
  assert.equal(listWorkClose(ctx,db)[0].stops.length,0)
  reviewWorkClose(r.id,{decision:'approved',reason:'Checked',version:listWorkClose(ctx,db)[0].version,actions:[]},ctx,db)
  assert.equal(db.prepare('SELECT execution_status FROM dispatch_trips WHERE id=?').get(f.tripId).execution_status,'completed')
 }finally{db.close()}
})
test('supervisor completion blocks missing proof, voided bills, pending changes and stale bill changes',()=>{
 const f=setup(),{db}=f,[cash]=f.stops,r=submit(f)
 try{
  arrive(db,cash)
  const bill=createPurchaseBill(cash,{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:10}]},context,db)
  const check=(expected)=>{const v=getWorkCloseCollection(r.id,cash,manager,db);assert.equal(v.blocker,expected);assert.throws(()=>confirmWorkCloseCollection(r.id,cash,{version:v.version,reason:'Checked',confirmedCollected:true},manager,db),{code:'WORK_CLOSE_PROTECTED'});return v}
  const v=check('proof')
  db.prepare("UPDATE purchase_bills SET status='voided' WHERE id=?").run(bill.id)
  assert.throws(()=>confirmWorkCloseCollection(r.id,cash,{version:v.version,reason:'Checked',confirmedCollected:true},manager,db),{code:'WORK_CLOSE_STALE'})
  check('bill')
  db.prepare("UPDATE purchase_bills SET status='issued' WHERE id=?").run(bill.id)
  db.prepare('INSERT INTO driver_date_requests(dispatch_stop_id,employee_id,source_date,target_date,reason) VALUES(?,1,?,?,?)').run(cash,date,'2026-11-17','Pending')
  check('approval')
  assert.notEqual(db.prepare('SELECT status FROM dispatch_stops WHERE id=?').get(cash).status,'completed')
 }finally{db.close()}
})
test('cash confirmation requires existing proof, respects pending void, and never posts another cash movement',()=>{
 const f=setup(),{db}=f,[cash]=f.stops,r=submit(f)
 try{
  arrive(db,cash)
  const bill=createPurchaseBill(cash,{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:10}]},context,db)
  db.prepare("INSERT INTO purchase_payment_proofs(purchase_bill_id,uploaded_by_employee_id,storage_key,original_name,content_type,size_bytes,created_at) VALUES(?,1,'proof.jpg','proof.jpg','image/jpeg',1,?)").run(bill.id,now.toISOString())
  db.prepare('INSERT INTO purchase_bill_void_requests(purchase_bill_id,requested_by,requested_name,reason,requested_at) VALUES(?,1,?,?,?)').run(bill.id,'Driver','Check',now.toISOString())
  assert.equal(getWorkCloseCollection(r.id,cash,manager,db).blocker,'approval')
  db.exec("UPDATE purchase_bill_void_requests SET status='rejected'")
  const v=getWorkCloseCollection(r.id,cash,manager,db),before=db.prepare('SELECT * FROM cash_float_transactions').all()
  assert.equal(v.blocker,null)
  confirmWorkCloseCollection(r.id,cash,{version:v.version,reason:'Checked cash proof',confirmedCollected:true},manager,db)
  assert.deepEqual(db.prepare('SELECT * FROM cash_float_transactions').all(),before)
  assert.equal(db.prepare('SELECT payment_status FROM dispatch_stops WHERE id=?').get(cash).payment_status,'verified_for_route')
 }finally{db.close()}
})

test('approved completed trip leaves next-day gate after its final Credit collection, preserving the original approval',()=>{
 const f=setup(),{db}=f,ctx={...context,today:'2026-11-17',now:new Date('2026-11-17T01:00:00Z')},[cash,credit]=f.stops
 try{
  db.prepare("UPDATE dispatch_stops SET status='completed' WHERE id=?").run(cash)
  const first=submitLegacy(f)
  reviewWorkClose(first.id,{decision:'rejected',reason:'Check again'},manager,db)
  const r=submitLegacy(f)
  reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
  const before=db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(r.id),t=db.prepare('SELECT * FROM dispatch_trips WHERE id=?').get(f.tripId)
  assert.equal(driverClosures(ctx,db).length,1)
  assert.deepEqual(driverClosures(ctx,db)[0].stops.map(s=>s.id),[credit])
  completePriorCreditBill(credit,{confirmedCollected:true,weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:12}]},ctx,db)
  assert.deepEqual(driverClosures(ctx,db),[])
  assert.deepEqual(driverClosures({...ctx,today:'2026-11-18'},db),[])
  assert.deepEqual(db.prepare('SELECT * FROM trip_work_close_requests WHERE id=?').get(r.id),before)
  assert.deepEqual(db.prepare('SELECT * FROM dispatch_trips WHERE id=?').get(f.tripId),t)
 }finally{db.close()}
})

test('today requires one trimmed reason per unfinished customer, including billed and deferred stops',()=>{
 const f=setup(),{db}=f
 try{
  arrive(db,f.stops[0]);createPurchaseBill(f.stops[0],{weightMethod:'on_site',printChoice:'no_print',items:[{productId:f.productId,quantity:10}]},context,db)
  db.prepare("UPDATE dispatch_stops SET override_note='driver_deferred' WHERE id=?").run(f.stops[1])
  const data=getWorkClose(f.tripId,context,db),reasons=data.stops.map(s=>({stopId:s.id,reason:' Could not return '})),before=db.prepare('SELECT * FROM dispatch_stops').all(),bills=db.prepare('SELECT * FROM purchase_bills').all()
  for(const invalid of [undefined,[],reasons.slice(1),[reasons[0],reasons[0]],reasons.map((r,i)=>i?{...r,stopId:9999}:r),reasons.map((r,i)=>i?{...r,reason:' \n '}:r),reasons.map((r,i)=>i?{...r,reason:'x'.repeat(501)}:r)]){
   assert.throws(()=>requestWorkClose(f.tripId,{version:data.version,reason:'Whole trip reason is not enough',reasons:invalid},context,db),{code:'WORK_CLOSE_REASON'})
   assert.equal(db.prepare('SELECT COUNT(*) n FROM trip_work_close_requests').get().n,0)
  }
  const r=requestWorkClose(f.tripId,{version:data.version,reasons},context,db)
  const report=getWorkClose(f.tripId,context,db).request.reportedStops
  assert.equal(report.length,2);assert.ok(report.every(s=>s.driverReason==='Could not return'))
  assert.deepEqual(listWorkClose(manager,db)[0].reportedStops,report)
  assert.deepEqual(db.prepare('SELECT * FROM dispatch_stops').all(),before);assert.deepEqual(db.prepare('SELECT * FROM purchase_bills').all(),bills)
  assert.equal(requestWorkClose(f.tripId,{version:data.version,reasons},context,db).id,r.id)
  assert.deepEqual(driverClosures({...context,today:'2026-11-17'},db),[])
  reviewWorkClose(r.id,{decision:'approved',version:listWorkClose(manager,db)[0].version},manager,db)
  assert.deepEqual(driverClosures({...context,today:'2026-11-17'},db),[])
 }finally{db.close()}
})
test('completed customers need no reason and stale stop lists must be refreshed before submitting',()=>{
 const f=setup(),{db}=f
 try{
  const old=getWorkClose(f.tripId,context,db)
  db.prepare("UPDATE dispatch_stops SET status='completed' WHERE id=?").run(f.stops[0])
  assert.throws(()=>requestWorkClose(f.tripId,{version:old.version,reasons:old.stops.map(s=>({stopId:s.id,reason:'No time'}))},context,db),{code:'WORK_CLOSE_STALE'})
  const current=getWorkClose(f.tripId,context,db)
  assert.deepEqual(current.stops.map(s=>s.id),[f.stops[1]])
  requestWorkClose(f.tripId,{version:current.version,reasons:[{stopId:f.stops[1],reason:'No time'}]},context,db)
  assert.deepEqual(listWorkClose(manager,db)[0].reportedStops.map(s=>s.id),[f.stops[1]])
 }finally{db.close()}
})

test('all-history scope includes more than thirty decisions, preserves rejection audit and denies field staff',()=>{
 const f=setup(),{db}=f
 try{
  const insert=db.prepare("INSERT INTO trip_work_close_requests(trip_id,employee_id,service_date,reason,submitted_stops_json,status,reviewed_at,reviewed_by,review_reason) VALUES(?,1,?,'original',?,?,'2026-11-17 01:00:00','Supervisor','review note')")
  for(let i=1;i<=35;i++)insert.run(f.tripId,date,JSON.stringify([{id:i,driverReason:'Original reason'}]),i===35?'rejected':'approved')
  const before=db.prepare('SELECT * FROM trip_work_close_requests ORDER BY id').all()
  assert.equal(listWorkCloseHistory(manager,db).length,30)
  const all=listWorkCloseHistory(manager,db,{all:true});assert.equal(all.length,35)
  assert.equal(all[0].status,'rejected');assert.equal(all[0].reviewedBy,'Supervisor');assert.equal(all[0].reviewReason,'review note')
  assert.equal(all[0].reportedStops[0].driverReason,'Original reason')
  for(const role of ['driver','crew'])assert.throws(()=>listWorkCloseHistory({...context,role},db,{all:true}),{code:'PERMISSION_DENIED'})
  assert.deepEqual(db.prepare('SELECT * FROM trip_work_close_requests ORDER BY id').all(),before)
 }finally{db.close()}
})
