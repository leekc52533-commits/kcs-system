import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'

test('points HTTP scopes personal reads and photos, manager access, notifications and read-only employee preview',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-preview-http-')),probe=net.createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
 // Stub LAN-address logging only: restricted test runners may not enumerate interfaces.
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);let db;
 try{
  let ready=false;for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert(ready,output);
  db=new DatabaseSync(join(dir,'test.db'));
  for(const [id,role,job]of [[80001,'supervisor','Supervisor'],[80002,'driver','Driver'],[80003,'driver','Driver']]){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(?,?,?,?, 'active',1)").run(id,'P'+id,'Preview Test '+id,job);
   db.prepare('INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,?,?,?,0,?)').run(id,id,'preview'+id,'unused',role,role,'ms');
   db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),'2026-01-01')").run(id,createHash('sha256').update('preview-token-'+id).digest('hex'));
  }
  const call=(path,id=80001,method='GET')=>fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{Cookie:'kcs_session=preview-token-'+id,'Content-Type':'application/json'},...(method==='GET'?{}:{body:'{}'})});
  const proxy=path=>'/api/acting-collector/preview/80002/read?path='+encodeURIComponent(path);
  const {createPointsEvent}=await import('../server/employeePointsService.mjs');db.exec("UPDATE employees SET employment_start_date='2020-01-01' WHERE id BETWEEN 80001 AND 80003")
  const source={eventDate:'2027-01-05',sourceKey:'HTTP-TEST-1',requestKey:'http-test-request',employeeIds:[80002],ruleCodes:['J04'],reason:'TEST',evidenceNote:'TEST',confirmed:true,photos:[{name:'TEST.jpg',dataUrl:'data:image/jpeg;base64,/9j/2Q=='}]}
  createPointsEvent(db,{employeeId:80001,role:'supervisor'},source,new Date('2027-01-05T03:00:00Z'))
  const entry=db.prepare('SELECT id FROM employee_points_entries').get().id
  assert.equal((await call('/api/points',80002)).status,403)
  const all=await(await call('/api/points')).json();assert.equal(all.entries.length,1);assert.equal(all.canManage,true)
  const own=await(await call('/api/mobile/points',80002)).json();assert.equal(own.entries[0].employee_id,80002);assert(!JSON.stringify(own).includes('data:image'))
  assert.equal((await(await call('/api/mobile/points',80003)).json()).entries.length,0)
  const photo='/api/mobile/points/entries/'+entry+'/photos/0'
  assert.equal((await call(photo,80002)).status,200);assert.equal((await call(photo,80003)).status,403)
  assert.equal((await call(proxy(photo))).status,200);assert.equal((await call('/api/acting-collector/preview/80003/read?path='+encodeURIComponent(photo))).status,403)
  assert.equal((await call(proxy('/api/mobile/points'))).status,200)
  assert.equal((await call(proxy('/api/mobile/points/monthly?month=2027-01'))).status,200)
  assert.equal((await call(proxy('/api/points'))).status,403)
  const read='/api/mobile/points/entries/'+entry+'/read'
  assert.equal((await call(proxy(read),80001,'POST')).status,403)
  assert.equal((await call(read,80003,'POST')).status,403)
  assert.equal((await(await call('/api/mobile/points/notifications',80002)).json()).unread,1)
  assert.equal((await call(read,80002,'POST')).status,200)
  assert.equal((await(await call('/api/mobile/points/notifications',80002)).json()).unread,0)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM employee_points_reads').get().n,1)
  for(const path of ['/api/points/events','/api/points/tasks','/api/points/monthly/certify','/api/points/annual/finalize'])assert.equal((await call(path,80002,'POST')).status,403)
  const anonymous=await fetch('http://127.0.0.1:'+port+'/api/points');assert.equal(anonymous.status,401)
  db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=80002');assert.equal((await call('/api/mobile/points',80002)).status,401)

 }finally{db?.close();child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true})}
})
