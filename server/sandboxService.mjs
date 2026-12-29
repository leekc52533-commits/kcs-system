import fs from 'node:fs'
import path from 'node:path'
import {sandboxMode,sandboxPaths} from './sandboxConfig.mjs'
const fail=(message,statusCode=403)=>{throw Object.assign(Error(message),{statusCode})}
function manager(db,ctx){
 if(!sandboxMode||ctx.role!=='owner_admin'||!db.prepare("SELECT 1 FROM auth_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.id=? AND a.is_active=1 AND a.system_role='owner_admin' AND e.is_active=1 AND e.employment_status='active'").get(ctx.id))fail('Test administrator access required')
}
export function sandboxStatus(db,ctx){
 const {data}=sandboxPaths()
 return {mode:'sandbox',generation:path.basename(data),canReset:ctx.role==='owner_admin',seededDate:db.prepare('SELECT seeded_date FROM sandbox_scenario WHERE id=1').get()?.seeded_date}
}
export function requestSandboxReset(db,ctx,p){
 manager(db,ctx)
 const {root,data}=sandboxPaths(),generation=path.basename(data)
 if(p.confirmation!=='RESET TEST'||p.generation!==generation)fail('Refresh the test system and confirm RESET TEST',409)
 const file=path.join(root,'reset-request.json')
 try{fs.writeFileSync(file,JSON.stringify({generation,actor:ctx.id,at:new Date().toISOString()}),{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e;fail('Test reset already requested',409)}
 return {resetting:true}
}
export function setSandboxLocation(db,ctx,p){
 manager(db,ctx)
 if(p.confirmed!==true||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||p.latitude< -90||p.latitude>90||p.longitude< -180||p.longitude>180)fail('Valid test location and confirmation required',400)
 db.exec('BEGIN IMMEDIATE')
 try{
  const changed=db.prepare("UPDATE branches SET latitude=?,longitude=? WHERE jodoo_branch_id LIKE 'TEST-%'").run(p.latitude,p.longitude).changes
  db.prepare("UPDATE operational_locations SET latitude=?,longitude=? WHERE location_code LIKE 'TEST-%'").run(p.latitude,p.longitude)
  db.prepare("UPDATE dispatches SET start_latitude=?,start_longitude=?,end_latitude=?,end_longitude=? WHERE vehicle_id=(SELECT id FROM vehicles WHERE vehicle_code='TEST TRUCK')").run(p.latitude,p.longitude,p.latitude,p.longitude)
  db.prepare("INSERT INTO audit_logs(action,entity_type,entity_id,after_json) VALUES('sandbox_location','sandbox','1',?)").run(JSON.stringify({actor:ctx.id,latitude:p.latitude,longitude:p.longitude,changed}))
  db.exec('COMMIT');return {ok:true,changed}
 }catch(e){db.exec('ROLLBACK');throw e}
}

// Keep room on the shared disk. Reset remains available when testing fills storage.
export function assertSandboxWriteCapacity(){
 const {data}=sandboxPaths(),disk=fs.statfsSync(data)
 if(disk.bavail*disk.bsize<512*1024*1024)fail('Test storage is low. Reset test data before continuing.',507)
}
