import {lookupCrewTicket,claimCrewTicket} from '../server/crewTicketService.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {schemaSql} from '../server/schema.mjs'
import {startCargoBatch} from '../server/cargoBatchService.mjs'
import {confirmUnloadingWeight} from '../server/unloadingWeightService.mjs'
import {ensureCargoControl,previewCargoCutover,applyCargoCutover,cargoPolicy,pendingCargoInventory,requestCargoTicketReview,reviewCargoTicket,cargoDaysOutstanding,assertCargoDayReady,submitCargoDay,reviewCargoDay,cargoControlContext,cargoRecordForReview,cargoReviewRequired} from '../server/cargoControl.mjs'
import {runCutover} from '../scripts/cargo-cutover-20261223.mjs'
const oldDriver={employeeId:1,role:'driver',today:'2026-09-21'},crew={employeeId:2,role:'crew',today:'2026-09-21'},current={employeeId:3,role:'driver',today:'2026-12-23'},owner={employeeId:4,role:'owner_admin',today:'2026-12-23'}
function fixture(file=':memory:'){
 const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON;'+schemaSql);ensureCargoControl(db)
 db.exec(`INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(1,'D1','Old Driver','Driver','active',1),(2,'C1','Old Crew','crew','active',1),(3,'D2','New Driver','Driver','active',1),(4,'M1','Manager','Manager','active',1);
 INSERT INTO vehicles(id,vehicle_code,registration_number,status,operational_status) VALUES(1,'V1','AAA111','available','active');
 INSERT INTO weekly_dispatch_plans(id,week_start,status) VALUES(1,'2026-09-21','approved');
 INSERT INTO dispatch_days(id,weekly_plan_id,dispatch_date,status) VALUES(1,1,'2026-09-21','in_progress');
 INSERT INTO dispatches(id,dispatch_date,vehicle_id,driver_id,status) VALUES(1,'2026-09-21',1,1,'in_progress');
 INSERT INTO dispatch_trips(id,dispatch_day_id,dispatch_id,trip_number,execution_status) VALUES(1,1,1,1,'in_progress');
 INSERT INTO dispatch_vehicle_assistants(dispatch_day_id,vehicle_id,employee_id) VALUES(1,1,2);`)
 const old=startCargoBatch(db,oldDriver,1);db.prepare("INSERT INTO cargo_batch_members(batch_id,employee_id,name_snapshot,role) VALUES(?,2,'Old Crew','crew')").run(old.id)
 db.exec("UPDATE dispatch_days SET dispatch_date='2026-12-23';UPDATE dispatches SET dispatch_date='2026-12-23',driver_id=3;DELETE FROM dispatch_vehicle_assistants;")
 return{db,old}
}
function record(db,id,who=3,date='2026-12-23'){
 db.prepare(`INSERT INTO unloading_weight_records(id,dispatch_trip_id,dispatch_day_id,vehicle_id,driver_employee_id,service_date,trip_number,vehicle_code_snapshot,registration_number_snapshot,driver_name_snapshot,unloading_location_name_snapshot,photo_storage_key,photo_original_name,photo_content_type,photo_size_bytes,weighed_at) VALUES(?,1,1,1,?,?,1,'V1','AAA111','New Driver','FACTORY',?,'ticket.png','image/png',8,CURRENT_TIMESTAMP)`).run(id,who,date,'unloading-weights/ticket-'+id+'.png')
}
function cutover(db){const p=previewCargoCutover(db,current.today);return applyCargoCutover(db,{cutoffDate:current.today,revision:p.revision},owner)}
const request=(db,id,b,extra={})=>requestCargoTicketReview(db,current,{recordId:id,batchId:b.id,deliveryDate:current.today,ticketNumber:'TN-'+id,weightKg:500,unloadMode:'partial',reason:'Original old load delivered today',...extra})
const approve=(db,q)=>reviewCargoTicket(db,owner,q.id,{decision:'approved',reason:'Photo and original team checked',confirmedParticipants:true})
test('cutover retains old active stock, photos, links and paid snapshots; new load can start independently',()=>{
 const{db,old}=fixture();try{record(db,1);confirmUnloadingWeight(1,{batchId:old.id,weightKg:500,ticketNumber:'TN1',unloadMode:'partial'},current,db)
 db.prepare('INSERT INTO earnings_payments(period_start,employee_id,snapshot_json,actor_id) VALUES(?,?,?,?)').run('2026-09-16',1,JSON.stringify({amount:15,details:[{recordId:1}]}),4)
 const source=JSON.stringify(db.prepare('SELECT * FROM unloading_weight_records').all()),links=JSON.stringify(db.prepare('SELECT * FROM cargo_batch_unloads').all()),paid=JSON.stringify(db.prepare('SELECT * FROM earnings_payments').all())
 assert.equal(cutover(db).inventoryPending,1);assert.equal(db.prepare('SELECT status FROM cargo_batches WHERE id=?').get(old.id).status,'active')
 assert.equal(JSON.stringify(db.prepare('SELECT * FROM unloading_weight_records').all()),source);assert.equal(JSON.stringify(db.prepare('SELECT * FROM cargo_batch_unloads').all()),links);assert.equal(JSON.stringify(db.prepare('SELECT * FROM earnings_payments').all()),paid)
 const b=startCargoBatch(db,current,1);assert.notEqual(b.id,old.id);assert.equal(b.driverName,'New Driver');assert.equal(pendingCargoInventory(db,1).length,1);assert.equal(cargoReviewRequired(db,1),true)
 assert.throws(()=>db.exec("UPDATE cargo_archives SET reason='changed'"));assert.throws(()=>cutover(db),{code:'CARGO_CONTROL_APPLIED'})
 }finally{db.close()}
})
test('stale preview and failed audit roll back the entire cutover',()=>{
 const{db}=fixture();try{const plan=previewCargoCutover(db,current.today);record(db,1);assert.throws(()=>applyCargoCutover(db,{cutoffDate:current.today,revision:plan.revision},owner),{code:'CARGO_CONTROL_STALE'});assert.equal(cargoPolicy(db),null)
 db.exec("CREATE TRIGGER cutover_fail BEFORE INSERT ON cargo_control_audit BEGIN SELECT RAISE(ABORT,'test failure'); END;");assert.throws(()=>cutover(db));assert.equal(cargoPolicy(db),null);assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_archives').get().n,0)
 }finally{db.close()}
})
test('old-load delivery requires review, retains original crew, closes only that old load, and rejects normalized duplicate TN',()=>{
 const{db,old}=fixture();try{cutover(db);const fresh=startCargoBatch(db,current,1);record(db,1)
 assert.throws(()=>confirmUnloadingWeight(1,{batchId:old.id,weightKg:500,ticketNumber:'TN-1',unloadMode:'full'},current,db),{code:'CARGO_REVIEW_REQUIRED'})
 const q=request(db,1,old,{unloadMode:'full'});assert.equal(request(db,1,old).id,q.id);assert.throws(()=>reviewCargoTicket(db,current,q.id,{decision:'approved',reason:'x',confirmedParticipants:true}),{code:'CARGO_DENIED'})
 approve(db,q);approve(db,q);assert.equal(db.prepare('SELECT status FROM cargo_batches WHERE id=?').get(fresh.id).status,'active');assert.equal(db.prepare('SELECT status FROM cargo_batches WHERE id=?').get(old.id).status,'closed');assert.deepEqual(db.prepare('SELECT name_snapshot name FROM cargo_batch_members WHERE batch_id=? ORDER BY employee_id').all(old.id).map(m=>m.name),['Old Driver','Old Crew'])
 assert.equal(pendingCargoInventory(db).length,0);assert.equal(cargoReviewRequired(db,1),false);record(db,2)
 assert.throws(()=>confirmUnloadingWeight(2,{batchId:fresh.id,weightKg:100,ticketNumber:' 1 ',unloadMode:'partial'},current,db),{code:'CARGO_DUPLICATE'});assert.equal(db.prepare('SELECT status FROM unloading_weight_records WHERE id=2').get().status,'pending_confirmation')
 }finally{db.close()}
})
test('stale requests may be returned and resubmitted; paid source cannot be reassigned',()=>{
 const{db,old}=fixture();try{cutover(db);record(db,1);let q=request(db,1,old);db.exec("UPDATE unloading_weight_records SET ocr_text='new reading' WHERE id=1")
 assert.throws(()=>approve(db,q),{code:'CARGO_CONTROL_STALE'});reviewCargoTicket(db,owner,q.id,{decision:'rejected',reason:'Refresh changed record'});q=request(db,1,old)
 db.prepare('INSERT INTO earnings_payments(period_start,employee_id,snapshot_json,actor_id) VALUES(?,?,?,?)').run('2026-09-16',1,JSON.stringify({details:[{recordId:1}]}),4)
 assert.throws(()=>approve(db,q),{code:'CARGO_PAYMENT_LOCKED'});assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_metadata').get().n,0);assert.equal(db.prepare('SELECT status FROM unloading_weight_records WHERE id=1').get().status,'pending_confirmation')
 }finally{db.close()}
})
test('each daily issue needs a reason, approval keeps missing tickets pending and carry-over is separate from tomorrow',()=>{
 const{db}=fixture();try{cutover(db);const fresh=startCargoBatch(db,current,1);record(db,1);assert.throws(()=>assertCargoDayReady(db,current,current.today),{code:'CARGO_DAY_REQUIRED'})
 const [day]=cargoDaysOutstanding(db,3,'2026-12-24');assert.equal(day.items.length,2)
 assert.throws(()=>submitCargoDay(db,current,{...day,items:[]}),{code:'CARGO_CONTROL_REASON'})
 const p={...day,items:day.items.map(i=>({key:i.key,outcome:i.kind==='batch'?'carry':'missing_ticket',reason:'Will deliver remaining stock and provide ticket'}))},q=submitCargoDay(db,current,p);assert.equal(submitCargoDay(db,current,p).id,q.id)
 reviewCargoDay(db,owner,q.id,{decision:'approved',reason:'Reviewed stock and missing slip'});assert.equal(cargoDaysOutstanding(db,3,'2026-12-24').length,0)
 assert.equal(db.prepare('SELECT status FROM unloading_weight_records WHERE id=1').get().status,'pending_confirmation');assert.equal(db.prepare('SELECT status,operational_archived FROM cargo_batches WHERE id=?').get(fresh.id).operational_archived,1)
 db.exec("UPDATE dispatch_days SET dispatch_date='2026-12-24';UPDATE dispatches SET dispatch_date='2026-12-24'");const next=startCargoBatch(db,{...current,today:'2026-12-24'},1);assert.notEqual(next.id,fresh.id)
 record(db,2);assert.equal(cargoDaysOutstanding(db,3,'2026-12-24').length,1)
 }finally{db.close()}
})
test('same-day unloading does not require prior crew registration; review access remains scoped',()=>{
 const{db}=fixture();try{cutover(db);db.exec('INSERT INTO dispatch_vehicle_assistants(dispatch_day_id,vehicle_id,employee_id) VALUES(1,1,2)');const b=startCargoBatch(db,current,1);record(db,1)
 confirmUnloadingWeight(1,{batchId:b.id,weightKg:500,ticketNumber:'TN1',unloadMode:'full'},current,db)
 assert.throws(()=>cargoRecordForReview(db,oldDriver,1),{code:'CARGO_DENIED'});assert.throws(()=>cargoControlContext(db,current,{management:true}),{code:'CARGO_DENIED'});assert.equal(cargoRecordForReview(db,current,1).record.weightKg,500)
 }finally{db.close()}
})
test('cutover CLI verifies full backup and leaves source untouched on missing photo',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'kcs-cutover-')),dbPath=path.join(root,'db.sqlite'),uploads=path.join(root,'uploads'),backupDir=path.join(root,'backup');fs.mkdirSync(uploads);fs.mkdirSync(path.join(uploads,'unloading-weights'))
 const{db}=fixture(dbPath);record(db,1);db.close()
 try{const plan=await runCutover({dbPath});const args={dbPath,uploads,backupDir,revision:plan.revision,actor:'Manager',apply:true,maintenanceStopped:true}
 await assert.rejects(runCutover(args),/photo is missing/);const unchanged=new DatabaseSync(dbPath);assert.equal(cargoPolicy(unchanged),null);unchanged.close();assert.equal(fs.existsSync(backupDir),false)
 fs.writeFileSync(path.join(uploads,'unloading-weights/ticket-1.png'),'TEST PHOTO');const applied=await runCutover(args);assert.equal(applied.applied,true);assert.equal(fs.readFileSync(path.join(backupDir,'uploads/unloading-weights/ticket-1.png'),'utf8'),'TEST PHOTO');const before=new DatabaseSync(path.join(backupDir,'before.sqlite'));assert.equal(cargoPolicy(before),null);before.close()
 const after=new DatabaseSync(dbPath);assert.ok(cargoPolicy(after));assert.equal(after.prepare('SELECT status FROM cargo_batches').get().status,'active');after.close()
 }finally{fs.rmSync(root,{recursive:true,force:true})}
})

