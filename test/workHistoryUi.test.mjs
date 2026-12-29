import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
import {kuchingDate,addCalendarDays} from '../shared/kuchingTime.js'
import {historyCategories,historyCategoryLabel} from '../shared/historyCategories.js'
const dom=new JSDOM('<html><body><div id="page-data-exports"></div><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true})
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=fn=>setTimeout(fn,0);globalThis.cancelAnimationFrame=clearTimeout
const {createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const {default:History,historyWords}=await vite.ssrLoadModule('/src/WorkHistoryPage.jsx'),{default:Appointments}=await vite.ssrLoadModule('/src/PickupAppointments.jsx'),{WorkCloseApprovals}=await vite.ssrLoadModule('/src/WorkClose.jsx'),{UpcomingLeaveCard}=await vite.ssrLoadModule('/src/LeaveRequests.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const reply=data=>({ok:true,json:async()=>data}),click=async node=>act(async()=>node.click())
const render=async(Component,props,language='zh')=>{const root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Component,props))));return root}
const stop=async root=>act(async()=>root.unmount())
const button=text=>[...document.querySelectorAll('button')].find(n=>n.textContent===text)
const openRow=async text=>{const tr=[...document.querySelectorAll('tbody tr')].find(n=>n.textContent.includes(text));assert.ok(tr,text);await click(tr.querySelector('button'))}
const edit=async(node,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}))})

test('overview displays only yesterday/today pending records and hides empty/history/zero reminders',async()=>{
 const day='2026-12-24',dates=['2026-12-22','2026-12-23',day,'2026-12-25']
 const memos=dates.map((date,i)=>({id:i+1,kind:'other',due_date:date,note:'memo-'+date})),appointments=dates.map((date,i)=>({id:i+1,requestedCollectionDate:date,status:'new',customerName:'appt-'+date,vehicleId:1}))
 memos.push({id:10,kind:'other',due_date:day,note:'Finished memo',completed_at:day})
 globalThis.fetch=async url=>reply({items:url==='/api/work-memos'?memos:appointments})
 let root=await render(Appointments,{today:day,canComplete:true,onManage:()=>{},onRegister:()=>{}})
 try{
  await click(document.querySelector('h2 button'))
  for(const date of dates){const recent=date==='2026-12-23'||date===day;assert.equal(document.body.textContent.includes('memo-'+date),recent);assert.equal(document.body.textContent.includes('appt-'+date),recent)}
  assert.doesNotMatch(document.body.textContent,/Finished memo|已完成（/)
 }finally{await stop(root)}
 globalThis.fetch=async()=>reply({items:[],history:[{id:99,date:day,driverName:'Old approved'}],unreported:[]})
 root=await render(WorkCloseApprovals,{today:day});try{assert.equal(document.getElementById('root').textContent,'')}finally{await stop(root)}
 for(const language of ['zh','en','ms']){
  root=await render(Appointments,{today:day},language);try{assert.equal(document.querySelector('.work-memos').textContent,'');assert.equal(document.querySelectorAll('.pickup-appts p').length,0)}finally{await stop(root)}
  root=await render(UpcomingLeaveCard,{account:{id:1,role:'supervisor'}},language);try{assert.equal(document.getElementById('root').textContent,'')}finally{await stop(root)}
 }
})

test('seven-day leave remains visible while distant and rejected leave stay hidden',async()=>{
 const today=kuchingDate(),rows=[{id:1,name:'Next week',start_date:addCalendarDays(today,7),end_date:addCalendarDays(today,7),status:'approved'},{id:2,name:'Distant',start_date:addCalendarDays(today,8),end_date:addCalendarDays(today,8),status:'approved'},{id:3,name:'Rejected',start_date:today,end_date:today,status:'rejected'}]
 globalThis.fetch=async()=>reply({items:rows})
 const root=await render(UpcomingLeaveCard,{account:{id:1,role:'supervisor'}})
 try{assert.match(document.body.textContent,/Next week/);assert.doesNotMatch(document.body.textContent,/Distant|Rejected/)}finally{await stop(root)}
})

