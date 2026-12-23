import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'});after(()=>vite.close())
const{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx'),{CargoTicketForm}=await vite.ssrLoadModule('/src/CargoControl.jsx'),{CargoUnloadFields}=await vite.ssrLoadModule('/src/CargoBatches.jsx'),{cargoControlWords}=await vite.ssrLoadModule('/shared/cargoControlWords.js'),api=await vite.ssrLoadModule('/src/apiClient.js')
const b={id:1,code:'H260921-009',vehicleId:1,plate:'AAA111',collectionDate:'2026-09-21',driverName:'Original Driver',status:'active',operationalArchived:true,members:[{employeeId:1,name:'Original Driver',role:'driver'},{employeeId:2,name:'Original Crew',role:'crew'}],unloads:[]}
const record={id:1,code:'UL-20261223-000001',serviceDate:'2026-12-23',deliveryDate:'2026-12-23',vehicleId:1,batchId:1,ticketNumber:'TN-123',weightKg:500,unloadMode:'partial'}
test('old batch is excluded from ordinary entry but available with original people in review, in every language',async()=>{
 for(const language of ['zh','en','ms']){const root=createRoot(document.getElementById('root'));try{
 await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(CargoUnloadFields,{items:[b,{...b,id:2,operationalArchived:false,collectionDate:'2026-12-23',driverName:'New Driver'}],vehicleId:1,strict:true,driverName:'New Driver',serviceDate:'2026-12-23',value:{batchId:'',ticketNumber:'',unloadMode:''},onChange(){}}))))
 assert.deepEqual([...document.querySelector('select').options].map(o=>o.value),['','2'])
 await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(CargoTicketForm,{record,batches:[b]}))))
 assert.match(document.body.textContent,/Original Driver/);assert.match(document.body.textContent,/Original Crew/);assert.ok(document.body.textContent.includes(cargoControlWords[language].archived));assert.match(document.body.textContent,/21-Sep-26/)
 }finally{await act(async()=>root.unmount())}}
})
test('failed review preserves entered reason and original ticket; preview never submits',async()=>{
 const root=createRoot(document.getElementById('root')),calls=[];globalThis.fetch=async(url,options)=>{calls.push([url,options]);return{ok:false,status:409,headers:{get:()=>null},json:async()=>({code:'CARGO_CONTROL_STALE',userMessages:{en:'Refresh the source record.'}})}}
 try{await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(CargoTicketForm,{record,batches:[b]}))))
 const textarea=document.querySelector('textarea');await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(textarea,'Verified old load, not a new load');textarea.dispatchEvent(new Event('input',{bubbles:true}))})
 await act(async()=>document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
 assert.equal(calls.length,1);assert.equal(JSON.parse(calls[0][1].body).batchId,1);assert.equal(textarea.value,'Verified old load, not a new load');assert.equal(document.querySelector('input[maxlength="100"]').value,'TN-123')
 api.setPreviewEmployee(3);await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(CargoTicketForm,{record,batches:[b]}))))
 assert.equal(document.querySelector('fieldset').disabled,true)
 }finally{api.setPreviewEmployee(null);await act(async()=>root.unmount())}
})
