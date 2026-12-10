import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'

test('full-admin grant unlocks correction endpoints, revokes old sessions and protects the original owner',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-full-admin-http-')),probe=net.createServer()
 await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve))
 const port=probe.address().port;await new Promise(resolve=>probe.close(resolve))
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',buffer=>output+=buffer);child.stderr.on('data',buffer=>output+=buffer)
 try{
  let ready=false
  for(let i=0;i<100;i++){try{if((await fetch(`http://127.0.0.1:${port}/api/health`)).ok){ready=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,50))}
  assert(ready,output);db=new DatabaseSync(join(dir,'test.db'))
  const tokens=new Map()
  const session=(id,suffix='original')=>{const token=`test-full-admin-${id}-${suffix}`;tokens.set(id,token);db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),CURRENT_TIMESTAMP)").run(id,createHash('sha256').update(token).digest('hex'))}
  for(const[id,role]of [[88001,'owner_admin'],[88002,'operations_admin'],[88003,'driver']]){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,employment_detail_status,is_active) VALUES(?,?,?,'Admin','active','active',1)").run(id,`TEST-${id}`,`Test Employee ${id}`)
   db.prepare('INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,?,?,?,0,?)').run(id,id,`test-user-${id}`,'unused',role.endsWith('_admin')?'admin':role,role,'zh')
   session(id)
  }
  db.prepare('INSERT INTO company_menu(id,owner_account_id) VALUES(1,88001) ON CONFLICT(id) DO UPDATE SET owner_account_id=88001').run()
  const call=(path,id=88001,method='GET',payload)=>fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{Cookie:`kcs_session=${tokens.get(id)}`,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{})})
  const expense=Number(db.prepare("INSERT INTO admin_expense_records(service_date,category,description,amount_cents,payment_method,reference_number,created_by_name_snapshot,created_at) VALUES('2026-12-01','Other','Original expense',1000,'Cash','REF-1','Original creator','2026-12-01T00:00:00Z')").run().lastInsertRowid)
  const endpoint=`/api/expenses/admin-${expense}/admin-correction`
  assert.equal((await (await call('/api/expenses',88002)).json()).canAdminCorrect,false)
  assert.equal((await call(endpoint,88002)).status,403)
  assert.equal((await call('/api/purchase-bills/999999/admin-correction',88002)).status,403)
  assert.equal((await call(endpoint,88003)).status,403)
  const granted=await call('/api/auth/accounts/88002',88001,'PATCH',{role:'owner_admin'})
  assert.equal(granted.status,200,await granted.clone().text())
  assert.equal((await granted.json()).role,'owner_admin')
  assert.equal((await call(endpoint,88002)).status,401)
  session(88002,'after-grant')
  for(const path of ['/api/expenses','/api/purchase-bills'])assert.equal((await (await call(path,88002)).json()).canAdminCorrect,true)
  const current=await (await call(endpoint,88002)).json()
  assert.equal(current.record.amountCents,1000)
  const payload={revision:current.revision,requestKey:'http-correction-01',reason:'Correct the recorded amount',confirmed:true,changes:{amount:'8.00'}}
  const unconfirmed=await call(endpoint,88002,'POST',payload)
  assert.equal(unconfirmed.status,400)
  assert.match((await unconfirmed.json()).userMessages.zh,/实际支付/)
  payload.confirmedCashPayment=true
  const saved=await call(endpoint,88002,'POST',payload)
  assert.equal(saved.status,200,await saved.clone().text())
  assert.equal((await saved.json()).record.amountCents,800)
  assert.equal((await (await call(endpoint,88002,'POST',payload)).json()).replayed,true)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM admin_expense_corrections').get().n,1)
  assert.equal((await call(endpoint,88002,'DELETE')).status,405)
  assert.equal((await call('/api/purchase-bills/999999/admin-correction',88002)).status,404)
  const protectedAccount=await call('/api/auth/accounts/88001',88002,'PATCH',{isActive:false})
  assert.equal(protectedAccount.status,403)
  assert.equal((await protectedAccount.json()).errorCode,'PROTECTED_OWNER_ACCOUNT')
  for(const employmentStatus of ['on_leave','resigned']){
   const response=await call('/api/employees/88001',88002,'PATCH',{employeeId:88001,employmentStatus,reason:'Attempted status change'})
   assert.equal(response.status,403);assert.equal((await response.json()).errorCode,'PROTECTED_OWNER_ACCOUNT')
  }
  assert.equal((await call('/api/employees/88001/terminate',88002,'POST',{employeeId:88001,employmentStatus:'resigned'})).status,403)
  assert.equal(db.prepare('SELECT employment_status FROM employees WHERE id=88001').get().employment_status,'active')
  assert.equal((await call('/api/auth/accounts/88002',88001,'PATCH',{role:'operations_admin'})).status,200)
  assert.equal((await call(endpoint,88002)).status,401)
  session(88002,'after-revoke')
  assert.equal((await call(endpoint,88002)).status,403)
  const lastOwner=await call('/api/employees/88001',88001,'PATCH',{employeeId:88001,employmentStatus:'on_leave',reason:'Last owner cannot be unavailable'})
  assert.equal(lastOwner.status,403);assert.equal((await lastOwner.json()).errorCode,'LAST_FULL_ADMIN_REQUIRED')
 }finally{db?.close();child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));rmSync(dir,{recursive:true,force:true})}
})
