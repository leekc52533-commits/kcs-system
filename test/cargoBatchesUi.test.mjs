import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'});after(()=>vite.close())
const{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx'),{default:Page,CargoUnloadFields,cargoWords:words}=await vite.ssrLoadModule('/src/CargoBatches.jsx')
const batch={id:1,code:'H260918-000001',vehicleId:1,plate:'AAA111',collectionDate:'2026-09-18',driverName:'Driver A',status:'active',members:[{employeeId:1,name:'Driver A',role:'driver'}],unloads:[]}
const{crewTicketWords}=await vite.ssrLoadModule('/shared/crewTicketWords.js')
const api=await vite.ssrLoadModule('/src/apiClient.js')
test('unloading selector excludes prepared and other-vehicle batches; closed selection becomes supplement',async()=>{const root=createRoot(document.getElementById('root'));let value={batchId:'',unloadMode:'',ticketNumber:''};const items=[batch,{...batch,id:2,status:'prepared'},{...batch,id:3,vehicleId:2},{...batch,id:4,status:'closed'},{...batch,id:5,status:'closed',attributionOnly:true}];const render=()=>root.render(React.createElement(I18nProvider,{language:'zh'},React.createElement(CargoUnloadFields,{items,vehicleId:1,value,onChange:v=>{value=v;render()}})));try{await act(async()=>render());const select=document.querySelector('select');assert.deepEqual([...select.options].map(o=>o.value),['','1','4']);await act(async()=>{select.value='4';select.dispatchEvent(new Event('change',{bubbles:true}))});assert.equal(value.unloadMode,'supplement');assert.deepEqual([...document.querySelectorAll('select')[1].options].map(o=>o.value),['','supplement'])}finally{await act(async()=>root.unmount())}})

test('old collection dates or a different driver show attribution notice and original participants',async()=>{
 for(const language of ['zh','en','ms'])for(const mismatch of ['date','driver','none']){
  const root=createRoot(document.getElementById('root'))
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(CargoUnloadFields,{items:[batch],vehicleId:1,value:{batchId:'1',ticketNumber:'',unloadMode:''},onChange:()=>{},serviceDate:mismatch==='date'?'2026-10-01':batch.collectionDate,driverName:mismatch==='driver'?'Driver B':batch.driverName}))))
   const notice=document.querySelector('[role=alertdialog]')
   if(mismatch==='none')assert.equal(notice,null)
   else{assert.ok(notice.textContent.includes(words[language].attributionWarning));assert.ok(notice.textContent.includes('Driver A'));assert.ok(notice.textContent.includes('18-Sep-26'))}
  }finally{await act(async()=>root.unmount())}
 }
})

const inputValue=async(input,value)=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}))})
const submit=()=>act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
const ticket={recordId:1,ticketNumber:'TN-001',collectionDate:'2026-12-29',deliveryDate:'2026-12-29',plate:'AAA111',driverName:'Driver A',weightKg:1000,settledKg:900,registered:false,canRegister:true,revision:'review1'}
test('crew uses only physical TN, reviews details and explicitly confirms; errors retain input in all languages',async()=>{
 for(const language of ['zh','en','ms']){
 const root=createRoot(document.getElementById('root')),w=crewTicketWords[language],calls=[];let saved=false,failSave=true
 globalThis.fetch=async(url,options={})=>{calls.push([url,options]);if(url.endsWith('/claim')){if(failSave)return{ok:false,status:409,headers:{get:()=>null},json:async()=>({error:'Test retry',userMessages:{en:'Test retry',zh:'测试重试',ms:'Cuba semula'}})};saved=true}return{ok:true,json:async()=>url.endsWith('/crew-tickets')?{items:[]}:{...ticket,registered:saved,canRegister:!saved}}}
 try{
 await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Page,{account:{role:'crew',employeeId:2}}))))
 assert.equal(document.querySelectorAll('input').length,1);assert.equal(document.querySelector('input[type=date]'),null);assert.equal(document.querySelector('.cargo-code'),null)
 await inputValue(document.querySelector('input'),'TN-001');await submit();assert.match(document.body.textContent,/AAA111/);assert.match(document.body.textContent,/900/)
 const save=()=>[...document.querySelectorAll('button')].find(b=>b.textContent===w.save)
 assert.equal(save().disabled,true);await act(async()=>document.querySelector('input[type=checkbox]').click());await act(async()=>save().click())
 assert.equal(document.querySelector('input:not([type=checkbox])').value,'TN-001');assert.equal(document.querySelector('input[type=checkbox]').checked,true)
 failSave=false;await act(async()=>save().click());assert.ok(document.body.textContent.includes(w.registered))
 const body=JSON.parse(calls.find(([url])=>url.endsWith('/claim'))[1].body);assert.deepEqual(body,{recordId:1,ticketNumber:'TN-001',revision:'review1',confirmed:true})
 assert.ok(calls.every(([url])=>!url.includes('cargo-batches/join')&&!url.includes('cargo-batches/lookup')))
 await inputValue(document.querySelector('input'),'002');assert.equal(document.querySelector('input[type=checkbox]'),null);assert.equal(document.querySelector('.cargo-card'),null)
 }finally{await act(async()=>root.unmount())}
 }
})
test('manager preview can read a ticket but cannot register',async()=>{
 const root=createRoot(document.getElementById('root'));api.setPreviewEmployee(2);const calls=[]
 globalThis.fetch=async(url,options={})=>{calls.push([url,options]);return{ok:true,json:async()=>url.includes('lookup')?ticket:{items:[]}}}
 try{await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(Page,{account:{role:'crew',employeeId:2}}))))
 await inputValue(document.querySelector('input'),'001');await submit();assert.equal(document.querySelector('input[type=checkbox]').disabled,true)
 assert.ok(calls.every(([,o])=>!o.method||o.method==='GET'))
 }finally{api.setPreviewEmployee(null);await act(async()=>root.unmount())}
})
test('driver load page and Weight entry hide all historical H codes and batch notifications',async()=>{
 const{CargoBatchEntry,CargoNotification}=await vite.ssrLoadModule('/src/CargoBatches.jsx')
 for(const language of ['zh','en','ms']){
 const root=createRoot(document.getElementById('root'));globalThis.fetch=async()=>({ok:true,json:async()=>({items:[batch],trips:[],notifications:[{code:batch.code}]})})
 try{await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(React.Fragment,null,React.createElement(CargoBatchEntry,{account:{role:'driver'}}),React.createElement(Page,{account:{role:'driver'}}),React.createElement(CargoNotification)))))
 assert.ok(document.body.textContent.includes('AAA111'));assert.ok(!document.body.textContent.includes(batch.code));assert.equal(document.querySelector('.cargo-code'),null)
 }finally{await act(async()=>root.unmount())}
 }
})
