import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'

test('company document archives admit office and all management roles but reject drivers and crew',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-preview-http-')),probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 // Stub LAN-address logging only: restricted test runners may not enumerate interfaces.
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);let db;
 try{
  let ready=false;for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert(ready,output);
  db=new DatabaseSync(join(dir,'test.db'));
  for(const [id,role,job]of [[80001,'supervisor','Supervisor'],[80002,'driver','Driver'],[80003,'crew','Crew'],[80004,'office','Office'],[80005,'operations_admin','Admin'],[80006,'owner_admin','Admin']]){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(?,?,?,?, 'active',1)").run(id,'P'+id,'Preview Test '+id,job);
   db.prepare('INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,?,?,?,0,?)').run(id,id,'preview'+id,'unused',role.endsWith('_admin')?'admin':role,role,'ms');
   db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),'2026-01-01')").run(id,createHash('sha256').update('preview-token-'+id).digest('hex'));
  }
  const call=(path,id=80001,method='GET')=>fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{Cookie:'kcs_session=preview-token-'+id,'Content-Type':'application/json'},...(method==='GET'?{}:{body:'{}'})});
  mkdirSync(join(dir,'uploads'),{recursive:true});writeFileSync(join(dir,'uploads','test-proof.png'),Buffer.from([137,80,78,71,13,10,26,10]));
  const proofTransaction=db.prepare("INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,proof_storage_key,proof_content_type,created_by_name_snapshot,created_at) VALUES(80002,'top_up',100,'2026-09-14','test-proof.png','image/png','Test','2026-09-14T10:00:00+08:00')").run().lastInsertRowid;
  writeFileSync(join(dir,'uploads','expense-proof.png'),Buffer.from([137,80,78,71,13,10,26,10]));
  const expense=db.prepare("INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,proof_storage_key,proof_content_type,created_by_name_snapshot,created_at) VALUES(80002,'expense',-100,'2026-12-23','expense-proof.png','image/png','Other employee','2026-12-23T10:00:00+08:00')").run().lastInsertRowid;
  const buyer=db.prepare("INSERT INTO buyers(buyer_code,buyer_name) VALUES('PROOF-TEST','Test Factory')").run().lastInsertRowid;
  const vehicle=db.prepare("INSERT INTO vehicles(vehicle_code,registration_number,status) VALUES('PROOF-TEST','TEST-PLATE','available')").run().lastInsertRowid;
  const sale=db.prepare("INSERT INTO sales_settlements(buyer_id,buyer_name,vehicle_id,vehicle_plate,bill_number,bill_key,settlement_date,lines_json,total_cents,storage_key,content_type,created_by) VALUES(?,'Test Factory',?,'TEST-PLATE','TEST-SALE','test-sale','2026-12-23',?,100,'test-proof.png','image/png','Other employee')").run(buyer,vehicle,JSON.stringify([{deliveryDate:'2026-12-23',slipNumber:'TEST-TN',description:'OCC',weightKg:'1.00',unitPrice:'1.000',amount:'1.00'}])).lastInsertRowid;
  const attachmentPaths=[`/api/expenses/employee-${expense}/receipt`,`/api/sales/${sale}/photo`];
  for(const id of [80001,80004,80005,80006]){
   const proof=await call('/api/cash-floats/proofs/'+proofTransaction,id);assert.equal(proof.status,200);assert.equal(proof.headers.get('content-type'),'image/png');assert.equal((await proof.arrayBuffer()).byteLength,8);
   for(const path of attachmentPaths){
    const response=await call(path,id);assert.equal(response.status,200,path+' role '+id);
    assert.equal(response.headers.get('content-type'),'image/png');assert.equal((await response.arrayBuffer()).byteLength,8);
   }

   for(const path of ['/api/unloading-archive','/api/unloading-archive/export.xlsx?from=2026-09-01&to=2026-09-14','/api/purchase-bills','/api/expenses','/api/bill-voids','/api/sales?from=2026-01-01&to=2026-12-31']){
    const response=await call(path,id);assert.equal(response.status,200,path+' role '+id+' '+await response.text());
   }
  }
  for(const id of [80002,80003]){
   for(const path of attachmentPaths)assert.equal((await call(path,id)).status,403,path);
   assert.equal((await call('/api/mobile/my-bills?scope=all&employeeId=80001',id)).status,200);
   assert.equal((await call('/api/mobile/my-bills',id,'POST')).status,405);
   assert.equal((await call('/api/mobile/my-bills/999999/proof',id)).status,404);
   assert.equal((await call('/api/cash-floats/proofs/'+proofTransaction,id)).status,403);
   for(const path of ['/api/unloading-archive','/api/unloading-archive/export.xlsx?from=2026-09-01&to=2026-09-14','/api/purchase-bills','/api/expenses','/api/sales?from=2026-01-01&to=2026-12-31'])assert.equal((await call(path,id)).status,403,path);
  }
  for(const path of attachmentPaths){
   const anonymous=await fetch(`http://127.0.0.1:${port}${path}`);assert.equal(anonymous.status,401);assert.equal((await anonymous.json()).errorCode,'AUTH_REQUIRED');
  }
  db.prepare("UPDATE auth_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=80006").run();
  for(const path of attachmentPaths)assert.equal((await call(path,80006)).status,401,path+' revoked admin');
 }finally{db?.close();child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true})}
})
