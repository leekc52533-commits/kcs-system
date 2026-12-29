import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'
import {applyV28Migration} from '../server/migrationV28.mjs'

test('authenticated history routes enforce category permissions and run against the real startup schema',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-history-http-')),probe=net.createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b)
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert(ready,output)
  db=new DatabaseSync(join(dir,'test.db'))
  // Match the execution columns installed by production's existing v28 migration.
  applyV28Migration(db)
  for(const [id,role] of [[89001,'owner_admin'],[89002,'supervisor'],[89003,'office'],[89004,'driver']]){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,employment_detail_status,is_active) VALUES(?,?,?,'Admin','active','active',1)").run(id,'H'+id,'History '+id)
   db.prepare('INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password) VALUES(?,?,?,?,?,?,0)').run(id,id,'history'+id,'unused',role==='owner_admin'?'admin':role,role)
   db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),CURRENT_TIMESTAMP)").run(id,createHash('sha256').update('history-token-'+id).digest('hex'))
  }
  const call=(path,id)=>fetch(`http://127.0.0.1:${port}${path}`,{headers:id?{Cookie:'kcs_session=history-token-'+id}:{}})
  assert.equal((await call('/api/work-history')).status,401)
  assert.equal((await call('/api/work-history',89004)).status,403)
  const categories=await (await call('/api/work-history',89001)).json();assert.equal(categories.categories.length,13)
  for(const category of categories.categories.filter(c=>!['memo','appointment','close'].includes(c))){
   const response=await call('/api/work-history/'+category,89001);assert.equal(response.status,200,category+' '+await response.clone().text());assert(Array.isArray((await response.json()).items))
  }
  assert.equal((await call('/api/work-history/purchase-correction',89002)).status,403)
  assert.equal((await call('/api/work-history/leave',89003)).status,403)
  assert.equal((await call('/api/work-history/gps-change',89003)).status,403)
  assert.equal((await call('/api/work-history/all',89001)).status,404)
  for(const path of ['/api/work-memos','/api/special-requests','/api/dispatch/work-close?scope=all']){const response=await call(path,89001);assert.equal(response.status,200,path+' '+await response.text()+' '+output.split('\n').filter(line=>line.includes('api_error')).join('\n'))}
 }finally{
  db?.close();child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve)});rmSync(dir,{recursive:true,force:true})
 }
})
