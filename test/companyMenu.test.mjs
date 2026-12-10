import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {applyV61Migration,ensureV61Schema} from '../server/migrationV61.mjs'
import {readMenu,saveMenu,readPersonalMenu,savePersonalMenu} from '../server/menuLayoutService.mjs'
import {defaultMenuLayout,normalizeMenuLayout,validMenuLayout} from '../shared/menuLayout.js'
function fixture(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON;CREATE TABLE schema_meta(version INTEGER);INSERT INTO schema_meta VALUES(60);CREATE TABLE employees(id INTEGER PRIMARY KEY,employment_status TEXT);INSERT INTO employees VALUES(9,'active'),(10,'active');CREATE TABLE auth_accounts(id INTEGER PRIMARY KEY,username TEXT,is_active INTEGER,employee_id INTEGER,role TEXT,system_role TEXT);INSERT INTO auth_accounts VALUES(9,'kcadmin',1,9,'admin','owner_admin'),(10,'another-admin',1,10,'admin','operations_admin');");applyV61Migration(db);return db}
test('pinned owner can write; a caller role or spoofed username cannot replace the full-admin database grant',()=>{const db=fixture(),payload={layout:defaultMenuLayout(),revision:0};assert.equal(readMenu(db,{id:9}).canEdit,true);for(const user of [{id:10,role:'owner_admin',username:'kcadmin'},{role:'owner_admin'},{}])assert.throws(()=>saveMenu(db,user,payload),e=>e.statusCode===403);assert.equal(db.prepare('SELECT COUNT(*) n FROM company_menu_audit').get().n,0);db.close()})
test('company order persists for other accounts, stale and invalid updates are atomic',()=>{const db=fixture(),layout=defaultMenuLayout();layout.top.reverse();layout.documents.reverse();saveMenu(db,{id:9},{layout,revision:0});assert.deepEqual(readMenu(db,{id:10}).layout,layout);assert.throws(()=>saveMenu(db,{id:9},{layout,revision:0}),e=>e.statusCode===409);assert.throws(()=>saveMenu(db,{id:9},{layout:{...layout,top:['sales']},revision:1}),e=>e.statusCode===400);assert.equal(readMenu(db,{id:9}).revision,1);assert.equal(db.prepare('SELECT COUNT(*) n FROM company_menu_audit').get().n,1);db.close()})
test('owner binding survives username changes and migration reruns',()=>{const db=fixture();db.exec("UPDATE auth_accounts SET username='renamed' WHERE id=9;UPDATE auth_accounts SET username='kcadmin' WHERE id=10;");ensureV61Schema(db);assert.equal(readMenu(db,{id:9}).canEdit,true);assert.equal(readMenu(db,{id:10}).canEdit,false);assert.equal(db.prepare('SELECT MAX(version) v FROM schema_meta').get().v,61);db.close()})
test('a pinned owner must remain enabled and employed to change company defaults',()=>{
 const db=fixture();try{
  const account={id:9},payload={layout:defaultMenuLayout(),revision:0}
  db.exec('UPDATE auth_accounts SET is_active=0 WHERE id=9')
  assert.equal(readMenu(db,account).canEdit,false)
  assert.throws(()=>saveMenu(db,account,payload),{statusCode:403})
  db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=9;UPDATE employees SET employment_status='inactive' WHERE id=9")
  assert.equal(readMenu(db,account).canEdit,false)
  assert.throws(()=>saveMenu(db,account,payload),{statusCode:403})
  assert.equal(db.prepare('SELECT COUNT(*) n FROM company_menu_audit').get().n,0)
  assert.equal(db.prepare('SELECT owner_account_id FROM company_menu').get().owner_account_id,9)
 }finally{db.close()}
})

test('custom folders persist names and every page, retain auditing and reject stale saves',()=>{const db=fixture(),layout=defaultMenuLayout();layout.folders=[{id:'folder-office',name:'Office 工作',items:['dashboard','sales']}];layout.top=layout.top.filter(id=>id!=='dashboard');layout.documents=layout.documents.filter(id=>id!=='sales');layout.top.unshift('folder-office');layout.documentName='Bills';assert(validMenuLayout(layout));saveMenu(db,{id:9},{layout,revision:0});assert.deepEqual(readMenu(db,{id:10}).layout,layout);assert.deepEqual(JSON.parse(db.prepare('SELECT after_json FROM company_menu_audit').get().after_json),layout);assert.throws(()=>saveMenu(db,{id:10},{layout,revision:1}),e=>e.statusCode===403);assert.throws(()=>saveMenu(db,{id:9},{layout,revision:0}),e=>e.statusCode===409);db.close()})
test('folder validation prevents lost/duplicate pages, cycles, unknown pages and invalid names',()=>{for(const alter of [l=>l.documents.pop(),l=>l.top.push('sales'),l=>l.top.push('unknown'),l=>{l.folders=[{id:'folder-a',name:'A',items:['folder-a']}];l.top.push('folder-a')},l=>{l.folders=[{id:'folder-a',name:' ',items:[]}];l.top.push('folder-a')},l=>{l.documentName='x'.repeat(61)}]){const layout=defaultMenuLayout();alter(layout);assert.equal(validMenuLayout(layout),false)}})
test('legacy menu order is retained and missing notice inserted without writing on read',()=>{const db=fixture(),old=defaultMenuLayout();old.top.reverse();old.top=old.top.filter(id=>id!=='notices');db.prepare('UPDATE company_menu SET layout_json=?').run(JSON.stringify(old));const before=db.prepare('SELECT total_changes() n').get().n,r=readMenu(db,{id:9});assert.equal(r.layout.top.filter(id=>id==='notices').length,1);assert.deepEqual(r.layout.top.filter(id=>id!=='notices'),old.top);assert.equal(db.prepare('SELECT total_changes() n').get().n,before);assert(validMenuLayout(normalizeMenuLayout(r.layout)));db.close()})

test('page aliases persist and audit under pinned ownership, validate keys and survive moving pages',()=>{
 const db=fixture(),layout=defaultMenuLayout();layout.pageNames={'purchase-bills':'收购单','sales':'Factory settlements'}
 try{
  const saved=saveMenu(db,{id:9},{layout,revision:0});assert.deepEqual(saved.layout.pageNames,layout.pageNames)
  assert.deepEqual(readMenu(db,{id:10}).layout.pageNames,layout.pageNames)
  assert.equal(JSON.parse(db.prepare('SELECT after_json FROM company_menu_audit').get().after_json).pageNames.sales,'Factory settlements')
  assert.throws(()=>saveMenu(db,{id:10},{layout,revision:1}),e=>e.statusCode===403)
  for(const names of [{unknown:'Name'},{sales:''},{sales:'x'.repeat(61)},['Name'],null])assert.equal(validMenuLayout({...layout,pageNames:names}),false)
  const moved=structuredClone(layout);moved.documents=moved.documents.filter(id=>id!=='sales');moved.top.push('sales');assert.equal(normalizeMenuLayout(moved).pageNames.sales,'Factory settlements')
  delete moved.pageNames.sales;assert.equal(saveMenu(db,{id:9},{layout:moved,revision:1}).layout.pageNames.sales,undefined)
  assert.equal(validMenuLayout(defaultMenuLayout()),true)
 }finally{db.close()}
})


test('personal layout is isolated by authenticated account, persists, and rejects stale/invalid edits',()=>{
 const db=fixture();try{
  const initial=readPersonalMenu(db,{id:10}),layout=structuredClone(initial.layout)
  layout.documents=layout.documents.filter(x=>x!=='sales');layout.top.unshift('sales')
  const saved=savePersonalMenu(db,{id:10},{layout,hidden:['vehicles'],shortcuts:['sales','earnings'],revision:0,accountId:9})
  assert.equal(saved.layout.top[0],'sales');assert.equal(saved.revision,1)
  assert.deepEqual(readPersonalMenu(db,{id:10}).hidden,['vehicles'])
  assert.equal(readPersonalMenu(db,{id:9}).revision,0)
  assert.deepEqual(readMenu(db,{id:9}).layout,defaultMenuLayout())
  assert.throws(()=>savePersonalMenu(db,{id:10},{...saved,revision:0}),e=>e.statusCode===409)
  for(const bad of [{hidden:['dashboard']},{hidden:['unknown']},{shortcuts:['sales','sales']}])assert.throws(()=>savePersonalMenu(db,{id:10},{...saved,...bad}),e=>e.statusCode===400)
  assert.throws(()=>readPersonalMenu(db,{}),e=>e.statusCode===403)
  ensureV61Schema(db);assert.equal(readPersonalMenu(db,{id:10}).revision,1)
 }finally{db.close()}
})

test('overview defaults include whole folders; individual deselections and empty selection persist',()=>{
 const db=fixture();try{
  const layout=defaultMenuLayout();layout.top=layout.top.filter(x=>x!=='staff');layout.top.push('folder-team');layout.folders=[{id:'folder-team',name:'Employee',items:['staff']}]
  saveMenu(db,{id:9},{layout,revision:0})
  const initial=readPersonalMenu(db,{id:10});assert(initial.shortcuts.includes('folder-team'));assert(initial.shortcuts.includes('sales'))
  let next=savePersonalMenu(db,{id:10},{...initial,shortcuts:['folder-team']});assert.deepEqual(next.shortcuts,['folder-team'])
  next=savePersonalMenu(db,{id:10},{...next,shortcuts:[]});assert.deepEqual(next.shortcuts,[])
  assert(readPersonalMenu(db,{id:9}).shortcuts.includes('folder-team'))
 }finally{db.close()}
})

test('unified save updates owner and company atomically, preserving other personal layouts',()=>{
 const db=fixture();try{
  const other=readPersonalMenu(db,{id:10});savePersonalMenu(db,{id:10},{...other,hidden:['vehicles']})
  const mine=readPersonalMenu(db,{id:9}),layout=structuredClone(mine.layout)
  layout.top=layout.top.filter(id=>id!=='attendance');layout.top.push('folder-team');layout.folders=[{id:'folder-team',name:'Employee',items:['attendance']}]
  const saved=savePersonalMenu(db,{id:9},{...mine,layout,companyDefault:true})
  assert.deepEqual(saved.layout,readMenu(db,{id:9}).layout)
  assert(readPersonalMenu(db,{id:10}).layout.top.includes('attendance'))
  assert.throws(()=>savePersonalMenu(db,{id:10},{...readPersonalMenu(db,{id:10}),companyDefault:true}),e=>e.statusCode===403)
  assert.throws(()=>savePersonalMenu(db,{id:9},{...saved,companyDefault:true,companyRevision:0}),e=>e.statusCode===409)
  assert.equal(readPersonalMenu(db,{id:9}).revision,saved.revision)
 }finally{db.close()}
})
test('new leave archive joins the existing employee folder once',()=>{
 const layout=defaultMenuLayout();layout.top=layout.top.filter(id=>!['staff','leave-records'].includes(id));layout.top.push('folder-team');layout.folders=[{id:'folder-team',name:'Employee',items:['staff']}]
 const next=normalizeMenuLayout(layout);assert.deepEqual(next.folders[0].items,['staff','leave-records']);assert(!next.top.includes('leave-records'));assert.deepEqual(normalizeMenuLayout(next),next)
})


test('full administrator can save company defaults with audit while owner binding and personal layouts stay intact',()=>{
 const db=fixture();try{
  db.exec("UPDATE auth_accounts SET system_role='owner_admin' WHERE id=10")
  const admin={id:10,role:'owner_admin'},initial=readPersonalMenu(db,admin),layout=structuredClone(initial.layout)
  assert.equal(initial.companyCanEdit,true)
  layout.top.reverse()
  const saved=savePersonalMenu(db,admin,{...initial,layout,companyDefault:true})
  assert.deepEqual(readMenu(db,{id:9}).layout,layout)
  assert.equal(db.prepare('SELECT owner_account_id FROM company_menu WHERE id=1').get().owner_account_id,9)
  assert.equal(db.prepare('SELECT account_id FROM company_menu_audit').get().account_id,10)
  assert.throws(()=>savePersonalMenu(db,admin,{...saved,companyDefault:true,companyRevision:0}),e=>e.statusCode===409)
  const before=db.prepare('SELECT COUNT(*) n FROM company_menu_audit').get().n
  db.exec("UPDATE auth_accounts SET system_role='operations_admin' WHERE id=10")
  assert.equal(readMenu(db,admin).canEdit,false)
  assert.throws(()=>saveMenu(db,admin,{layout,revision:1}),e=>e.statusCode===403)
  db.exec("UPDATE auth_accounts SET system_role='owner_admin',is_active=0 WHERE id=10")
  assert.equal(readMenu(db,admin).canEdit,false)
  db.exec("UPDATE auth_accounts SET is_active=1 WHERE id=10;UPDATE employees SET employment_status='inactive' WHERE id=10")
  assert.equal(readMenu(db,admin).canEdit,false)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM company_menu_audit').get().n,before)
 }finally{db.close()}
})
