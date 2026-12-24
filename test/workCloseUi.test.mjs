import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const{WorkCloseRequest,WorkCloseApprovals,WorkCloseRecord}=await vite.ssrLoadModule('/src/WorkClose.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const change=async(n,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(n,value);n.dispatchEvent(new Event('input',{bubbles:true}))})
const reply=data=>({ok:true,json:async()=>data})
const select=async(n,value)=>act(async()=>{n.value=value;n.dispatchEvent(new Event('change',{bubbles:true}))})
const openDetails=async node=>act(async()=>{const toggled=new Promise(resolve=>node.addEventListener('toggle',resolve,{once:true}));node.open=true;await toggled})
test('today requires a reason for every unfinished customer, keeps failed drafts and shows submitted reasons in all languages',async()=>{
 for(const language of ['zh','en','ms']){
 let sent=null,fail=true;const data={tripId:1,tripStatus:'in_progress',version:'v1',request:null,stops:[{id:1,branchCode:'B1',name:'First area',canArrange:true},{id:2,branchCode:'B2',name:'Cash customer',issue:'proof',canArrange:false},{id:3,branchCode:'B3',name:'Completed customer',status:'completed'},{id:4,branchCode:'B4',name:'Cancelled customer',status:'cancelled'}]}
 globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){sent=JSON.parse(options.body);return fail?{ok:false,status:409,headers:{get:()=>''},json:async()=>({code:'WORK_CLOSE_STALE'})}:reply({status:'pending'})}return reply(data)}
 const root=createRoot(document.getElementById('root'))
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(WorkCloseRequest,{tripId:1}))));
  await openDetails(document.querySelector('details'))
  assert.match(document.body.textContent,/First area/);assert.match(document.body.textContent,/Cash customer/)
  assert.doesNotMatch(document.body.textContent,/Completed customer|Cancelled customer/)
  assert.equal(document.querySelectorAll('select').length,2)
  const button=document.querySelector('form button');assert.equal(button.disabled,true)
  const [first,second]=document.querySelectorAll('select');await select(first,'time')
  assert.equal(button.disabled,true)
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.equal(sent,null)
  await select(second,'other');const input=document.querySelector('textarea')
  await change(input,'   ');assert.equal(button.disabled,true)
  await change(input,'Staff shortage');assert.equal(button.disabled,false)
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  const time={zh:'来不及去收货',en:'Ran out of time',ms:'Tidak sempat pergi'}[language]
  assert.deepEqual(sent,{version:'v1',reasons:[{stopId:1,reason:time},{stopId:2,reason:'Staff shortage'}]})
  assert.equal(input.value,'Staff shortage');assert.equal(first.value,'time');assert.ok(document.querySelector('[role="alertdialog"]'))
  fail=false;data.request={status:'pending',reportedStops:[{id:1,name:'First area',branchCode:'B1',driverReason:time},{id:2,name:'Cash customer',branchCode:'B2',driverReason:'Staff shortage'}]}
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.equal(document.querySelector('form'),null);assert.ok(document.querySelector('[role="status"]'))
  assert.match(document.body.textContent,/Staff shortage/)
 }finally{await act(async()=>root.unmount())}
 }
})
test('today refresh preserves reasons by customer ID, requires new customers and drops completed customers from submission',async()=>{
 let data={tripId:1,tripStatus:'in_progress',version:'v1',request:null,stops:[{id:1,branchCode:'B1',name:'Remaining',canArrange:true},{id:2,branchCode:'B2',name:'Later completed',canArrange:true}]},sent=null,fail=true
 globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){sent=JSON.parse(options.body);return fail?{ok:false,status:409,headers:{get:()=>''},json:async()=>({code:'WORK_CLOSE_STALE'})}:reply({status:'pending'})}return reply(data)}
 const root=createRoot(document.getElementById('root'))
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'zh'},React.createElement(WorkCloseRequest,{tripId:1}))))
  await openDetails(document.querySelector('details'))
  await select(document.querySelector('[data-stop-id="1"] select'),'other');await change(document.querySelector('textarea'),'Customer closed')
  await select(document.querySelector('[data-stop-id="2"] select'),'returned')
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.ok(sent)
  data={...data,version:'v2',stops:[{id:3,branchCode:'B3',name:'New customer',issue:'bill',canArrange:false},{id:1,branchCode:'B1',name:'Remaining',canArrange:true}]}
  await act(async()=>document.querySelector('details > button').click())
  assert.equal(document.querySelector('[data-stop-id="1"] select').value,'other')
  assert.equal(document.querySelector('textarea').value,'Customer closed')
  assert.equal(document.querySelector('[data-stop-id="2"]'),null)
  assert.equal(document.querySelector('form button').disabled,true)
  sent=null
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.equal(sent,null)
  await select(document.querySelector('[data-stop-id="3"] select'),'time');fail=false
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.deepEqual(sent,{version:'v2',reasons:[{stopId:3,reason:'来不及去收货'},{stopId:1,reason:'Customer closed'}]})
 }finally{await act(async()=>root.unmount())}
})

