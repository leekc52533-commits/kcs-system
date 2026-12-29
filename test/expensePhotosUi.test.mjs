import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'

const dom=new JSDOM('<html><body></body></html>',{url:'https://localhost/?mobileSimulation=1'})
for(const key of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[key]=dom.window[key]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true})
globalThis.IS_REACT_ACT_ENVIRONMENT=true
globalThis.FileReader=class{readAsDataURL(blob){blob.arrayBuffer().then(bytes=>{this.result='data:'+blob.type+';base64,'+Buffer.from(bytes).toString('base64');this.onload()})}}
globalThis.fetch=()=>{throw Error('Unexpected live network call')}
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia(){throw Error('Unexpected real camera')}}})
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const{ExpenseForm,default:Records}=await vite.ssrLoadModule('/src/ExpenseRecordsPage.jsx'),{CashFloatMobileCard}=await vite.ssrLoadModule('/src/AuthPages.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx'),{setSimulationRequest}=await vite.ssrLoadModule('/src/apiClient.js'),{translateUi}=await vite.ssrLoadModule('/src/translations.js')
const element=React.createElement
async function mount(Component,props={},language='en'){
 const container=document.createElement('div');document.body.append(container);const root=createRoot(container)
 await act(async()=>{root.render(element(I18nProvider,{language,setLanguage(){}},element(Component,props)));await new Promise(r=>setTimeout(r,5))})
 return{container,async close(){await act(async()=>root.unmount());container.remove()}}
}
async function click(button){assert.ok(button);assert.equal(button.disabled,false);await act(async()=>button.click())}
async function change(input,value){assert.ok(input);await act(async()=>{const prototype=input.tagName==='SELECT'?window.HTMLSelectElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,value);input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}))})}
async function submit(container){await act(async()=>{container.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,5))})}
const button=(container,label)=>[...container.querySelectorAll('button')].find(b=>b.textContent===label)
const slot=(container,key)=>container.querySelector(`[data-expense-photo="${key}"]`)
const selectPhoto=(container,key)=>click(slot(container,key).querySelector('button'))
const removePhoto=(container,key)=>click(slot(container,key).querySelector('button'))

test('desktop form has two independent optional pickers in all languages; either photo enables saving',async()=>{
 for(const language of ['en','ms','zh']){
  const saved=[],view=await mount(ExpenseForm,{employees:[{employeeId:1,employeeName:'Test driver',configured:true}],initialEmployeeId:'1',vehicles:[],save:form=>saved.push(form),close(){}},language)
  try{
   const c=view.container
   assert.equal(c.querySelectorAll('[data-expense-photo]').length,2)
   assert.equal(slot(c,'proof').getAttribute('aria-label'),translateUi(language,'Expense receipt'))
   assert.equal(slot(c,'paymentProof').getAttribute('aria-label'),translateUi(language,'Payment proof'))
   assert.ok(c.textContent.includes(translateUi(language,'Upload at least one photo: receipt or payment proof. You may upload both.')))
   assert.equal(button(c,translateUi(language,'Save Expense')).disabled,true)
   await submit(c);assert.equal(saved.length,0)
   await selectPhoto(c,'paymentProof');assert.equal(button(c,translateUi(language,'Save Expense')).disabled,false)
   assert.equal(c.textContent.includes('Read receipt'),false)
   await submit(c);assert.equal(saved[0].proof,null);assert.ok(saved[0].paymentProof)
   await selectPhoto(c,'proof');await submit(c);assert.ok(saved[1].proof);assert.ok(saved[1].paymentProof)
   await removePhoto(c,'paymentProof');await submit(c);assert.ok(saved[2].proof);assert.equal(saved[2].paymentProof,null)
   await removePhoto(c,'proof');assert.equal(button(c,translateUi(language,'Save Expense')).disabled,true)
  }finally{await view.close()}
 }
})

test('mobile serializes only supplied photos, retains both after failure and clears only after success',async()=>{
 for(const keys of [['proof'],['paymentProof'],['proof','paymentProof']]){
  const calls=[];let reject=true
  setSimulationRequest(async(url,options={})=>{
   if(url==='/api/mobile/cash-float')return{configured:true,balanceCents:50000,today:{topUpCents:0,purchaseCents:0,expenseCents:0},vehicles:[]}
   assert.equal(url,'/api/mobile/cash-float/expenses');calls.push(JSON.parse(options.body));if(reject)throw Error('Test upload failure');return{transactionId:1}
  })
  const view=await mount(CashFloatMobileCard)
  try{
   const c=view.container;await click(button(c,translateUi('en','Record Expense')))
   await change(c.querySelector('input[type=number]'),'20.00');await change(c.querySelector('select'),'Other')
   await change(c.querySelector('input[name=companyName]'),'Test merchant');await change(c.querySelector('input[name=referenceNumber]'),'TEST-1')
   await submit(c);assert.equal(calls.length,0)
   for(const key of keys)await selectPhoto(c,key)
   await submit(c);assert.equal(calls.length,1)
   for(const key of ['proof','paymentProof']){
    if(keys.includes(key)){assert.match(calls[0][key].dataUrl,/^data:image\/svg\+xml;base64,/);assert.ok(slot(c,key).querySelector('strong'))}
    else assert.equal(calls[0][key],null)
   }
   assert.equal(c.querySelector('input[type=number]').value,'20.00')
   reject=false;await submit(c);assert.equal(calls.length,2);assert.deepEqual(calls[1],calls[0]);assert.equal(c.querySelector('form'),null)
   await click(button(c,translateUi('en','Record Expense')));assert.equal(c.querySelectorAll('[data-expense-photo] strong').length,0)
  }finally{await view.close();setSimulationRequest(null)}
 }
})

test('management Expenses sends either or both photos and preserves them for retry',async()=>{
 for(const keys of [['proof'],['paymentProof'],['proof','paymentProof']]){
  const calls=[];let reject=true
  setSimulationRequest(async(url,options={})=>{
   if(!options.method)return{items:[],employees:[{employeeId:1,employeeName:'Test driver',configured:true}],vehicles:[]}
   assert.equal(url,'/api/expenses');calls.push(JSON.parse(options.body));if(reject)throw Error('Test upload failure');return{transactionId:1}
  })
  const view=await mount(Records)
  try{
   const c=view.container;await click(button(c,translateUi('en','Record Expense')))
   const selects=c.querySelectorAll('select');await change(selects[1],'1');await change(selects[2],'Other')
   await change(c.querySelector('input[type=number]'),'15.00');await change(c.querySelector('input[name=companyName]'),'Test merchant');await change(c.querySelector('input[name=referenceNumber]'),'TEST-2')
   for(const key of keys)await selectPhoto(c,key)
   await submit(c);assert.equal(calls.length,1)
   for(const key of ['proof','paymentProof']){
    assert.equal(Boolean(calls[0][key]?.dataUrl),keys.includes(key))
    assert.equal(Boolean(slot(c,key).querySelector('strong')),keys.includes(key))
   }
   reject=false;await submit(c);assert.equal(calls.length,2);assert.deepEqual(calls[1],calls[0]);assert.equal(c.querySelector('form'),null)
  }finally{await view.close();setSimulationRequest(null)}
 }
})
