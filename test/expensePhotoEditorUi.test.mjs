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
async function change(input,value){assert.ok(input);await act(async()=>{const prototype=input.tagName==='SELECT'?window.HTMLSelectElement.prototype:input.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,value);input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}))})}
async function submit(container){await act(async()=>{container.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,5))})}
const button=(container,label)=>[...container.querySelectorAll('button')].find(b=>b.textContent===label)
const slot=(container,key)=>container.querySelector(`[data-expense-photo="${key}"]`)
const selectPhoto=(container,key)=>click(slot(container,key).querySelector('.proof-photo-picker button'))
const removePhoto=(container,key)=>click(slot(container,key).querySelector('button'))


const {default:Editor}=await vite.ssrLoadModule('/src/ExpensePhotoEditor.jsx')
const {expensePhotoWords}=await vite.ssrLoadModule('/shared/expensePhotoWords.js')
const {adminDocumentCorrectionWords}=await vite.ssrLoadModule('/shared/adminDocumentCorrectionWords.js')
const record={recordKey:'employee-12',documentNumber:'E261229-001',hasReceipt:true,hasPaymentProof:false,receiptUrl:'/api/expenses/employee-12/receipt',paymentProofUrl:'/api/expenses/employee-12/payment-proof'}
const review={record,revision:'a'.repeat(64),history:[],pendingRequestId:null}
const dialog=()=>document.querySelector('.admin-correction-dialog')

test('photo editor supports all languages, last-photo protection and restoring the current photo',async()=>{
 for(const language of ['en','ms','zh']){
  setSimulationRequest(async()=>review)
  const view=await mount(Editor,{item:record,onClose(){},onSaved(){}},language),w=expensePhotoWords[language]
  try{
   assert.match(dialog().textContent,new RegExp(w.title));assert.equal(dialog().querySelectorAll('[data-expense-photo]').length,2)
   await click(button(dialog(),w.remove));await change(dialog().querySelector('textarea'),'Correct evidence');await click(dialog().querySelector('input[type=checkbox]'))
   assert.equal(dialog().querySelector('button[type=submit]').disabled,true)
   await click(button(dialog(),w.restore));assert.equal(dialog().querySelector('input[type=checkbox]').checked,false)
   await selectPhoto(dialog(),'paymentProof');await click(dialog().querySelector('input[type=checkbox]'));assert.equal(dialog().querySelector('button[type=submit]').disabled,false)
  }finally{await view.close()}
 }
})

test('failed photo save retains both selections, reason and idempotency key; retry closes only on success',async()=>{
 let saved=0,closed=0;const posts=[]
 setSimulationRequest(async(url,options={})=>{if(options.method!=='POST')return review;posts.push(JSON.parse(options.body));if(posts.length===1)throw Error('Save failed');return {correctionId:10}})
 const view=await mount(Editor,{item:record,onClose(){closed++},onSaved(){saved++}})
 try{
  await selectPhoto(dialog(),'proof');await selectPhoto(dialog(),'paymentProof');await change(dialog().querySelector('textarea'),'New images verified');await click(dialog().querySelector('input[type=checkbox]'))
  await submit(document);assert.equal(posts.length,1);assert.equal(closed,0);assert.equal(saved,0)
  assert.match(dialog().textContent,/TEST PHOTO/);assert.equal(dialog().querySelector('textarea').value,'New images verified');assert.equal(dialog().querySelector('input[type=checkbox]').checked,true)
  assert.equal(posts[0].changes.proof.name,'TEST-photo.svg');assert.equal(posts[0].changes.paymentProof.name,'TEST-photo.svg')
  const notice=document.querySelector('[role=alertdialog]');if(notice)await click(notice.querySelector('button'))
  await submit(document);assert.equal(saved,1);assert.equal(closed,1);assert.equal(posts[1].requestKey,posts[0].requestKey)
 }finally{await view.close()}
})

test('editor preserves dirty drafts on cancelled dismissal and blocks conflicting pending requests',async()=>{
 let closed=0;setSimulationRequest(async()=>review);const original=window.confirm;window.confirm=()=>false
 const view=await mount(Editor,{item:record,onClose(){closed++}})
 try{await selectPhoto(dialog(),'paymentProof');await click(dialog().querySelector('header button'));assert.equal(closed,0);assert.match(dialog().textContent,/TEST PHOTO/);window.confirm=()=>true;await click(dialog().querySelector('header button'));assert.equal(closed,1)}finally{window.confirm=original;await view.close()}
 setSimulationRequest(async()=>({...review,pendingRequestId:5}));const pending=await mount(Editor,{item:record,onClose(){}})
 try{assert.equal(dialog().querySelector('button[type=submit]').disabled,true);assert.equal(dialog().querySelector('fieldset').disabled,true)}finally{await pending.close()}
})

test('archive shows photo action only when backend grants photo permission',async()=>{
 for(const allowed of [false,true]){
  setSimulationRequest(async()=>({items:[{...record,expenseType:'employee',amountCents:1000}],canEditPhotos:allowed,canAdminCorrect:false}))
  const view=await mount(Records)
  try{assert.equal(Boolean(button(view.container,'Edit photos')),allowed)}finally{await view.close()}
 }
})
