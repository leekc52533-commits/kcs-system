import test from 'node:test'
import assert from 'node:assert/strict'
import {historyDate,recentWorkDate,memoDate,workHistoryRows,filterWorkHistory} from '../shared/workHistory.js'
import {normalizeMenuLayout,pageMenuIds,defaultMenuLayout} from '../shared/menuLayout.js'
import {exportRows} from '../src/dataExport.js'

test('yesterday/today uses local calendar dates including UTC timestamp, month and year boundaries',()=>{
 assert.equal(historyDate('2026-12-23 16:00:00'),'2026-12-24')
 assert.equal(historyDate('2026-12-23T15:59:59Z'),'2026-12-23')
 assert.equal(historyDate('2026-12-24T00:00:00+08:00'),'2026-12-24')
 assert.equal(memoDate({due_date:'2026-12-20',created_at:'2026-12-23 16:00:00'}),'2026-12-20')
 for(const [today,yesterday,old,future] of [['2026-12-24','2026-12-23','2026-12-22','2026-12-25'],['2027-01-01','2026-12-31','2026-12-30','2027-01-02'],['2028-03-01','2028-02-29','2028-02-28','2028-03-02']]){
  assert.equal(recentWorkDate(today,today),true);assert.equal(recentWorkDate(yesterday,today),true)
  assert.equal(recentWorkDate(old,today),false);assert.equal(recentWorkDate(future,today),false);assert.equal(recentWorkDate('',today),false)
 }
})
test('history retains old pending, finished, future and unreported records without changing sources',()=>{
 const input={memos:[{id:1,note:'Old memo',due_date:'2026-11-01'},{id:2,note:'Done',created_at:'2026-11-02 20:00:00',completed_at:'2026-11-05 01:00:00'}],appointments:[{id:3,status:'scheduled',requestedCollectionDate:'2026-12-23',scheduledDate:'2026-12-26'},{id:4,status:'published',completionStatus:'completed',requestedCollectionDate:'2026-11-01'}],closures:{items:[{id:5,date:'2026-11-06',tripId:1}],history:[{id:6,date:'2026-11-07',status:'rejected',reviewedBy:'KC'}],unreported:[{tripId:9,date:'2026-11-08',stops:[]}]}}
 const before=JSON.stringify(input),rows=workHistoryRows(input.memos,input.appointments,input.closures)
 assert.equal(rows.length,7);assert.equal(rows[0].date,'2026-12-26')
 assert.equal(rows.find(r=>r.key==='appointment-4').status,'completed')
 assert.equal(rows.find(r=>r.key==='close-5').status,'pending');assert.equal(rows.find(r=>r.key==='close-6').status,'rejected')
 assert.equal(rows.find(r=>r.key==='unreported-9').status,'unreported');assert.equal(JSON.stringify(input),before)
})
test('filters, chronological/natural ordering and export retain the whole matching result set',()=>{
 const rows=Array.from({length:75},(_,i)=>({key:String(i),subject:'Company '+i,date:i<50?'2026-12-23':'2026-12-24',status:i%2?'completed':'pending'}))
 const visible=filterWorkHistory(rows,{status:['pending']},{key:'subject',direction:'asc'})
 assert.equal(visible.length,38);assert.equal(visible[1].subject,'Company 2')
 assert.deepEqual(filterWorkHistory(rows,{status:[]},null),[])
 assert.equal(filterWorkHistory(rows,{status:null},{key:'date',direction:'desc'})[0].date,'2026-12-24')
 const data=exportRows(visible,[{key:'subject',label:'Company'},{key:'date',label:'Date'}])
 assert.equal(data.rows.length,38);assert.deepEqual(data.columns,['Company','Date'])
})
test('history is inserted once while preserving saved folders, names and other pages',()=>{
 const old=defaultMenuLayout();old.top=old.top.filter(id=>id!=='work-history');old.pageNames={dashboard:'Main'}
 const normalized=normalizeMenuLayout(old)
 assert.equal(normalized.top[normalized.top.indexOf('dashboard')+1],'work-history')
 assert.equal(normalized.pageNames.dashboard,'Main')
 assert.deepEqual(normalizeMenuLayout(normalized),normalized)
 assert.ok(pageMenuIds.includes('work-history'))
})
