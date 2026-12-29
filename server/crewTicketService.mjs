import {createHash} from 'node:crypto'
import {cargoAttributionSql} from './cargoCorrections.mjs'
import {cargoReviewRequired} from './cargoControl.mjs'
import {ticketCrewMembership} from './crewTicketSchema.mjs'
import {salesTicket} from './legacySalesEarnings.mjs'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
const fail=(code,statusCode=409)=>{throw Object.assign(Error(code),{code,statusCode})}
function crew(db,ctx){
 const e=db.prepare("SELECT id,name FROM employees WHERE id=? AND is_active=1 AND employment_status='active'").get(Number(ctx.employeeId))
 if(ctx.role!=='crew'||!e)fail('CREW_TICKET_ACCESS',403)
 return e
}
function records(db){
 const attr=cargoAttributionSql(db)
 return db.prepare(`SELECT w.id,w.status,w.confirmed_weight_kg weightKg,COALESCE(meta.delivery_date,w.service_date) deliveryDate,w.confirmed_at confirmedAt,
 u.ticket_number ticketNumber,b.id batchId,b.collection_date collectionDate,b.plate_snapshot plate,b.driver_name_snapshot driverName
 FROM cargo_batch_unloads u ${attr.join} JOIN unloading_weight_records w ON w.id=u.record_id JOIN cargo_batches b ON b.id=${attr.batchId}
 LEFT JOIN cargo_ticket_metadata meta ON meta.record_id=w.id WHERE w.status='confirmed' ORDER BY w.id DESC`).all()
}
function state(db,r){
 const members=db.prepare('SELECT employee_id employeeId,name_snapshot name,role FROM cargo_batch_members WHERE batch_id=?').all(r.batchId)
 return ticketCrewMembership(db,r.id,r.batchId,members)
}
const authorized=(s,id)=>s.source?(!s.stale&&JSON.parse(s.source.eligible_crew_json).some(c=>c.id===id)):s.members.some(m=>m.employeeId===id&&m.role==='crew')
function ledger(db,id){
 const sales=new Map()
 for(const row of db.prepare('SELECT id,settlement_date,lines_json,revision FROM sales_settlements').all())for(const [index,line] of JSON.parse(row.lines_json).entries()){
  const key=salesTicket(line.slipNumber),items=sales.get(key)||[]
  items.push({id:row.id,index,revision:row.revision,date:row.settlement_date,weight:Number(line.weightKg)});sales.set(key,items)
 }
 const payments=db.prepare('SELECT period_start,snapshot_json FROM earnings_payments WHERE employee_id=?').all(id).map(p=>({...p,snapshot:JSON.parse(p.snapshot_json)}))
 return {sales,payments}
}
const periodStart=date=>date?.slice(0,7)+(Number(date?.slice(8,10))<=15?'-01':'-16')
function view(db,ctx,r,s,financial){
 const {sales:byTicket,payments}=financial||ledger(db,Number(ctx.employeeId)),sales=byTicket.get(salesTicket(r.ticketNumber))||[]
 const matched=sales.length===1&&Number.isFinite(sales[0].weight)&&sales[0].weight>0
 const registered=s.members.some(m=>m.employeeId===Number(ctx.employeeId)&&m.role==='crew')
 const pending=Boolean(db.prepare("SELECT 1 FROM cargo_ticket_reviews WHERE record_id=? AND status='pending'").get(r.id))||cargoReviewRequired(db,r.id)||s.stale
 const target=periodStart(matched?sales[0].date:r.collectionDate)
 const locked=!registered&&payments.some(p=>p.period_start===target||p.snapshot.details?.some(d=>Number(d.recordId)===r.id||salesTicket(d.ticket)===salesTicket(r.ticketNumber)))
 const revision=createHash('sha256').update(JSON.stringify({r,source:s.source,sales,pending})).digest('hex')
 return {recordId:r.id,ticketNumber:r.ticketNumber,collectionDate:r.collectionDate,deliveryDate:r.deliveryDate,plate:r.plate,driverName:r.driverName,weightKg:r.weightKg,
  settledKg:matched?sales[0].weight:null,settlementDate:matched?sales[0].date:null,registered,canRegister:Boolean(s.source)&&!registered&&!pending&&!locked,reviewRequired:pending,paymentLocked:locked,revision}
}
export function lookupCrewTicket(db,ctx,ticketNumber){
 const e=crew(db,ctx),key=salesTicket(ticketNumber)
 if(!key||String(ticketNumber).length>100)fail('CREW_TICKET_NOT_FOUND',404)
 const matches=records(db).filter(r=>salesTicket(r.ticketNumber)===key)
 const readable=matches.filter(r=>authorized(state(db,r),e.id))
 if(!readable.length)fail('CREW_TICKET_NOT_FOUND',404)
 if(matches.length!==1)fail('CREW_TICKET_AMBIGUOUS')
 return view(db,ctx,readable[0],state(db,readable[0]))
}
export function listCrewTickets(db,ctx){
 const e=crew(db,ctx),all=records(db),counts=new Map(),financial=ledger(db,e.id)
 for(const r of all)counts.set(salesTicket(r.ticketNumber),(counts.get(salesTicket(r.ticketNumber))||0)+1)
 return {items:all.flatMap(r=>{const s=state(db,r);if(!authorized(s,e.id))return [];const item=view(db,ctx,r,s,financial);return [{...item,ambiguous:counts.get(salesTicket(r.ticketNumber))!==1,canRegister:item.canRegister&&counts.get(salesTicket(r.ticketNumber))===1}]})}
}
export function claimCrewTicket(db,ctx,p){return withImmediateTransaction(db,()=>{
 const e=crew(db,ctx)
 if(p.confirmed!==true||!Number.isSafeInteger(p.recordId)||typeof p.revision!=='string')fail('CREW_TICKET_CONFIRM',400)
 const current=lookupCrewTicket(db,ctx,p.ticketNumber)
 if(current.recordId!==p.recordId)fail('CREW_TICKET_STALE')
 if(current.registered)return {...current,replayed:true}
 if(current.revision!==p.revision)fail('CREW_TICKET_STALE')
 if(current.reviewRequired)fail('CREW_TICKET_REVIEW')
 if(current.paymentLocked)fail('CREW_TICKET_PAID')
 if(!current.canRegister)fail('CREW_TICKET_ACCESS',403)
 const r=records(db).find(r=>r.id===p.recordId),s=state(db,r)
 db.prepare('INSERT INTO cargo_ticket_crew_claims(source_id,employee_id,name_snapshot,reviewed_revision) VALUES(?,?,?,?)').run(s.source.id,e.id,e.name,p.revision)
 db.prepare('INSERT INTO audit_logs(action,entity_type,entity_id,after_json) VALUES(?,?,?,?)').run('crew_ticket_registered','unloading_weight',String(r.id),JSON.stringify({employeeId:e.id,name:e.name,ticketNumber:r.ticketNumber,sourceId:s.source.id,reviewedRevision:p.revision}))
 return {...lookupCrewTicket(db,ctx,p.ticketNumber),replayed:false}
})}