test('all-language history keeps old records, routes appointments and approves only the selected pending request',async()=>{
 for(const language of ['zh','en','ms']){
  let sent=null,managed=null;const w=historyWords[language],pending={id:7,tripId:8,date:'2026-11-01',driverName:'Old Driver',plate:'QAA',reason:'Old request',version:'v7',stops:[],reportedStops:[{id:10,name:'Customer One',driverReason:'Could not return'}]}
  const closures={items:[pending],history:[{id:9,tripId:9,date:'2026-10-01',driverName:'Finished Driver',status:'approved',reportedStops:[]}],unreported:[{tripId:12,date:'2026-09-01',driverName:'Needs report',stops:[{id:20,name:'Missed customer'}]}]}
  globalThis.fetch=async(url,options={})=>{
   if(options.method==='POST'){sent={url,body:JSON.parse(options.body)};closures.items=[];closures.history.push({...pending,status:'approved'});return reply({status:'approved'})}
   if(url==='/api/work-memos')return reply({items:[{id:1,kind:'other',note:'Old unfinished memo',due_date:'2026-09-01',revision:1},{id:2,kind:'other',note:'Finished memo',due_date:'2026-09-02',completed_at:'2026-09-03 00:00:00'}]})
   if(url==='/api/special-requests')return reply({items:[{id:5,status:'new',requestedCollectionDate:'2026-09-02',customerName:'Old appointment'}]})
   assert.equal(url,'/api/dispatch/work-close?scope=all');return reply(closures)
  }
  let root=await render(History,{category:'appointment',account:{role:'supervisor'},onManageAppointment:id=>{managed=id}},language)
  await openRow('Old appointment');assert.equal(managed,5);await stop(root)
  root=await render(History,{category:'close',account:{role:'supervisor'}},language)
  try{
   assert.equal(document.querySelectorAll('tbody tr').length,3)
   assert.match(document.body.textContent,/Needs report/);assert.doesNotMatch(document.querySelector('tbody').textContent,/Old unfinished memo|Finished memo|Old appointment/)
   await openRow('Finished Driver');assert.equal(button({zh:'批准结束',en:'Approve ending trip',ms:'Luluskan tamat perjalanan'}[language]),undefined)
   await openRow('Old Driver');assert.match(document.querySelector('.work-history-detail').textContent,/Could not return/)
   await click(button({zh:'批准结束',en:'Approve ending trip',ms:'Luluskan tamat perjalanan'}[language]))
   assert.deepEqual(sent,{url:'/api/dispatch/work-close/7',body:{decision:'approved',version:'v7'}})
   assert.equal(document.querySelector('.work-history-detail'),null)
   assert.equal(document.querySelectorAll('tbody tr').length,3)
   assert.ok(document.body.textContent.includes(w.approved))
  }finally{await stop(root)}
 }
})

