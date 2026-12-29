import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture,record,today,driver,crew} from './crewTicketFixture.mjs'
import {startCargoBatch} from '../server/cargoBatchService.mjs'
import {confirmUnloadingWeight} from '../server/unloadingWeightService.mjs'
import {lookupCrewTicket,listCrewTickets,claimCrewTicket} from '../server/crewTicketService.mjs'
import {ensureCrewTicketSchema,startTicketCrewRegistration} from '../server/crewTicketSchema.mjs'
import {earningsReport,recordEarningsPayment} from '../server/earningsService.mjs'
const owner={employeeId:1,role:'owner_admin',today:'2026-10-20'}
const claim=(db,ctx,ticket)=>{const v=lookupCrewTicket(db,ctx,ticket);return claimCrewTicket(db,ctx,{recordId:v.recordId,ticketNumber:ticket,revision:v.revision,confirmed:true})}
function unload(db,b,id,ticket='TN-'+id,mode='partial'){record(db,id);return confirmUnloadingWeight(id,{weightKg:1000,batchId:b.id,ticketNumber:ticket,unloadMode:mode},driver,db)}
function settle(db,lines){db.exec("INSERT INTO buyers(id,buyer_code,buyer_name) VALUES(1,'F1','FACTORY')");db.prepare("INSERT INTO sales_settlements(buyer_id,buyer_name,vehicle_id,vehicle_plate,bill_number,bill_key,settlement_date,lines_json,total_cents,storage_key,content_type,created_by) VALUES(1,'FACTORY',1,'AAA111','S261001-001','S1','2026-10-01',?,100,'test.png','image/png','Manager')").run(JSON.stringify(lines.map(([slipNumber,weightKg])=>({slipNumber,weightKg,deliveryDate:today}))))}
test('one physical TN per registration, original eligibility, normalized lookup, later entry and idempotent claims',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);unload(db,b,1,'TN-001','full');
 assert.equal(listCrewTickets(db,crew).items.length,1);for(const n of ['001','tn001',' TN- 001 '])assert.equal(lookupCrewTicket(db,crew,n).recordId,1)
 assert.throws(()=>lookupCrewTicket(db,crew,'1'),{code:'CREW_TICKET_NOT_FOUND'})
 assert.throws(()=>lookupCrewTicket(db,{...crew,employeeId:4},'001'),{code:'CREW_TICKET_NOT_FOUND'})
 assert.throws(()=>lookupCrewTicket(db,driver,'001'),{code:'CREW_TICKET_ACCESS'})
 db.exec("UPDATE dispatch_vehicle_assistants SET employee_id=4 WHERE vehicle_id=1;UPDATE dispatches SET driver_id=3 WHERE id=1;")
 const later={...crew,today:'2026-10-05'};assert.equal(claim(db,later,'001').registered,true);assert.equal(claim(db,later,'001').replayed,true)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,1);assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='crew_ticket_registered'").get().n,1)
 assert.throws(()=>db.exec("UPDATE cargo_ticket_crew_claims SET name_snapshot='x'"));assert.throws(()=>db.exec('DELETE FROM cargo_ticket_crew_claims'))
 db.exec('UPDATE employees SET is_active=0 WHERE id=2');assert.throws(()=>lookupCrewTicket(db,crew,'001'),{code:'CREW_TICKET_ACCESS'})
 }finally{db.close()}
})
test('two crew each receive full net weight only for claimed tickets; company counts once and settlement period remains unchanged',()=>{
 const db=fixture();try{db.exec('INSERT INTO dispatch_vehicle_assistants(dispatch_day_id,vehicle_id,employee_id) VALUES(1,1,4)');const b=startCargoBatch(db,driver,1);unload(db,b,1);unload(db,b,2,'TN-2','full');settle(db,[['1',900],['2',800]])
 let r=earningsReport(db,owner,'2026-10-01');assert.equal(r.companyKg,1700);assert.equal(r.items.find(e=>e.employeeId===1).driverKg,1700)
 assert.equal(r.items.find(e=>e.employeeId===2).crewKg,0);assert.equal(r.items.find(e=>e.employeeId===2).pendingCount,2)
 claim(db,crew,'1');claim(db,{...crew,employeeId:4},'1');r=earningsReport(db,owner,'2026-10-01')
 for(const id of [2,4]){const e=r.items.find(e=>e.employeeId===id);assert.equal(e.crewKg,900);assert.equal(e.amount,27);assert.equal(e.pendingCount,1);assert.throws(()=>recordEarningsPayment(db,owner,{employeeId:id,periodStart:r.period.start,revision:e.revision}),{code:'EARN_PENDING'})}
 claim(db,crew,'2');r=earningsReport(db,owner,'2026-10-01');const e=r.items.find(e=>e.employeeId===2);assert.equal(e.crewKg,1700);assert.equal(e.pendingCount,0);assert.equal(r.companyKg,1700)
 assert.equal(earningsReport(db,owner,today).companyKg,0);recordEarningsPayment(db,owner,{employeeId:2,periodStart:r.period.start,revision:e.revision})
 const paid=db.prepare('SELECT snapshot_json FROM earnings_payments WHERE employee_id=2').get().snapshot_json;claim(db,crew,'2');assert.equal(db.prepare('SELECT snapshot_json FROM earnings_payments WHERE employee_id=2').get().snapshot_json,paid)
 }finally{db.close()}
})
test('unknown ticket, stale review, missing confirmation, paid period and audit failure never create a claim',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);unload(db,b,1);assert.throws(()=>lookupCrewTicket(db,crew,'missing'),{code:'CREW_TICKET_NOT_FOUND'})
 const v=lookupCrewTicket(db,crew,'1'),p={recordId:1,ticketNumber:'1',revision:v.revision,confirmed:true}
 assert.throws(()=>claimCrewTicket(db,crew,{...p,confirmed:false}),{code:'CREW_TICKET_CONFIRM'})
 db.exec('UPDATE unloading_weight_records SET confirmed_weight_kg=999 WHERE id=1');assert.throws(()=>claimCrewTicket(db,crew,p),{code:'CREW_TICKET_STALE'})
 db.exec("CREATE TRIGGER fail_claim BEFORE INSERT ON audit_logs WHEN NEW.action='crew_ticket_registered' BEGIN SELECT RAISE(ABORT,'test'); END;")
 assert.throws(()=>claim(db,crew,'1'));assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,0);db.exec('DROP TRIGGER fail_claim')
 db.prepare('INSERT INTO earnings_payments(period_start,employee_id,snapshot_json,actor_id) VALUES(?,?,?,1)').run('2026-09-16',2,JSON.stringify({details:[]}))
 assert.equal(lookupCrewTicket(db,crew,'1').paymentLocked,true);assert.throws(()=>claim(db,crew,'1'),{code:'CREW_TICKET_PAID'})
 }finally{db.close()}
})
test('pending attribution review blocks registration; approved delivery metadata is displayed',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);unload(db,b,1)
 db.exec("INSERT INTO cargo_ticket_metadata VALUES(1,'FACTORY','1','2026-09-20');INSERT INTO cargo_ticket_reviews(record_id,employee_id,payload_json,source_revision,reason) VALUES(1,1,'{}','x','check')")
 const v=lookupCrewTicket(db,crew,'1');assert.equal(v.deliveryDate,'2026-09-20');assert.equal(v.reviewRequired,true);assert.throws(()=>claim(db,crew,'1'),{code:'CREW_TICKET_REVIEW'})
 }finally{db.close()}
})
test('legacy duplicates are rejected and new normalized duplicate uploads roll back',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);unload(db,b,1);record(db,2)
 assert.throws(()=>confirmUnloadingWeight(2,{weightKg:1,batchId:b.id,ticketNumber:' tn 1 ',unloadMode:'partial'},driver,db),{code:'CARGO_DUPLICATE'})
 assert.equal(db.prepare('SELECT status FROM unloading_weight_records WHERE id=2').get().status,'pending_confirmation')
 db.exec(`UPDATE unloading_weight_records SET status='confirmed',confirmed_weight_kg=10 WHERE id=2;INSERT INTO cargo_batch_unloads(record_id,batch_id,ticket_number,mode,submitted_by_employee_id) VALUES(2,${b.id},'1','partial',1)`)
 assert.throws(()=>lookupCrewTicket(db,crew,'1'),{code:'CREW_TICKET_AMBIGUOUS'});assert.equal(listCrewTickets(db,crew).items[0].canRegister,false)
 }finally{db.close()}
})
test('schema initialization preserves historical membership and paid snapshots byte for byte',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);record(db);db.prepare("INSERT INTO cargo_batch_members(batch_id,employee_id,name_snapshot,role) VALUES(?,2,'Attendant B','crew')").run(b.id)
 db.exec(`UPDATE unloading_weight_records SET status='confirmed',confirmed_weight_kg=1000 WHERE id=1;INSERT INTO cargo_batch_unloads(record_id,batch_id,ticket_number,mode,submitted_by_employee_id) VALUES(1,${b.id},'TN-1','partial',1)`);settle(db,[['1',900]])
 let r=earningsReport(db,owner,'2026-10-01'),e=r.items.find(e=>e.employeeId===2);assert.equal(e.amount,27);recordEarningsPayment(db,owner,{employeeId:2,periodStart:r.period.start,revision:e.revision})
 const snapshot=db.prepare('SELECT snapshot_json FROM earnings_payments').get().snapshot_json;ensureCrewTicketSchema(db);ensureCrewTicketSchema(db)
 r=earningsReport(db,owner,'2026-10-01');assert.equal(r.items.find(e=>e.employeeId===2).changed,false);assert.equal(db.prepare('SELECT snapshot_json FROM earnings_payments').get().snapshot_json,snapshot)
 assert.equal(lookupCrewTicket(db,crew,'1').registered,true);assert.equal(claim(db,crew,'1').replayed,true);assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,0)
 }finally{db.close()}
})
test('changing ticket attribution requires a new source and preserves original claim evidence',()=>{
 const db=fixture();try{const b=startCargoBatch(db,driver,1);unload(db,b,1);claim(db,crew,'1');const next=startCargoBatch(db,{...driver,employeeId:3},2)
 // The source append is the step used by an approved management attribution review.
 startTicketCrewRegistration(db,1,db.prepare('SELECT * FROM cargo_batches WHERE id=?').get(next.id))
 assert.throws(()=>lookupCrewTicket(db,crew,'1'),{code:'CREW_TICKET_NOT_FOUND'});assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,1)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_sources').get().n,2)
 }finally{db.close()}
})
