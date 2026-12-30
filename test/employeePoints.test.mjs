import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {ensureEmployeePointsSchema} from '../server/employeePointsSchema.mjs'
import {pointsRules,appealWindow,appealOpen} from '../shared/employeePoints.js'
import * as s from '../server/employeePointsService.mjs'
let seq=0
const at=v=>new Date(v),manager={employeeId:1,role:'owner_admin'},supervisor={employeeId:4,role:'supervisor'},employee={employeeId:2,role:'driver'},crew={employeeId:3,role:'crew'}
function fixture(){const db=new DatabaseSync(':memory:');db.exec(`PRAGMA foreign_keys=ON;CREATE TABLE employees(id INTEGER PRIMARY KEY,name TEXT,employee_code TEXT,employment_start_date TEXT,employment_end_date TEXT,employment_status TEXT,is_active INTEGER);INSERT INTO employees VALUES(1,'Manager','M1','2020-01-01',NULL,'active',1),(2,'Driver','E2','2027-01-01',NULL,'active',1),(3,'Crew','E3','2020-02-01',NULL,'active',1),(4,'Supervisor','M4','2020-01-01',NULL,'active',1);CREATE TABLE employee_employment_history(id INTEGER PRIMARY KEY,employee_id INTEGER,start_date TEXT,end_date TEXT,last_working_day TEXT);CREATE TABLE protected_wages(id INTEGER PRIMARY KEY,amount INTEGER);INSERT INTO protected_wages VALUES(1,99999);`);ensureEmployeePointsSchema(db);return db}
const payload=(extra={})=>({eventDate:'2027-01-05',sourceKey:'case-'+(++seq),requestKey:'request-'+seq,employeeIds:[2],ruleCodes:['B06','C02'],reason:'Verified original task',evidenceNote:'Original work record',confirmed:true,...extra})
const jpeg={name:'proof.jpg',dataUrl:'data:image/jpeg;base64,/9j/2Q=='}
function completeYear(db,id,now){for(let m=1;m<=12;m++){const month=`2027-${String(m).padStart(2,'0')}`,r=s.pointsMonthly(db,manager,month,{},now).items.find(e=>e.id===id);s.certifyPointsMonth(db,manager,{employeeId:id,month,complete:true,reason:'All source records verified',revision:r.revision,confirmed:true},now)}}
test('catalog matches adopted counts, changed scores, exclusions and dismissal separation',()=>{
 assert.equal(pointsRules.length,96);assert.equal(pointsRules.filter(r=>r.kind==='deduction').length,68);assert.equal(pointsRules.filter(r=>r.kind==='bonus').length,25);assert.equal(pointsRules.filter(r=>r.kind==='disciplinary').length,3)
 for(const c of ['A06','E01','E06','F05','I04','J07','J10','J11','J12','J13','K05','K06'])assert.equal(pointsRules.find(r=>r.code===c),undefined)
 for(const [c,n] of [['A02',-10],['J04',-10],['J05',-30],['K01',-30],['M01',-30],['M02',15]])assert.equal(pointsRules.find(r=>r.code===c).points,n)
 for(const r of pointsRules)assert.ok(r.title.zh&&r.title.en&&r.title.ms)
})
test('Malaysia appeal window precisely next day 08:00 inclusive to midnight exclusive, including year rollover',()=>{
 assert.deepEqual(appealWindow('2027-01-05T16:01:00Z'),{startsAt:'2027-01-07T00:00:00.000Z',endsAt:'2027-01-07T16:00:00.000Z'})
 assert.equal(appealOpen('2027-12-31T00:00:00Z','2028-01-01T00:00:00Z'),true)
 assert.equal(appealOpen('2027-01-05T01:00:00Z','2027-01-05T23:59:59Z'),false)
 assert.equal(appealOpen('2027-01-05T01:00:00Z','2027-01-06T15:59:59Z'),true)
 assert.equal(appealOpen('2027-01-05T01:00:00Z','2027-01-06T16:00:00Z'),false)
})
test('stack independent deductions and bonuses, no floors/caps, preserve wages and source, idempotency',()=>{
 const db=fixture(),now=at('2027-02-01T01:00:00Z'),p=payload();const first=s.createPointsEvent(db,manager,p,now);assert.equal(s.createPointsEvent(db,manager,p,now).id,first.id)
 assert.throws(()=>s.createPointsEvent(db,manager,{...p,reason:'changed'},now),/POINTS_STALE/)
 assert.throws(()=>s.createPointsEvent(db,manager,{...p,requestKey:'another-key'},now),/POINTS_DUPLICATE/)
 for(let i=0;i<7;i++)s.createPointsEvent(db,manager,payload({ruleCodes:['J05']}),now)
 s.createPointsEvent(db,manager,payload({ruleCodes:['P16','P17','P21']}),now)
 assert.equal(s.pointsMonthly(db,manager,'2027-01',{},now).items.find(r=>r.id===2).total,100-15-210+8)
 assert.equal(db.prepare('SELECT amount FROM protected_wages').get().amount,99999)
 assert.throws(()=>db.exec('DELETE FROM employee_points_entries'),/immutable/)
 ensureEmployeePointsSchema(db);assert.equal(s.pointsData(db,employee,{personal:true},now).entries.length,12)
 db.close()
})
test('property return per participant requires group photo; late return -30 only; no guessed termination',()=>{
 const db=fixture(),now=at('2027-01-06T00:00:00Z')
 assert.throws(()=>s.createPointsEvent(db,manager,payload({ruleCodes:['M02'],employeeIds:[2,3]}),now),/POINTS_PROOF/)
 s.createPointsEvent(db,manager,payload({ruleCodes:['M02'],employeeIds:[2,3],photos:[jpeg],groupPhotoConfirmed:true}),now)
 for(const ctx of [employee,crew])assert.equal(s.pointsData(db,ctx,{personal:true},now).entries[0].points,15)
 assert.throws(()=>s.createPointsEvent(db,manager,payload({ruleCodes:['M01','M02'],photos:[jpeg],groupPhotoConfirmed:true}),now),/POINTS_FIELDS/)
 s.createPointsEvent(db,manager,payload({ruleCodes:['M01','J06']}),now)
 assert.equal(db.prepare('SELECT is_active FROM employees WHERE id=2').get().is_active,1)
 assert.equal(s.pointsData(db,employee,{personal:true},now).entries.find(r=>r.rule_code==='M01').points,-30)
 db.close()
})
test('roles, personal record scope, proof access and self-awards are enforced on server',()=>{
 const db=fixture(),now=at('2027-01-06T00:00:00Z');s.createPointsEvent(db,manager,payload({photos:[jpeg]}),now)
 for(const ctx of [employee,crew,{employeeId:3,role:'office'}])assert.throws(()=>s.createPointsEvent(db,ctx,payload(),now),/POINTS_ACCESS/)
 assert.throws(()=>s.createPointsEvent(db,manager,payload({employeeIds:[1]}),now),/POINTS_SELF/)
 assert.throws(()=>s.pointsData(db,employee,{},now),/POINTS_ACCESS/)
 assert.equal(s.pointsData(db,crew,{personal:true},now).entries.length,0)
 const id=s.pointsData(db,employee,{personal:true},now).entries[0].id
 assert.throws(()=>s.pointsPhoto(db,crew,id,0),/POINTS_ACCESS/)
 assert.ok(s.pointsPhoto(db,employee,id,0).length)
 db.close()
})
test('appeal retries, time window, review and original record preserved',()=>{
 const db=fixture();s.createPointsEvent(db,manager,payload({ruleCodes:['J05']}),at('2027-01-05T01:00:00Z'))
 const r=s.pointsData(db,employee,{personal:true}).entries[0],p={reason:'Actual driving qualification evidence',photos:[jpeg],requestKey:'appeal-key'}
 assert.throws(()=>s.appealPoints(db,employee,r.id,p,at('2027-01-05T23:59:59Z')),/POINTS_WINDOW/)
 s.appealPoints(db,employee,r.id,p,at('2027-01-06T00:00:00Z'));s.appealPoints(db,employee,r.id,p,at('2027-01-06T17:00:00Z'))
 const appeal=s.pointsData(db,employee,{personal:true}).entries[0].appeal_id
 assert.throws(()=>s.reviewPointsAppeal(db,{...employee,role:'supervisor'},appeal,{decision:'overturned',reason:'checked',confirmed:true}),/POINTS_SELF/)
 s.reviewPointsAppeal(db,supervisor,appeal,{decision:'overturned',reason:'Verified valid qualification',confirmed:true},at('2027-01-07T00:00:00Z'))
 const result=s.pointsData(db,employee,{personal:true}).entries[0];assert.equal(result.points,-30);assert.ok(result.voided_at)
 assert.equal(s.pointsMonthly(db,manager,'2027-01',{},at('2027-02-01')).items.find(e=>e.id===2).total,100)
 db.close()
})
test('bill timer uses actual receipt + one hour, catch-up once per calendar day, stops at supplement',()=>{
 const db=fixture(),p={kind:'bill',ruleCode:'D02',employeeId:2,sourceKey:'TN123',description:'Fuel invoice 123',evidenceNote:'Actual receipt confirmed',receivedAt:'2027-01-05T09:00:00+08:00',requestKey:'task-key-001',confirmed:true}
 const {id}=s.createPointsTask(db,manager,p,at('2027-01-05T01:00:00Z'))
 s.accruePointsTasks(db,at('2027-01-05T02:00:00Z'));assert.equal(s.pointsData(db,employee,{personal:true}).entries.length,0)
 s.accruePointsTasks(db,at('2027-01-07T02:00:00Z'));s.accruePointsTasks(db,at('2027-01-07T02:01:00Z'))
 assert.equal(s.pointsData(db,employee,{personal:true}).entries.reduce((n,r)=>n+r.points,0),-2-3-3)
 s.submitPointsTask(db,employee,id,{note:'Actual receipt uploaded',photos:[jpeg],requestKey:'submit-task-001'},at('2027-01-07T03:00:00Z'))
 s.accruePointsTasks(db,at('2027-01-10T02:00:00Z'));assert.equal(s.pointsData(db,employee,{personal:true}).entries.length,3)
 db.close()
})
test('cleaning reschedule requires supervisor, stops duplication; erroneous task cancellation keeps audit',()=>{
 const db=fixture(),p={kind:'cleaning',ruleCode:'H01',employeeId:2,sourceKey:'CLEAN-1',description:'Weekly clean',evidenceNote:'Vehicle week assignment',cleaningDate:'2027-01-05',requestKey:'task-clean-001',confirmed:true}
 const {id}=s.createPointsTask(db,manager,p,at('2027-01-05T01:00:00Z'))
 assert.throws(()=>s.rescheduleCleaning(db,employee,id,{cleaningDate:'2027-01-06',reason:'delay',revision:1,confirmed:true},at('2027-01-05T02:00:00Z')),/POINTS_ACCESS/)
 s.rescheduleCleaning(db,supervisor,id,{cleaningDate:'2027-01-06',reason:'Approved new date',revision:1,confirmed:true},at('2027-01-05T02:00:00Z'))
 s.accruePointsTasks(db,at('2027-01-05T16:00:00Z'));assert.equal(s.pointsData(db,employee,{personal:true}).entries.length,0)
 s.accruePointsTasks(db,at('2027-01-06T16:00:00Z'));assert.equal(s.pointsData(db,employee,{personal:true}).entries.length,1)
 s.cancelPointsTask(db,manager,id,{reason:'Wrong assignment',confirmed:true},at('2027-01-07T00:00:00Z'))
 s.accruePointsTasks(db,at('2027-01-08T00:00:00Z'));assert.ok(s.pointsData(db,employee,{personal:true}).entries[0].voided_at)
 assert.equal(s.pointsData(db,employee,{personal:true}).tasks[0].changes.length,1)
 db.close()
})
test('same trip separate customers and messages counted separately, monthly award once not capped across rules',()=>{
 const db=fixture(),now=at('2027-02-01T02:00:00Z')
 for(let n=1;n<=3;n++)s.createPointsEvent(db,manager,payload({sourceKey:`trip1/customer${n}`,ruleCodes:['B02','B03','C01']}),now)
 s.createPointsEvent(db,manager,payload({ruleCodes:['P01','P02']}),now)
 assert.throws(()=>s.createPointsEvent(db,manager,payload({ruleCodes:['P01']}),now),/POINTS_DUPLICATE/)
 assert.equal(s.pointsMonthly(db,manager,'2027-01',{},now).items.find(r=>r.id===2).total,100-30+7)
 db.close()
})
test('leave 72 hours exact boundary and verified own emergency exception',()=>{
 const db=fixture(),now=at('2027-01-06T00:00:00Z'),facts={requestedAt:'2027-01-01T08:00:00+08:00',leaveStartsAt:'2027-01-04T08:00:00+08:00',reasonConfirmed:true}
 assert.throws(()=>s.createPointsEvent(db,manager,payload({ruleCodes:['A02'],facts}),now),/POINTS_CONDITION/)
 facts.leaveStartsAt='2027-01-04T07:59:59+08:00';s.createPointsEvent(db,manager,payload({ruleCodes:['A02'],facts}),now)
 assert.throws(()=>s.createPointsEvent(db,manager,payload({ruleCodes:['A02'],facts:{...facts,ownEmergencyWithProof:true}}),now),/POINTS_CONDITION/)
 db.close()
})
test('annual 1200 baseline, full year by Dec31, missing employee exclusion, tie shares and immutable finalization',()=>{
 const db=fixture(),now=at('2028-01-04T00:00:00Z')
 assert.equal(s.pointsAnnual(db,manager,now).winners.length,0)
 completeYear(db,2,now);completeYear(db,3,now)
 let report=s.pointsAnnual(db,manager,now)
 assert.deepEqual(report.winners,[2,3]);assert.equal(report.items.find(r=>r.id===2).total,1200);assert.deepEqual(report.share,{numeratorCents:1000000,denominator:2})
 db.prepare("UPDATE employees SET employment_start_date='2027-01-02' WHERE id=2").run();assert.deepEqual(s.pointsAnnual(db,manager,now).winners,[3])
 db.prepare("UPDATE employees SET employment_start_date='2027-01-01' WHERE id=2").run()
 db.prepare("UPDATE employees SET is_active=0,employment_status='inactive' WHERE id=3").run();assert.deepEqual(s.pointsAnnual(db,manager,now).winners,[2])
 db.prepare("UPDATE employees SET is_active=1,employment_status='active' WHERE id=3").run();report=s.pointsAnnual(db,manager,now)
 assert.throws(()=>s.finalizePointsAwards(db,supervisor,{requestKey:'final-key-1',revision:report.revision,confirmed:true},now),/POINTS_ACCESS/)
 s.finalizePointsAwards(db,manager,{requestKey:'final-key-1',revision:report.revision,confirmed:true},now)
 assert.equal(s.pointsAnnual(db,manager,now).locked,true)
 assert.throws(()=>s.createPointsEvent(db,manager,payload(),now),/POINTS_LOCKED/)
 assert.equal(db.prepare('SELECT amount FROM protected_wages').get().amount,99999)
 db.close()
})
test('600 is eligible, 599 is excluded, later changes invalidate monthly completeness',()=>{
 const db=fixture(),now=at('2028-01-04T00:00:00Z')
 for(let i=0;i<20;i++)s.createPointsEvent(db,manager,payload({ruleCodes:['J05']}),now)
 completeYear(db,2,now);let e=s.pointsAnnual(db,manager,now).items.find(e=>e.id===2);assert.equal(e.total,600);assert.equal(e.eligible,true)
 s.createPointsEvent(db,manager,payload({ruleCodes:['B01']}),now)
 e=s.pointsAnnual(db,manager,now).items.find(e=>e.id===2);assert.equal(e.total,599);assert.equal(e.eligible,false);assert.ok(e.reasons.includes('missing')&&e.reasons.includes('below_600'))
 db.close()
})

