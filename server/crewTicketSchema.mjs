// New tickets require individual crew registration. Existing ticket membership
// and paid snapshots are deliberately not migrated or reinterpreted.
export const crewTicketSchema=`
CREATE TABLE IF NOT EXISTS cargo_ticket_crew_sources(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 record_id INTEGER NOT NULL REFERENCES unloading_weight_records(id),
 batch_id INTEGER NOT NULL REFERENCES cargo_batches(id),
 eligible_crew_json TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cargo_crew_source_record ON cargo_ticket_crew_sources(record_id,id);
CREATE TABLE IF NOT EXISTS cargo_ticket_crew_claims(
 source_id INTEGER NOT NULL REFERENCES cargo_ticket_crew_sources(id),
 employee_id INTEGER NOT NULL REFERENCES employees(id),
 name_snapshot TEXT NOT NULL,
 reviewed_revision TEXT NOT NULL,
 confirmed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(source_id,employee_id)
);
CREATE TRIGGER IF NOT EXISTS cargo_crew_sources_no_update BEFORE UPDATE ON cargo_ticket_crew_sources BEGIN SELECT RAISE(ABORT,'Immutable ticket crew source'); END;
CREATE TRIGGER IF NOT EXISTS cargo_crew_sources_no_delete BEFORE DELETE ON cargo_ticket_crew_sources BEGIN SELECT RAISE(ABORT,'Permanent ticket crew source'); END;
CREATE TRIGGER IF NOT EXISTS cargo_crew_claims_no_update BEFORE UPDATE ON cargo_ticket_crew_claims BEGIN SELECT RAISE(ABORT,'Immutable ticket crew registration'); END;
CREATE TRIGGER IF NOT EXISTS cargo_crew_claims_no_delete BEFORE DELETE ON cargo_ticket_crew_claims BEGIN SELECT RAISE(ABORT,'Permanent ticket crew registration'); END;
`
export const ensureCrewTicketSchema=db=>db.exec(crewTicketSchema)
export const hasCrewTicketSchema=db=>Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE name='cargo_ticket_crew_sources'").get())
export function ticketCrewSource(db,recordId){return hasCrewTicketSchema(db)?db.prepare('SELECT * FROM cargo_ticket_crew_sources WHERE record_id=? ORDER BY id DESC LIMIT 1').get(recordId)||null:null}
export function startTicketCrewRegistration(db,recordId,batch){
 ensureCrewTicketSchema(db)
 const previous=ticketCrewSource(db,recordId)
 if(previous?.batch_id===batch.id)return previous
 const people=new Map(JSON.parse(batch.eligible_crew_json||'[]').map(c=>[Number(c.id),{id:Number(c.id),name:c.name}]))
 for(const c of db.prepare("SELECT employee_id id,name_snapshot name FROM cargo_batch_members WHERE batch_id=? AND role='crew'").all(batch.id))people.set(c.id,c)
 people.delete(batch.driver_employee_id)
 db.prepare('INSERT INTO cargo_ticket_crew_sources(record_id,batch_id,eligible_crew_json) VALUES(?,?,?)').run(recordId,batch.id,JSON.stringify([...people.values()]))
 return ticketCrewSource(db,recordId)
}
export function ticketCrewMembership(db,recordId,batchId,legacyMembers){
 const source=ticketCrewSource(db,recordId)
 if(!source)return {members:legacyMembers,unclaimed:[],source:null,stale:false}
 const drivers=legacyMembers.filter(m=>m.role==='driver')
 if(source.batch_id!==batchId)return {members:drivers,unclaimed:[],source,stale:true}
 const claims=db.prepare("SELECT employee_id employeeId,name_snapshot name,'crew' role FROM cargo_ticket_crew_claims WHERE source_id=?").all(source.id)
 const eligible=JSON.parse(source.eligible_crew_json),ids=new Set(eligible.map(c=>c.id))
 return {source,stale:false,members:[...drivers,...claims.filter(c=>ids.has(c.employeeId))],unclaimed:eligible.filter(c=>!claims.some(m=>m.employeeId===c.id))}
}
