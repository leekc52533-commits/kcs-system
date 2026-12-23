import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,mkdirSync,writeFileSync,symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import net from 'node:net'

test('vehicle attachments preserve original bytes and role checks; employee downloads retain mandatory reason and audit',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'kcs-attachment-http-')),probe=net.createServer()
 await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve))
 const child=spawn(process.execPath,['--input-type=module','-e',"import os from 'node:os';os.networkInterfaces=()=>({});await import('./server/index.mjs')"],{cwd:new URL('..',import.meta.url),env:{...process.env,KCS_DATA_DIR:dir,KCS_DB_PATH:join(dir,'test.db'),KCS_API_PORT:String(port),KCS_API_HOST:'127.0.0.1'},stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b)
 const base=`http://127.0.0.1:${port}`
 try{
  let ready=false;for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,50))}assert(ready,output)
  db=new DatabaseSync(join(dir,'test.db'))
  const roles=[[90001,'owner_admin'],[90002,'operations_admin'],[90003,'supervisor'],[90004,'office'],[90005,'driver'],[90006,'crew']]
  for(const[id,role]of roles){
   db.prepare("INSERT INTO employees(id,employee_code,name,job_role,employment_status,is_active) VALUES(?,?,?,'Office','active',1)").run(id,'ATT-'+id,'Attachment user '+id)
   db.prepare("INSERT INTO auth_accounts(id,employee_id,username,password_hash,role,system_role,must_change_password,preferred_language) VALUES(?,?,?,'unused',?,?,0,'en')").run(id,id,'attachment'+id,role.endsWith('_admin')?'admin':role,role)
   db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at,last_seen_at) VALUES(?,?,datetime('now','+1 day'),CURRENT_TIMESTAMP)").run(id,createHash('sha256').update('attachment-session-'+id).digest('hex'))
  }
  const call=(path,id=90001)=>fetch(base+path,{headers:{Cookie:'kcs_session=attachment-session-'+id}})
  for(const id of [90010,90011])db.prepare("INSERT INTO vehicles(id,vehicle_code,registration_number,status) VALUES(?,?,?,'available')").run(id,'ATT-'+id,'TEST'+id)
  const root=join(dir,'uploads'),vehicleDir=join(root,'vehicles','90010');mkdirSync(vehicleDir,{recursive:true});mkdirSync(join(root,'employee-documents'),{recursive:true})
  const png=Buffer.from([137,80,78,71,13,10,26,10]),pdf=Buffer.from('%PDF-1.7\nTest certificate'),jpeg=Buffer.from([255,216,255,217]),webp=Buffer.from('RIFF0000WEBP')
  for(const[name,bytes]of [['fuel.png',png],['tyre.webp',webp],['invoice.pdf',pdf],['before.jpg',jpeg],['after.png',png]])writeFileSync(join(vehicleDir,name),bytes)
  db.prepare("INSERT INTO vehicle_fuel_records(id,vehicle_id,fuel_at,receipt_storage_key,receipt_original_name) VALUES(90020,90010,'2026-12-23','vehicles/90010/fuel.png','加油单.png')").run()
  db.prepare("INSERT INTO vehicle_tyre_records(id,vehicle_id,tyre_position,photo_storage_key,photo_original_name) VALUES(90021,90010,'front','vehicles/90010/tyre.webp','tyre.webp')").run()
  db.prepare("INSERT INTO vehicle_maintenance_records(id,vehicle_id,maintenance_date,invoice_storage_key,invoice_original_name,before_photo_storage_key,after_photo_storage_key) VALUES(90022,90010,'2026-12-23','vehicles/90010/invoice.pdf','维修单.pdf','vehicles/90010/before.jpg','vehicles/90010/after.png')").run()
  db.prepare("INSERT INTO vehicle_documents(id,vehicle_id,document_type,storage_key,original_name,content_type) VALUES(90023,90010,'other','vehicles/90010/invoice.pdf','车辆证件.pdf','application/pdf')").run()
  const paths=[
   ['/api/vehicles/90010/records/fuel/90020/receipt',png,'image/png'],
   ['/api/vehicles/90010/records/tyres/90021/photo',webp,'image/webp'],
   ['/api/vehicles/90010/records/maintenance/90022/invoice',pdf,'application/pdf'],
   ['/api/vehicles/90010/records/maintenance/90022/before',jpeg,'image/jpeg'],
   ['/api/vehicles/90010/records/maintenance/90022/after',png,'image/png'],
   ['/api/vehicle-documents/90023/preview',pdf,'application/pdf'],
   ['/api/vehicle-documents/90023/download',pdf,'application/pdf']
  ]
  const originalRecords=JSON.stringify(db.prepare('SELECT * FROM vehicle_maintenance_records WHERE id=90022').get())
  for(const[id,role]of roles)for(const[path,bytes,type]of paths){
   const response=await call(path,id)
   assert.equal(response.status,['driver','crew'].includes(role)?403:200,role+' '+path)
   if(response.ok){assert.equal(response.headers.get('Content-Type'),type);assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes)}
  }
  assert.equal(JSON.stringify(db.prepare('SELECT * FROM vehicle_maintenance_records WHERE id=90022').get()),originalRecords)
  const filename=(await call('/api/vehicle-documents/90023/download')).headers.get('Content-Disposition')
  assert.match(filename,/^attachment;/);assert.match(filename,/filename\*=UTF-8''%E8/)
  for(const[path]of paths)assert.equal((await fetch(base+path)).status,401,path)
  for(const path of ['/api/vehicles/90011/records/fuel/90020/receipt','/api/vehicles/90010/records/fuel/999999/receipt','/api/vehicles/90010/records/fuel/90020/photo'])assert.equal((await call(path)).status,404,path)
  writeFileSync(join(root,'outside.png'),png);symlinkSync(join(root,'outside.png'),join(vehicleDir,'escape.png'))
  db.prepare("UPDATE vehicle_fuel_records SET receipt_storage_key='vehicles/90010/escape.png' WHERE id=90020").run()
  assert.equal((await call(paths[0][0])).status,404)
  db.prepare("UPDATE vehicle_fuel_records SET receipt_storage_key='vehicles/90010/../../outside.png' WHERE id=90020").run()
  assert.equal((await call(paths[0][0])).status,404)
  writeFileSync(join(vehicleDir,'bad.png'),Buffer.from('<html>not an image</html>'))
  db.prepare("UPDATE vehicle_fuel_records SET receipt_storage_key='vehicles/90010/bad.png' WHERE id=90020").run()
  assert.equal((await call(paths[0][0])).status,415)
  db.prepare("UPDATE vehicle_fuel_records SET receipt_storage_key='vehicles/90010/missing.png' WHERE id=90020").run()
  assert.equal((await call(paths[0][0])).status,404)

  writeFileSync(join(root,'employee-documents','identity.png'),png)
  db.prepare("INSERT INTO employee_documents(id,employee_id,document_type,storage_key,original_name,content_type,uploaded_by) VALUES(90030,90005,'ic_front','employee-documents/identity.png','identity.png','image/png','Test')").run()
  const documentPath='/api/employee-documents/90030'
  assert.ok((await call(documentPath)).status>=400)
  assert.equal(db.prepare("SELECT count(*) n FROM employee_sensitive_access_logs WHERE action='download'").get().n,0)
  for(const id of [90002,90003,90004,90005,90006])assert.equal((await call(documentPath+'?reason=Review',id)).status,403)
  const downloaded=await call(documentPath+'?reason=Document%20review')
  assert.equal(downloaded.status,200);assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()),png)
  const log=db.prepare("SELECT account_id,reason FROM employee_sensitive_access_logs WHERE action='download'").get()
  assert.equal(log.account_id,90001);assert.equal(log.reason,'Document review')
  db.prepare("INSERT INTO auth_account_permissions(account_id,permission,granted_by) VALUES(90003,'employee_identity_sensitive','Test')").run()
  assert.equal((await call(documentPath+'?reason=Approved%20review',90003)).status,200)
  assert.equal(db.prepare("SELECT count(*) n FROM employee_sensitive_access_logs WHERE action='download'").get().n,2)
  db.prepare('UPDATE auth_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE account_id=90001').run()
  assert.equal((await call(paths[1][0])).status,401);assert.equal((await call(documentPath+'?reason=Review')).status,401)
 }finally{db?.close();child.kill();await new Promise(resolve=>child.exitCode!==null?resolve():child.once('exit',resolve));rmSync(dir,{recursive:true,force:true})}
})
