import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {schemaSql} from '../server/schema.mjs'
import {accountCan,bootstrapAccount,createAccount,getSession,listAccounts,login,updateAccount} from '../server/authService.mjs'

const password='FixturePass123!'
function fixture({pin=true,username='kcadmin'}={}){
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+schemaSql)
 const owner=bootstrapAccount({employeeName:'Original owner',username,password},{},db)
 if(pin)db.prepare('INSERT INTO company_menu(id,owner_account_id) VALUES(1,?)').run(owner.id)
 const add=(code,role='operations_admin')=>{
  const employee=db.prepare("INSERT INTO employees(employee_code,name,job_role) VALUES(?,?,'Admin')").run(code,code)
  return createAccount({employeeId:employee.lastInsertRowid,username:code,password,role},owner,{},db)
 }
 return{db,owner,add}
}

test('explicit promotion grants full management, records the actor, and requires a fresh login',()=>{
 const{db,owner,add}=fixture();try{
  const employee=add('EMP-0019'),before=login({username:employee.username,password},{},db)
  const result=updateAccount(employee.id,{role:'owner_admin'},owner,{},db)
  assert.equal(result.role,'owner_admin');assert.equal(result.protectedOwnerAccountId,owner.id)
  assert.equal(getSession(before.token,db),null)
  const signed=login({username:employee.username,password},{},db)
  assert.equal(signed.account.role,'owner_admin');assert.equal(signed.account.protectedOwnerAccountId,owner.id)
  for(const permission of ['accounts','account_identity','system_security','sensitive_data','schedule_manage','employee_identity_sensitive','employee_payroll_sensitive','employee_sensitive_import','daily_report_full','daily_report_finance'])assert.equal(accountCan(signed.account,permission,db),true,permission)
  const change=db.prepare("SELECT * FROM auth_account_change_history WHERE target_account_id=? AND field_name='system_role'").get(employee.id)
  assert.equal(change.old_value,'operations_admin');assert.equal(change.new_value,'owner_admin');assert.equal(change.changed_by_account_id,owner.id)
  assert.equal(db.prepare('SELECT job_role FROM employees WHERE id=?').get(employee.employeeId).job_role,'Admin')
 }finally{db.close()}
})

test('operations and lower roles cannot promote themselves or another employee',()=>{
 const{db,owner,add}=fixture();try{
  const operations=add('OPS'),staff=add('STAFF','driver')
  for(const actor of [operations,staff])for(const target of [operations,staff])assert.throws(()=>updateAccount(target.id,{role:'owner_admin'},actor,{},db),{code:'FULL_ADMIN_GRANT_FORBIDDEN',statusCode:403})
  assert.equal(listAccounts(owner,db).find(a=>a.id===operations.id).role,'operations_admin')
  assert.equal(db.prepare("SELECT COUNT(*) n FROM auth_account_change_history WHERE field_name='system_role'").get().n,0)
 }finally{db.close()}
})

test('a promoted administrator can manage and promote other accounts, but cannot change the original owner',()=>{
 const{db,owner,add}=fixture({username:'original-owner'});try{
  const promoted=updateAccount(add('FULL').id,{role:'owner_admin'},owner,{},db),other=add('OTHER','office')
  assert.equal(updateAccount(other.id,{username:'other-renamed',role:'owner_admin'},promoted,{},db).role,'owner_admin')
  const before=db.prepare('SELECT * FROM auth_accounts WHERE id=?').get(owner.id)
  for(const payload of [{role:'office'},{username:'replacement-owner'},{password:'ChangedPass123!'},{isActive:false},{permissions:['employee_identity_sensitive']},{unlock:true}])assert.throws(()=>updateAccount(owner.id,payload,promoted,{},db),{code:'PROTECTED_OWNER_ACCOUNT',statusCode:403})
  const after=db.prepare('SELECT * FROM auth_accounts WHERE id=?').get(owner.id)
  assert.deepEqual(after,before)
  assert.throws(()=>updateAccount(owner.id,{role:'office'},owner,{},db),/受保护/)
  assert.throws(()=>updateAccount(owner.id,{isActive:false},owner,{},db),/受保护/)
  assert.equal(updateAccount(other.id,{role:'office'},promoted,{},db).role,'office')
 }finally{db.close()}
})

test('promoted administrator access is revocable and the last active full administrator remains protected',()=>{
 const{db,owner,add}=fixture();try{
  const employee=updateAccount(add('FULL').id,{role:'owner_admin'},owner,{},db)
  const signed=login({username:employee.username,password},{},db)
  assert.equal(updateAccount(employee.id,{role:'operations_admin'},owner,{},db).role,'operations_admin')
  assert.equal(getSession(signed.token,db),null)
  assert.equal(login({username:employee.username,password},{},db).account.role,'operations_admin')
 }finally{db.close()}
 const single=fixture({pin:false,username:'first-owner'});try{
  assert.throws(()=>updateAccount(single.owner.id,{role:'office'},single.owner,{},single.db),{code:'LAST_FULL_ADMIN_REQUIRED',statusCode:403})
  assert.throws(()=>updateAccount(single.owner.id,{isActive:false},single.owner,{},single.db),{code:'LAST_FULL_ADMIN_REQUIRED',statusCode:403})
 }finally{single.db.close()}
})

test('permission changes revoke old sessions, while unlock alone preserves identity and grants',()=>{
 const{db,owner,add}=fixture();try{
  const staff=add('STAFF','driver'),signed=login({username:staff.username,password},{},db)
  updateAccount(staff.id,{permissions:['employee_identity_sensitive']},owner,{},db)
  assert.equal(getSession(signed.token,db),null)
  const next=login({username:staff.username,password},{},db)
  db.prepare("UPDATE auth_accounts SET failed_login_count=4,locked_until='2099-01-01' WHERE id=?").run(staff.id)
  const unlocked=updateAccount(staff.id,{unlock:true},owner,{},db)
  assert.equal(unlocked.failedLoginCount,0);assert.equal(unlocked.lockedUntil,null)
  assert.equal(unlocked.role,'driver');assert.equal(unlocked.username,staff.username)
  assert.deepEqual(unlocked.permissions,['employee_identity_sensitive']);assert.ok(getSession(next.token,db))
  updateAccount(staff.id,{permissions:[]},owner,{},db)
  assert.equal(getSession(next.token,db),null)
 }finally{db.close()}
})