test('D01 uses receipt clock; D05 uses next-day notice deadline; D06 preserves verified business deadline',()=>{
 const db=fixture(),now=at('2027-01-05T04:00:00Z'),task=(ruleCode,extra={})=>s.createPointsTask(db,manager,{...payload(),employeeId:2,kind:'bill',ruleCode,description:'Confirmed task',receivedAt:'2027-01-05T03:00:00Z',...extra},now)
 task('D01');task('D05');task('D06',{deadlineAt:'2027-01-07T03:00:00Z'})
 assert.equal(s.pointsData(db,employee,{personal:true},now).entries.length,0)
 s.accruePointsTasks(db,at('2027-01-05T04:00:01Z'));assert.equal(s.pointsData(db,employee,{personal:true},now).entries[0].rule_code,'D01')
 const correction=s.pointsData(db,employee,{personal:true},now).tasks.find(t=>t.rule_code==='D05');assert.equal(correction.due_at,'2027-01-06T16:00:00.000Z')
 s.accruePointsTasks(db,at('2027-01-06T16:00:00Z'));const initial=db.prepare('SELECT e.points,v.event_date FROM employee_points_entries e JOIN employee_points_events v ON v.id=e.event_id WHERE v.task_id=?').all(correction.id);assert.deepEqual(initial.map(r=>({...r})),[{points:-3,event_date:'2027-01-07'}])
 assert.throws(()=>task('D06',{deadlineAt:'2027-02-30T03:00:00Z'}),/POINTS_DATE/)
 db.close()
})
test('month boundary cleaning counted once, overdue bills carry forward and notice reads do not move appeal clock',()=>{
 const db=fixture(),now=at('2027-01-31T02:00:00Z')
 s.createPointsTask(db,manager,{...payload(),employeeId:2,kind:'cleaning',ruleCode:'H01',description:'Weekly clean',cleaningDate:'2027-01-31'},now)
 assert.equal(s.pointsMonthly(db,manager,'2027-01',{},now).items.find(e=>e.id===2).unresolvedTasks,1)
 assert.equal(s.pointsMonthly(db,manager,'2027-02',{},now).items.find(e=>e.id===2).unresolvedTasks,0)
 s.createPointsTask(db,manager,{...payload(),employeeId:2,kind:'bill',ruleCode:'D02',description:'Fuel bill',receivedAt:'2027-01-30T02:00:00Z'},now)
 assert.equal(s.pointsMonthly(db,manager,'2027-02',{},now).items.find(e=>e.id===2).unresolvedTasks,1)
 const before=s.pointsData(db,employee,{personal:true},now).entries[0];assert.ok(s.pointsNotifications(db,employee).unread>0)
 s.readPointsNotice(db,employee,before.id,now);assert.throws(()=>s.readPointsNotice(db,crew,before.id,now),/POINTS_ACCESS/)
 const after=s.pointsData(db,employee,{personal:true},now).entries[0];assert.equal(after.startsAt,before.startsAt);assert.ok(after.read_at)
 db.close()
})

test('year-end received bill remains missing December data until submitted, with no pre-deadline deduction',()=>{
 const db=fixture(),now=at('2027-12-31T15:30:00Z')
 const t=s.createPointsTask(db,manager,{...payload(),employeeId:2,kind:'bill',ruleCode:'D04',description:'Factory ticket received late',receivedAt:now.toISOString()},now)
 assert.equal(s.pointsMonthly(db,manager,'2027-12',{},now).items.find(e=>e.id===2).unresolvedTasks,1)
 s.accruePointsTasks(db,at('2027-12-31T16:15:00Z'));assert.equal(s.pointsData(db,employee,{personal:true},now).entries.length,0)
 s.submitPointsTask(db,employee,t.id,{note:'Uploaded actual ticket',photos:[jpeg],requestKey:'year-end-submit'},at('2027-12-31T16:20:00Z'))
 assert.equal(s.pointsMonthly(db,manager,'2027-12',{},now).items.find(e=>e.id===2).unresolvedTasks,0)
 assert.throws(()=>s.createPointsEvent(db,manager,payload({sourceKey:'task:100:initial'}),at('2027-12-31T16:20:00Z')),/POINTS_FIELDS/)
 db.close()
})