test('reviewed reassignment preserves original link and does not make a real current batch unusable',()=>{
 const{db,old}=fixture();try{record(db,1);confirmUnloadingWeight(1,{batchId:old.id,weightKg:500,ticketNumber:'TN-1',unloadMode:'partial'},current,db);const original=JSON.stringify(db.prepare('SELECT * FROM cargo_batch_unloads WHERE record_id=1').get())
 const checked=lookupCrewTicket(db,crew,'1');claimCrewTicket(db,crew,{recordId:1,ticketNumber:'1',revision:checked.revision,confirmed:true})
 cutover(db);const fresh=startCargoBatch(db,current,1),q=request(db,1,fresh);approve(db,q)
 assert.throws(()=>lookupCrewTicket(db,crew,'1'),{code:'CREW_TICKET_NOT_FOUND'});assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_sources WHERE record_id=1').get().n,2);assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,1)
 assert.equal(JSON.stringify(db.prepare('SELECT * FROM cargo_batch_unloads WHERE record_id=1').get()),original);assert.equal(db.prepare('SELECT batch_id FROM cargo_unload_correction_revisions WHERE record_id=1').get().batch_id,fresh.id)
 record(db,2);confirmUnloadingWeight(2,{batchId:fresh.id,weightKg:100,ticketNumber:'TN-2',unloadMode:'partial'},current,db);assert.equal(db.prepare('SELECT status FROM unloading_weight_records WHERE id=2').get().status,'confirmed')
 assert.throws(()=>request(db,2,fresh,{deliveryDate:'2027-01-01'}),{code:'CARGO_CONTROL_DATE'})
 }finally{db.close()}
})
test('read-only preview before additive archive schema has exactly the same revision afterwards',()=>{
 const{db}=fixture();try{db.exec('DROP INDEX cargo_current_vehicle; ALTER TABLE cargo_batches DROP COLUMN operational_archived;');const before=previewCargoCutover(db,current.today);ensureCargoControl(db);assert.equal(previewCargoCutover(db,current.today).revision,before.revision);applyCargoCutover(db,{cutoffDate:current.today,revision:before.revision},owner)
 }finally{db.close()}
})

test('displaying plate instead of H code preserves old daily-review revisions and submitted approvals',()=>{
 const{db}=fixture();try{cutover(db);startCargoBatch(db,current,1);record(db,1)
 const [raw]=cargoDaysOutstanding(db,3,'2026-12-24'),[display]=cargoControlContext(db,current).days
 assert.equal(display.revision,raw.revision);assert.equal(display.items.find(i=>i.kind==='batch').plate,'AAA111');assert.equal('plate' in raw.items.find(i=>i.kind==='batch'),false)
 const q=submitCargoDay(db,current,{...display,items:display.items.map(i=>({key:i.key,outcome:i.kind==='batch'?'carry':'missing_ticket',reason:'Verified actual remaining load'}))})
 reviewCargoDay(db,owner,q.id,{decision:'approved',reason:'Checked every item'});assert.equal(cargoDaysOutstanding(db,3,'2026-12-24').length,0)
 }finally{db.close()}
})
