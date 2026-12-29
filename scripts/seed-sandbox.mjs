import fs from 'node:fs'
import path from 'node:path'
import {sandboxMode,sandboxPaths} from '../server/sandboxConfig.mjs'
if(!sandboxMode)throw Error('Sandbox mode required')
const {db}=await import('../server/database.mjs')
// Fresh test databases need the historical optional schema helpers too.
for(let version=27;version<=60;version++){const migration=await import(`../server/migrationV${version}.mjs`);migration[`ensureV${version}Schema`]?.(db)}
const {hashPassword}=await import('../server/authService.mjs')
const {routeSignature}=await import('../server/routeApprovalState.mjs')
const {kuchingDate,addCalendarDays}=await import('../shared/kuchingTime.js')
const {root}=sandboxPaths(),credentials=JSON.parse(fs.readFileSync(path.join(root,'accounts.json'),'utf8')),today=kuchingDate()
if(db.prepare('SELECT COUNT(*) n FROM auth_accounts').get().n)throw Error('Seed refuses an existing account database')
db.exec('BEGIN IMMEDIATE')
try{
 db.exec('CREATE TABLE sandbox_scenario(id INTEGER PRIMARY KEY CHECK(id=1),seeded_date TEXT NOT NULL)')
 db.prepare('INSERT INTO sandbox_scenario VALUES(1,?)').run(today)
 const people={}
 for(const [username,role,job,name] of [['test-admin','owner_admin','Admin','TEST Administrator'],['test-driver','driver','Driver','TEST Driver'],['test-crew','crew','Attendant / Crew','TEST Attendant']]){
  const id=Number(db.prepare("INSERT INTO employees(employee_code,name,job_role,employment_status,is_active,employment_type,employment_start_date) VALUES(?,?,?,'active',1,'Permanent',?)").run(username.toUpperCase(),name,job,today).lastInsertRowid)
  db.prepare("INSERT INTO employee_job_roles(employee_id,role,is_primary,created_by) VALUES(?,?,1,'TEST seed')").run(id,job)
  db.prepare("INSERT INTO auth_accounts(employee_id,username,password_hash,role,system_role,must_change_password,preferred_language,created_by) VALUES(?,?,?,?,?,0,'zh','TEST seed')").run(id,username,hashPassword(credentials[username]),role==='owner_admin'?'admin':role,role)
  people[role]=id
 }
 const adminAccount=db.prepare("SELECT id FROM auth_accounts WHERE username='test-admin'").get().id
 db.prepare('INSERT INTO company_menu(id,owner_account_id) VALUES(1,?)').run(adminAccount)
 const yard=Number(db.prepare("INSERT INTO operational_locations(location_code,name,location_type,operational_type,address,latitude,longitude,can_start,can_end) VALUES('TEST-YARD','TEST Yard','depot','Company Yard','TEST location - set current GPS',1.55,110.35,1,1)").run().lastInsertRowid)
 for(const id of [people.driver,people.crew])db.prepare("INSERT INTO attendance_settings(employee_id,mode,location_id,radius_m,changed_by,changed_at) VALUES(?,'company',?,200,?,CURRENT_TIMESTAMP)").run(id,yard,adminAccount)
 const vehicle=Number(db.prepare("INSERT INTO vehicles(vehicle_code,registration_number,status,operational_status,is_common,capacity_kg) VALUES('TEST TRUCK','TEST-001','available','active',1,5000)").run().lastInsertRowid)
 const zone=Number(db.prepare("INSERT INTO zone_groups(name,code) VALUES('TEST Zone','TEST')").run().lastInsertRowid)
 const area=Number(db.prepare("INSERT INTO areas(jodoo_area_id,name,zone_group_id,zone_assignment_status,confirmed_zone_group_id) VALUES('TEST-AREA','TEST Area',?,'confirmed',?)").run(zone,zone).lastInsertRowid)
 const product=db.prepare("SELECT id,material_id FROM material_products WHERE product_code='OCC'").get()
 const level=Number(db.prepare("INSERT INTO material_price_levels(material_id,product_id,price_amount,price_cents,effective_date,is_fixed) VALUES(?,?,0.20,20,?,1)").run(product.material_id,product.id,today).lastInsertRowid)
 const branches=[]
 for(const [i,payment] of [[1,'Credit'],[2,'Cash']]){
  const customer=Number(db.prepare('INSERT INTO customers(jodoo_customer_id,name,payment_type,default_payment_type) VALUES(?,?,?,?)').run('TEST-C'+i,'TEST Customer '+i,payment,payment).lastInsertRowid)
  const branch=Number(db.prepare("INSERT INTO branches(jodoo_branch_id,customer_id,area_id,branch_name,address,latitude,longitude,payment_type) VALUES(?,?,?,?,'TEST address',1.55,110.35,?)").run('TEST-B'+i,customer,area,'TEST Branch '+i,payment).lastInsertRowid)
  db.prepare('INSERT INTO customer_product_pricing(customer_id,product_id,standard_price_level_id) VALUES(?,?,?)').run(customer,product.id,level)
  db.prepare('INSERT OR REPLACE INTO branch_product_availability(branch_id,product_id,is_selectable) VALUES(?,?,1)').run(branch,product.id)
  branches.push(branch)
 }
 const plan=Number(db.prepare("INSERT INTO weekly_dispatch_plans(week_start,status,generated_by) VALUES(?,'approved','TEST seed')").run(today).lastInsertRowid)
 for(const [index,date] of [today,addCalendarDays(today,1)].entries()){
  const day=Number(db.prepare('INSERT INTO dispatch_days(weekly_plan_id,dispatch_date,status,approved_revision) VALUES(?,?,?,?)').run(plan,date,index?'draft':'approved',index?null:1).lastInsertRowid)
  const dispatch=Number(db.prepare("INSERT INTO dispatches(dispatch_date,vehicle_id,driver_id,assistant_id,start_location_id,start_location_name,start_latitude,start_longitude,end_location_id,end_location_name,end_latitude,end_longitude,status) VALUES(?,?,?,?,?,'TEST Yard',1.55,110.35,?,'TEST Factory',1.55,110.35,'draft')").run(date,vehicle,people.driver,people.crew,yard,yard).lastInsertRowid)
  const trip=Number(db.prepare('INSERT INTO dispatch_trips(dispatch_day_id,dispatch_id,trip_number,area_id) VALUES(?,?,1,?)').run(day,dispatch,area).lastInsertRowid)
  db.prepare('INSERT INTO dispatch_vehicle_assistants(dispatch_day_id,vehicle_id,employee_id) VALUES(?,?,?)').run(day,vehicle,people.crew)
  for(const [i,branch] of branches.entries())db.prepare("INSERT INTO dispatch_stops(dispatch_id,dispatch_trip_id,branch_id,stop_sequence,status,service_date,route_number,route_stop_sequence,zone_group_id_snapshot,area_name_snapshot) VALUES(?,?,?,?,'locked',?,1,?,?,'TEST Area')").run(dispatch,trip,branch,i+1,date,i+1,zone)
  db.prepare("INSERT INTO daily_route_assignments(dispatch_day_id,route_number,vehicle_id,assigned_by) VALUES(?,1,?,'TEST seed')").run(day,vehicle)
  if(!index)db.prepare("INSERT INTO daily_route_approvals(dispatch_day_id,route_number,route_signature,actor,reason) VALUES(?,1,?,'TEST administrator','Ready for testing')").run(day,routeSignature(db,day,1))
 }
 db.prepare("INSERT INTO buyers(buyer_code,buyer_name) VALUES('TEST-FACTORY','TEST Factory')").run()
 db.prepare('INSERT INTO cash_float_accounts(employee_id,target_float_cents,low_balance_threshold_cents) VALUES(?,50000,10000)').run(people.driver)
 db.prepare('INSERT INTO cash_float_members(employee_id,is_selected) VALUES(?,1)').run(people.driver)
 db.prepare("INSERT INTO cash_float_transactions(employee_id,transaction_type,amount_cents,service_date,description,created_by_employee_id,created_by_name_snapshot,created_at) VALUES(?,'top_up',50000,?,'TEST funds only',?,'TEST Administrator',CURRENT_TIMESTAMP)").run(people.driver,today,people.owner_admin)
 db.prepare("INSERT INTO cargo_cutover(id,cutoff_date,actor,manifest_json) VALUES(1,?,'TEST seed','{}')").run(today)
 if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Sandbox seed foreign keys invalid')
 db.exec('COMMIT');console.log('Sandbox scenario ready: synthetic accounts, today/tomorrow routes and TEST funds')
}catch(e){db.exec('ROLLBACK');throw e}finally{db.close()}