test('supervisor approves billed and unfinished customers without arrangements or an approval reason in all languages',async()=>{
 for(const [language,label] of [['zh','批准结束'],['en','Approve ending trip'],['ms','Luluskan tamat perjalanan']]){
  const data={items:[{id:1,tripId:1,date:'2026-11-16',driverName:'Driver',plate:'CAR1',reason:'Short staffed',version:'v1',reportedStops:[{id:2,branchCode:'B2',name:'Untouched',driverReason:'Could not return'}],stops:[{id:1,branchCode:'B1',name:'Billed',issue:'bill',canArrange:false},{id:2,branchCode:'B2',name:'Untouched',routeNumber:1,canArrange:true}]}]}
  let sent=null
  globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){assert.equal(url,'/api/dispatch/work-close/1');sent=JSON.parse(options.body);data.items=[];return reply({status:'approved'})}assert.equal(url,'/api/dispatch/work-close');return reply(data)}
  const root=createRoot(document.getElementById('root'))
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(WorkCloseApprovals,{today:'2026-11-16'}))))
   assert.equal(document.querySelector('textarea'),null);assert.equal(document.querySelector('select'),null)
   assert.match(document.body.textContent,/Short staffed/);assert.match(document.body.textContent,/Could not return/)
   const approve=[...document.querySelectorAll('button')].find(b=>b.textContent===label)
   assert.ok(approve);assert.equal(approve.disabled,false)
   await act(async()=>approve.click())
   assert.deepEqual(sent,{decision:'approved',version:'v1'})
   assert.equal([...document.querySelectorAll('button')].some(b=>b.textContent===label),false)
  }finally{await act(async()=>root.unmount())}
 }
})

test('failed initial read stops loading; preview retry reads records without a submission form',async()=>{
 const {setPreviewEmployee}=await vite.ssrLoadModule('/src/apiClient.js');setPreviewEmployee(2)
 const {PreviewGuard}=await vite.ssrLoadModule('/src/EmployeePreview.jsx')
 let failed=true,reads=0
 globalThis.fetch=async url=>{reads++;assert.match(url,/acting-collector\/preview\/2\/read/);return failed?{ok:false,status:403,headers:{get:()=>''},json:async()=>({code:'PREVIEW_READ_ONLY'})}:reply({tripId:1,tripStatus:'in_progress',version:'v1',request:null,stops:[{id:1,branchCode:'B1',name:'Pending customer',canArrange:true}]})}
 const root=createRoot(document.getElementById('root'))
 try{
 await act(async()=>root.render(React.createElement(I18nProvider,{language:'zh'},React.createElement(PreviewGuard,null,React.createElement(WorkCloseRequest,{tripId:1})))));
 const panel=document.querySelector('details');await act(async()=>{const toggled=new Promise(resolve=>panel.addEventListener('toggle',resolve,{once:true}));panel.open=true;await toggled})
 assert.ok(document.querySelector('[role="alertdialog"]'));assert.doesNotMatch(document.body.textContent,/正在读取/)
 failed=false;await act(async()=>document.querySelector('details button').click())
 assert.equal(reads,2);assert.match(document.body.textContent,/Pending customer/);assert.equal(document.querySelector('form'),null);assert.equal(document.querySelector('[role="alertdialog"]'),null)
 }finally{await act(async()=>root.unmount());setPreviewEmployee(null)}
})

