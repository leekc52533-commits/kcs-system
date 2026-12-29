import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'

test('live expense endpoints store either photo and protect both original attachments and correction evidence',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-expense-photos-http-')),probe=net.createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b)
 const base=`http://127.0.0.1:${port}`,owner=91001,driver=91002,office=91003,ops=91004,supervisor=91005,crew=91006
 const call=(path,id=owner,body)=>fetch(base+path,{method:body?'POST':'GET',headers:{Cookie:`kcs_session=expense-photo-${id}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})})
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50))}assert.ok(ready,output)
  db=new DatabaseSync(join(dir,'test.db'))
  for(const[id,role]of [[owner,'owner_admin'],[driver,'driver'],[office,'office'],[ops,'operations_admin'],[supervisor,'supervisor'],[crew,'crew']]){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(?,?,?,'Office','active',1)").run(id,'PH-'+id,'Test user '+id)
   db.prepare("INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,'unused',?,?,0,'en')").run(id,id,'photo'+id,['owner_admin','operations_admin'].includes(role)?'admin':role,role)
   db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),CURRENT_TIMESTAMP)").run(id,createHash('sha256').update('expense-photo-'+id).digest('hex'))
  }
  db.prepare('INSERT INTO company_menu(id,owner_account_id) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET owner_account_id=excluded.owner_account_id').run(owner)
  db.exec(`INSERT INTO cash_float_accounts(employee_id,target_float_cents,low_balance_threshold_cents) VALUES(${driver},50000,10000);INSERT INTO cash_float_members(employee_id,is_selected) VALUES(${driver},1)`)
  const receipt={name:'receipt.png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='},payment={name:'payment.png',dataUrl:'data:image/png;base64,'+Buffer.concat([Buffer.from(receipt.dataUrl.split(',')[1],'base64'),Buffer.from('payment')]).toString('base64')}
  const details={amount:10,category:'Other',companyName:'Test merchant',referenceNumber:'TEST',paymentMethod:'Bank Transfer'}
  const records=[]
  for(const photos of [{proof:receipt},{paymentProof:payment},{proof:receipt,paymentProof:payment}]){
   const response=await call('/api/mobile/cash-float/expenses',driver,{...details,...photos,employeeId:owner});assert.equal(response.status,201,await response.clone().text())
   const saved=await response.json();records.push({key:'employee-'+saved.transactionId,photos})
  }
  for(const photos of [{proof:receipt},{paymentProof:payment},{proof:receipt,paymentProof:payment}]){
   const response=await call('/api/expenses',office,{...details,expenseType:'admin',...photos});assert.equal(response.status,201,await response.clone().text())
   records.push({key:(await response.json()).recordKey,photos})
  }
  for(const record of records)for(const[kind,photo]of [['receipt',record.photos.proof],['payment-proof',record.photos.paymentProof]]){
   const url=`/api/expenses/${record.key}/${kind}`
   for(const id of [owner,office]){const response=await call(url,id);assert.equal(response.status,photo?200:404);if(photo){assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Content-Type'),'image/png');assert.deepEqual(Buffer.from(await response.arrayBuffer()),Buffer.from(photo.dataUrl.split(',')[1],'base64'))}}
   assert.equal((await call(url,driver)).status,403)
   assert.equal((await fetch(base+url)).status,401)
  }
  for(const[url,id,body]of [['/api/mobile/cash-float/expenses',driver,details],['/api/expenses',office,{...details,expenseType:'admin'}]]){
   const response=await call(url,id,body);assert.equal(response.status,400);assert.equal((await response.json()).errorCode,'EXPENSE_PHOTO_REQUIRED')
  }
  assert.equal(db.prepare('SELECT SUM(amount_cents) amount FROM cash_float_transactions WHERE employee_id=?').get(driver).amount,-3000)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM cash_float_transactions WHERE employee_id=?').get(owner).n,0)
  const all=await(await call('/api/expenses')).json();assert.equal(all.items.length,6);assert.equal(all.items.filter(r=>r.hasPaymentProof).length,4)
  const key=records[2].key,endpoint=`/api/expenses/${key}/admin-correction`,before=await(await call(endpoint)).json()
  assert.equal(before.record.hasReceipt,true);assert.equal(before.record.hasPaymentProof,true)
  const source=db.prepare('SELECT * FROM cash_float_transactions WHERE id=?').get(Number(key.split('-')[1]))
  const corrected=await call(endpoint,owner,{revision:before.revision,requestKey:'expense-photo-correction',reason:'Checked amount',confirmed:true,confirmedCashPayment:true,changes:{amount:'9.00'}})
  assert.equal(corrected.status,200,await corrected.clone().text())
  const after=db.prepare('SELECT * FROM cash_float_transactions WHERE id=?').get(source.id)
  for(const column of ['proof_storage_key','proof_original_name','proof_content_type','proof_size_bytes','payment_proof_storage_key','payment_proof_original_name','payment_proof_content_type','payment_proof_size_bytes'])assert.equal(after[column],source[column])
  assert.equal((await call(`/api/expenses/${key}/payment-proof`,owner)).status,200)
  const photoEndpoint=`/api/expenses/${key}/photos`,photoReview=await(await call(photoEndpoint,ops)).json()
  const editBody={revision:photoReview.revision,changes:{proof:payment,paymentProof:null},reason:'Correct attached receipt',confirmed:true,requestKey:'http-photo-edit-001'}
  for(const id of [driver,office,supervisor,crew]){
   assert.equal((await call(photoEndpoint,id)).status,403)
   assert.equal((await call(photoEndpoint,id,editBody)).status,403)
  }
  assert.equal((await call(photoEndpoint,99999)).status,401)
  assert.equal((await(await call('/api/expenses',ops)).json()).canEditPhotos,true)
  assert.equal((await(await call('/api/expenses',office)).json()).canEditPhotos,false)
  const edited=await call(photoEndpoint,ops,editBody);assert.equal(edited.status,200,await edited.clone().text())
  const editResult=await edited.json();assert.equal((await(await call(photoEndpoint,ops,editBody)).json()).replayed,true)
  const current=await(await call(photoEndpoint,owner)).json();assert.equal(current.record.hasReceipt,true);assert.equal(current.record.hasPaymentProof,false)
  assert.equal(current.history[0].id,editResult.correctionId)
  assert.deepEqual(Buffer.from(await(await call(`/api/expenses/${key}/receipt`,office)).arrayBuffer()),Buffer.from(payment.dataUrl.split(',')[1],'base64'))
  assert.equal((await call(`/api/expenses/${key}/payment-proof`,office)).status,404)
  const historyUrl=current.history[0].before.proof
  assert.deepEqual(Buffer.from(await(await call(historyUrl,ops)).arrayBuffer()),Buffer.from(receipt.dataUrl.split(',')[1],'base64'))
  for(const id of [driver,office,supervisor,crew])assert.equal((await call(historyUrl,id)).status,403)
  assert.equal((await call(historyUrl,99999)).status,401)
  assert.equal((await call(photoEndpoint,owner,{...editBody,requestKey:'http-photo-remove-last',revision:current.revision,changes:{proof:null}})).status,400)
  assert.equal(db.prepare('SELECT amount_cents FROM cash_float_transactions WHERE id=?').get(source.id).amount_cents,-900)
  assert.equal((await call(endpoint,ops,{...editBody,changes:{amount:'1.00'}})).status,403)
  db.prepare('UPDATE auth_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=?').run(ops)
  assert.equal((await call(photoEndpoint,ops,editBody)).status,401);assert.equal((await call(historyUrl,ops)).status,401)
  db.prepare('UPDATE auth_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=?').run(owner)
  assert.equal((await call(`/api/expenses/${key}/payment-proof`,owner)).status,401)
 }finally{db?.close();child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));rmSync(dir,{recursive:true,force:true})}
})
