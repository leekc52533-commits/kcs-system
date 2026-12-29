import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'
import {startTicketCrewRegistration} from '../server/crewTicketSchema.mjs'
test('authenticated crew endpoints enforce own identity, roles, read-only preview, retirement and session revocation',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-crew-http-')),probe=net.createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b)
 const base=`http://127.0.0.1:${port}`,driver=92001,crew=92002,other=92003,manager=92004,office=92005
 const call=(path,id=crew,body)=>fetch(base+path,{method:body?'POST':'GET',headers:{Cookie:`kcs_session=crew-${id}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
 try{
 let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert.ok(ready,output)
 db=new DatabaseSync(join(dir,'test.db'));db.exec('PRAGMA foreign_keys=ON')
 for(const [id,role] of [[driver,'driver'],[crew,'crew'],[other,'crew'],[manager,'supervisor'],[office,'office']]){
 db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(?,?,?,?,'active',1)").run(id,'CT'+id,'Crew Test '+id,role)
 db.prepare("INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,'unused',?,?,0,'zh')").run(id,id,'ct'+id,role,role)
 db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),CURRENT_TIMESTAMP)").run(id,createHash('sha256').update('crew-'+id).digest('hex'))
 }
 db.exec(`INSERT INTO vehicles(id,vehicle_code,registration_number,status,operational_status) VALUES(92001,'CT','TEST','available','active');
 INSERT INTO weekly_dispatch_plans(id,week_start,status) VALUES(92001,'2026-12-28','approved');
 INSERT INTO dispatch_days(id,weekly_plan_id,dispatch_date,status) VALUES(92001,92001,'2026-12-29','in_progress');
 INSERT INTO dispatches(id,dispatch_date,vehicle_id,driver_id,status) VALUES(92001,'2026-12-29',92001,${driver},'in_progress');
 INSERT INTO dispatch_trips(id,dispatch_day_id,dispatch_id,trip_number,execution_status) VALUES(92001,92001,92001,1,'in_progress');
 INSERT INTO cargo_batches(id,vehicle_id,plate_snapshot,status,collection_date,driver_employee_id,driver_name_snapshot,created_by_employee_id,eligible_crew_json) VALUES(92001,92001,'TEST','closed','2026-12-29',${driver},'Driver',${driver},'[{"id":${crew},"name":"Crew"}]');
 INSERT INTO cargo_batch_members(batch_id,employee_id,name_snapshot,role) VALUES(92001,${driver},'Driver','driver');
 INSERT INTO unloading_weight_records(id,dispatch_trip_id,dispatch_day_id,vehicle_id,driver_employee_id,service_date,trip_number,vehicle_code_snapshot,driver_name_snapshot,photo_storage_key,photo_original_name,photo_content_type,photo_size_bytes,weighed_at,status,confirmed_weight_kg) VALUES(92001,92001,92001,92001,${driver},'2026-12-29',1,'CT','Driver','test.png','test.png','image/png',1,CURRENT_TIMESTAMP,'confirmed',1234);
 INSERT INTO cargo_batch_unloads(record_id,batch_id,ticket_number,mode,submitted_by_employee_id) VALUES(92001,92001,'TN-001','full',${driver});`)
 startTicketCrewRegistration(db,92001,db.prepare('SELECT * FROM cargo_batches WHERE id=92001').get())
 const lookup='/api/mobile/crew-tickets/lookup?ticketNumber=001',claim='/api/mobile/crew-tickets/claim'
 const foundResponse=await call(lookup);assert.equal(foundResponse.status,200,await foundResponse.clone().text());const found=await foundResponse.json()
 assert.equal(found.weightKg,1234);assert.equal(found.canRegister,true)
 const body={recordId:92001,ticketNumber:'001',revision:found.revision,confirmed:true,employeeId:other}
 for(const id of [driver,manager,office]){assert.equal((await call(lookup,id)).status,403);assert.equal((await call(claim,id,body)).status,403)}
 assert.equal((await call(lookup,other)).status,404);assert.equal((await call(claim,other,body)).status,404);assert.equal((await fetch(base+lookup)).status,401)
 const preview=path=>`/api/acting-collector/preview/${crew}/read?`+new URLSearchParams({path})
 assert.equal((await call(preview(lookup),manager)).status,200);assert.equal((await call(preview(claim),manager)).status,403);assert.equal((await call(preview(claim),manager,body)).status,403)
 assert.equal((await call('/api/mobile/cargo-batches/lookup?code=H261229-001')).status,410)
 assert.equal((await call('/api/mobile/cargo-batches/join',crew,{code:'H261229-001'})).status,410)
 assert.equal((await call(claim,crew,body)).status,200);assert.equal((await(await call(claim,crew,body)).json()).replayed,true)
 assert.deepEqual(db.prepare('SELECT employee_id FROM cargo_ticket_crew_claims').all().map(r=>r.employee_id),[crew])
 db.prepare('UPDATE auth_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=?').run(crew)
 assert.equal((await call(lookup)).status,401);assert.equal((await call(claim,crew,body)).status,401)
 }finally{db?.close();child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true})}
})
