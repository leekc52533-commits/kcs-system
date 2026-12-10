import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {isFullAdministrator} from '../server/fullAdministratorAccess.mjs'

test('full administrator access requires both the authenticated role and a current active database grant',()=>{
 const db=new DatabaseSync(':memory:')
 try{
  db.exec(`CREATE TABLE employees(id INTEGER PRIMARY KEY,employment_status TEXT);
   CREATE TABLE auth_accounts(id INTEGER PRIMARY KEY,employee_id INTEGER,username TEXT,role TEXT,system_role TEXT,is_active INTEGER);
   INSERT INTO employees VALUES(1,'active');
   INSERT INTO auth_accounts VALUES(10,1,'second-admin','admin','owner_admin',1);`)
  const account={id:10,role:'owner_admin'}
  assert.equal(isFullAdministrator(db,account),true)
  for(const caller of [{},{role:'owner_admin'},{id:0,role:'owner_admin'},{id:10,role:'operations_admin'},{id:11,role:'owner_admin'}])assert.equal(isFullAdministrator(db,caller),false)
  db.exec("UPDATE auth_accounts SET system_role='operations_admin'")
  assert.equal(isFullAdministrator(db,account),false)
  db.exec("UPDATE auth_accounts SET username='KCADMIN'")
  assert.equal(isFullAdministrator(db,account),true)
  db.exec("UPDATE auth_accounts SET username='legacy-owner',system_role=NULL")
  assert.equal(isFullAdministrator(db,account),true)
  db.exec('UPDATE auth_accounts SET is_active=0')
  assert.equal(isFullAdministrator(db,account),false)
  db.exec("UPDATE auth_accounts SET is_active=1;UPDATE employees SET employment_status='on_leave'")
  assert.equal(isFullAdministrator(db,account),false)
 }finally{db.close()}
})
