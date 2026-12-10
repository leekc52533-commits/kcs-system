import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
import {createEmployee} from '../server/resourceService.mjs'
import {commitMasterImport,masterExport,previewMasterImport} from '../server/masterTransferService.mjs'

function fixture({pin=true,username='original-owner',second=true}={}){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+schemaSql)
 const add=(code,username,role='owner_admin')=>{
  const employee=createEmployee({employeeCode:code,name:username,jobRole:'Admin',employmentStatus:'active'},db)
  const result=db.prepare("INSERT INTO auth_accounts(employee_id,username,password_hash,role,system_role) VALUES(?,?,'test-fixture','admin',?)").run(employee.id,username,role)
  const id=Number(result.lastInsertRowid)
  db.prepare("INSERT INTO auth_sessions(account_id,token_hash,expires_at) VALUES(?,?,'2099-01-01')").run(id,`fixture-${id}`)
  return{id,employeeId:employee.id,username,role}
 }
 const owner=add('EMP-0001',username)
 if(pin)db.prepare('INSERT INTO company_menu(id,owner_account_id) VALUES(1,?)').run(owner.id)
 const other=second?add('EMP-0019','promoted-admin'):null
 const row=(account,status)=>({...masterExport('employee',{},db).rows.find(item=>item['Employee Code']===db.prepare('SELECT employee_code FROM employees WHERE id=?').get(account.employeeId).employee_code),'Employment Status':status})
 const preview=rows=>{const result=previewMasterImport({module:'employee',fileName:'employees.xlsx',rows},db);assert.equal(result.summary.error,0);return result}
 return{db,owner,other,add,row,preview}
}

test('employee import cannot put the protected original owner on leave or terminate them',()=>{
 for(const identity of [{pin:true,username:'original-owner'},{pin:false,username:'kcadmin'}]){
  const{db,owner,other,row,preview}=fixture(identity)
  try{
   const before=db.prepare('SELECT * FROM employees WHERE id=?').get(owner.employeeId)
   for(const status of ['on_leave','inactive','resigned','terminated','suspended']){
    const batch=preview([row(owner,status)])
    assert.throws(()=>commitMasterImport(batch.batchId,{changedBy:other.username},db,other),{code:'PROTECTED_OWNER_ACCOUNT',statusCode:403})
    assert.deepEqual(db.prepare('SELECT * FROM employees WHERE id=?').get(owner.employeeId),before)
    assert.equal(db.prepare('SELECT is_active FROM auth_accounts WHERE id=?').get(owner.id).is_active,1)
    assert.equal(db.prepare('SELECT revoked_at FROM auth_sessions WHERE account_id=?').get(owner.id).revoked_at,null)
    assert.equal(db.prepare('SELECT status FROM import_batches WHERE id=?').get(batch.batchId).status,'failed')
   }
  }finally{db.close()}
 }
})

test('import display names and client-supplied actor objects cannot impersonate the protected owner',()=>{
 const{db,owner,other,row,preview}=fixture()
 try{
  const batch=preview([row(owner,'on_leave')]),spoof={changedBy:owner.username,actor:owner,trustedActor:owner,id:owner.id}
  assert.throws(()=>commitMasterImport(batch.batchId,spoof,db,other),{code:'PROTECTED_OWNER_ACCOUNT'})
  assert.throws(()=>commitMasterImport(batch.batchId,spoof,db),{code:'PROTECTED_OWNER_ACCOUNT'})
  assert.equal(db.prepare('SELECT employment_status FROM employees WHERE id=?').get(owner.employeeId).employment_status,'active')
 }finally{db.close()}
})

test('last full administrator checks apply at commit time and roll back earlier employee import rows',()=>{
 const{db,owner,other,add,row,preview}=fixture({pin:false})
 try{
  const ordinary=add('EMP-0028','driver','driver')
  const batch=preview([row(ordinary,'terminated'),row(owner,'on_leave')])
  // The preview had two active full administrators, but the other is unavailable at commit time.
  db.prepare("UPDATE employees SET employment_status='on_leave',employment_detail_status='on_leave' WHERE id=?").run(other.employeeId)
  const before=db.prepare('SELECT * FROM employees WHERE id=?').get(ordinary.employeeId)
  const historyBefore=db.prepare('SELECT COUNT(*) n FROM employee_change_history').get().n
  assert.throws(()=>commitMasterImport(batch.batchId,{changedBy:owner.username},db,owner),{code:'LAST_FULL_ADMIN_REQUIRED',statusCode:403})
  assert.deepEqual(db.prepare('SELECT * FROM employees WHERE id=?').get(ordinary.employeeId),before)
  assert.equal(db.prepare('SELECT is_active FROM auth_accounts WHERE id=?').get(ordinary.id).is_active,1)
  assert.equal(db.prepare('SELECT revoked_at FROM auth_sessions WHERE account_id=?').get(ordinary.id).revoked_at,null)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM employee_change_history').get().n,historyBefore)
  assert.equal(db.prepare("SELECT COUNT(*) n FROM data_transfer_logs WHERE operation_type='import'").get().n,0)
 }finally{db.close()}
})

test('one import cannot remove every full administrator, but can update ordinary employees and revoke promoted admins',()=>{
 const{db,owner,other,add,row,preview}=fixture({pin:false})
 try{
  const both=preview([row(owner,'on_leave'),row(other,'on_leave')])
  assert.throws(()=>commitMasterImport(both.batchId,{changedBy:owner.username},db,owner),{code:'LAST_FULL_ADMIN_REQUIRED'})
  assert.equal(db.prepare("SELECT COUNT(*) n FROM employees WHERE employment_status='active'").get().n,2)
  const ordinary=add('EMP-0028','driver','driver'),allowed=preview([row(ordinary,'on_leave'),row(other,'terminated')])
  assert.equal(commitMasterImport(allowed.batchId,{changedBy:owner.username},db,owner).status,'completed')
  assert.equal(db.prepare('SELECT employment_status FROM employees WHERE id=?').get(ordinary.employeeId).employment_status,'on_leave')
  assert.equal(db.prepare('SELECT is_active FROM auth_accounts WHERE id=?').get(other.id).is_active,0)
  assert.notEqual(db.prepare('SELECT revoked_at FROM auth_sessions WHERE account_id=?').get(other.id).revoked_at,null)
  assert.equal(db.prepare('SELECT employment_status FROM employees WHERE id=?').get(owner.employeeId).employment_status,'active')
 }finally{db.close()}
})