test('old memo edits retain failed drafts and require confirmation before switching records',async()=>{
 let sent=null,allowDiscard=false,fail=true
 window.confirm=()=>allowDiscard
 globalThis.fetch=async(url,options={})=>{
  if(options.method==='PATCH'){sent={url,body:JSON.parse(options.body)};return fail?{ok:false,status:409,headers:{get:()=>''},json:async()=>({code:'CONFLICT'})}:reply({ok:true})}
  if(url==='/api/work-memos')return reply({items:[{id:1,kind:'other',note:'Old memo',due_date:'2026-10-01',revision:3},{id:2,kind:'other',note:'Done memo',due_date:'2026-10-01',completed_at:'2026-10-02 00:00:00'}]})
  return reply({items:[],history:[]})
 }
 const root=await render(History,{category:'memo',account:{role:'office'}})
 try{
  await openRow('Old memo');assert.equal(button('标记已完成'),undefined)
  await edit(document.querySelector('textarea'),'Updated memo')
  await openRow('Done memo');assert.equal(document.querySelector('textarea').value,'Updated memo')
  await act(async()=>document.querySelector('.work-history-detail form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.equal(document.querySelector('textarea').value,'Updated memo');assert.ok(document.querySelector('[role="alertdialog"]'))
  assert.equal(sent.url,'/api/work-memos/1');assert.equal(sent.body.revision,3)
  fail=false
  await act(async()=>document.querySelector('.work-history-detail form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.equal(document.querySelector('.work-history-detail'),null)
  allowDiscard=true;await openRow('Done memo');assert.equal(document.querySelector('fieldset').disabled,true);assert.equal(button('保存'),undefined)
 }finally{await stop(root)}
})

test('History opens a directory with independent category navigation and no mixed requests',async()=>{
 for(const language of ['zh','en','ms']){
  const calls=[],selected=[]
  globalThis.fetch=async url=>{calls.push(url);assert.equal(url,'/api/work-history');return reply({categories:historyCategories.map(c=>c[0])})}
  const root=await render(History,{onCategory:key=>selected.push(key)},language)
  try{
   assert.equal(document.querySelectorAll('.work-history-categories button').length,13)
   assert.equal(document.querySelector('table'),null)
   for(const [key] of historyCategories)await click(button(historyCategoryLabel(key,language)+'›'))
   assert.deepEqual(selected,historyCategories.map(c=>c[0]));assert.deepEqual(calls,['/api/work-history'])
  }finally{await stop(root)}
 }
 globalThis.fetch=async()=>reply({categories:['memo','appointment','close','sales-correction']})
 const root=await render(History,{})
 try{assert.equal(document.querySelectorAll('.work-history-categories button').length,4);assert.equal(button('采购单更正›'),undefined);assert.equal(button('请假记录›'),undefined)}finally{await stop(root)}
})

test('each category only loads its own source and preserves isolated column preferences',async()=>{
 const requests=[]
 globalThis.fetch=async url=>{requests.push(url);return reply({items:[{key:'leave-1',type:'leave',date:'2026-01-01',status:'approved',subject:'Employee A',detail:'Family',before:{startDate:'2026-01-02'},after:{endDate:'2026-01-03'}}]})}
 localStorage.setItem('kcs.work-history-leave-columns.v1',JSON.stringify({order:['date','subject','status','detail','person','reviewedBy','reviewedDate','reviewReason','before','after'],hidden:['detail']}))
 let root=await render(History,{category:'leave'})
 try{
  assert.deepEqual(requests,['/api/work-history/leave']);assert.doesNotMatch(document.querySelector('tbody').textContent,/Family/)
  assert.match(document.querySelector('tbody').textContent,/02-Jan-26/);assert.equal(document.querySelector('tbody button'),null)
  assert.match(document.querySelector('.page-data-export').getAttribute('aria-label'),/请假记录/)
 }finally{await stop(root);localStorage.clear()}
 globalThis.fetch=async url=>{assert.equal(url,'/api/work-history/sales-correction');return reply({items:[{key:'sale-1',date:'2026-01-01',status:'recorded',subject:'S1',detail:'Sales only',before:{total:'10.00'},after:{total:'20.00'}}]})}
 root=await render(History,{category:'sales-correction'})
 try{assert.match(document.querySelector('tbody').textContent,/Sales only/);assert.doesNotMatch(document.querySelector('tbody').textContent,/Employee A/)}finally{await stop(root)}
})

test('large categories paginate after filtering and sorting and expose the category export',async()=>{
 const rows=Array.from({length:205},(_,i)=>({key:'sales-'+i,type:'sales-correction',date:'2026-01-01',status:'recorded',subject:'Bill '+i,before:{amount:'10.00'},after:{amount:'20.00'}}))
 globalThis.fetch=async()=>reply({items:rows})
 const root=await render(History,{category:'sales-correction'})
 try{
  assert.equal(document.querySelectorAll('tbody tr').length,100)
  await click(button('下一页'));assert.equal(document.querySelectorAll('tbody tr').length,100)
  await click(button('下一页'));assert.equal(document.querySelectorAll('tbody tr').length,5);assert.equal(button('下一页').disabled,true)
  assert.match(document.querySelector('.page-data-export').getAttribute('aria-label'),/销售单更正/)
 }finally{await stop(root)}
})