test('previous-trip screen requires a reason per customer before releasing the driver',async()=>{
 const {PreviousTripClose}=await vite.ssrLoadModule('/src/WorkClose.jsx')
 let sent,refreshed=false
 globalThis.fetch=async(url,o)=>{assert.match(url,/trips\/8\/previous-close$/);sent=JSON.parse(o.body);return reply({status:'pending'})}
 const root=createRoot(document.getElementById('root'))
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'ms'},React.createElement(PreviousTripClose,{trip:{tripId:8,date:'2026-11-10',plate:'QAA',tripNumber:1,stops:[{id:3,name:'A'},{id:7,name:'B',deferred:1}]},refresh:async()=>{refreshed=true}}))))
  const [sa,sb]=document.querySelectorAll('select');for(const sel of [sa,sb]) await act(async()=>{sel.value='other';sel.dispatchEvent(new Event('change',{bubbles:true}))});
  const [a,b]=document.querySelectorAll('textarea'),button=document.querySelector('form button')
  assert.match(document.body.textContent,/Kembali kemudian/);await change(a,'Closed');assert.equal(button.disabled,true)
  await change(b,'Could not return');assert.equal(button.disabled,false)
  await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
  assert.deepEqual(sent.reasons,[{stopId:3,reason:'Closed'},{stopId:7,reason:'Could not return'}]);assert.equal(refreshed,true)
 }finally{await act(async()=>root.unmount())}
})

test('bill review requires explicit collection confirmation, submits reviewed version and refreshes in all languages',async()=>{
 const {default:Collection}=await vite.ssrLoadModule('/src/WorkCloseCollection.jsx')
 for(const language of ['zh','en','ms']){
  let sent=null,refreshed=0
  const data={version:'bill-v1',blocker:null,bills:[{id:7,billNumber:'P261116-001',status:'issued',serviceDate:'2026-11-16',issuedAt:'2026-11-16T01:00:00Z',customerName:'Actual Company',branchName:'Branch',driverName:'Driver',plate:'QAA',paymentMethod:'Credit',totalCents:240,proofs:[],items:[{name:'OCC',quantity:12,price:0.2,totalCents:240,unit:'kg'}]}]}
  globalThis.fetch=async(url,options={})=>{assert.match(url,/work-close\/2\/stops\/8\/collection$/);if(options.method==='POST'){sent=JSON.parse(options.body);return reply({status:'completed'})}return reply(data)}
  const root=createRoot(document.getElementById('root'))
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Collection,{requestId:2,stop:{id:8,name:'Branch',branchCode:'B8'},onSaved:async()=>{refreshed++}}))))
   const details=document.querySelector('details');await act(async()=>{details.open=true;details.dispatchEvent(new Event('toggle'))})
   assert.match(document.body.textContent,/P261116-001/);assert.match(document.body.textContent,/12.00/)
   const button=document.querySelector('button');assert.equal(button.disabled,true)
   await change(document.querySelector('textarea'),'Checked bill with driver');assert.equal(button.disabled,true)
   await act(async()=>document.querySelector('input[type=checkbox]').click());assert.equal(button.disabled,false)
   await act(async()=>button.click());assert.deepEqual(sent,{version:'bill-v1',reason:'Checked bill with driver',confirmedCollected:true});assert.equal(refreshed,1)
  }finally{await act(async()=>root.unmount())}
 }
})


test('approved record details retain employee reasons without action controls; overview omits history',async()=>{
 const item={id:9,tripId:8,date:'2026-11-16',driverName:'Actual Driver',plate:'QAA',reason:'End work',reportedStops:[{id:3,branchCode:'B3',name:'Actual Branch',driverReason:'Could not return'}]}
 globalThis.fetch=async()=>reply({items:[],history:[item]})
 const root=createRoot(document.getElementById('root'))
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'zh'},React.createElement(WorkCloseApprovals,{today:'2026-11-16'}))))
  assert.equal(document.getElementById('root').textContent,'')
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'zh'},React.createElement(WorkCloseRecord,{item,status:'approved'}))))
  assert.match(document.body.textContent,/Could not return/);assert.match(document.body.textContent,/Actual Driver/)
  assert.equal(document.querySelector('button'),null);assert.equal(document.querySelector('textarea'),null)
 }finally{await act(async()=>root.unmount())}
})
