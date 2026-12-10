import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act,useState} from 'react'
import {JSDOM} from 'jsdom'
import {createServer} from 'vite'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const key of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[key]=dom.window[key]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const{default:Correction}=await vite.ssrLoadModule('/src/AdminDocumentCorrection.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const purchase=()=>({bill:{id:7,billNumber:'P261210-001',serviceDate:'2026-12-10',customerName:'Customer',branchName:'Branch',driverName:'Driver',paymentMethod:'Cash',totalCents:1000,weightMethod:'factory',printChoice:'no_print'},items:[{id:70,productId:1,productName:'OCC',unit:'KG',quantity:100,unitPrice:0.1,lineTotalCents:1000}],reviewToken:'token-1',history:[]})
const expense=()=>({record:{recordKey:'employee-4',expenseType:'employee',documentNumber:'E261210-001',serviceDate:'2026-12-10',employeeName:'Driver',amountCents:1000,amount:'10.00',paymentMethod:'Cash',cashPayment:true,category:'Other',description:'Legacy expense',companyName:'',referenceNumber:'',vehicleId:null,odometerKm:null,tinNumber:'',remarks:''},revision:'revision-1',history:[],vehicles:[]})
const click=async node=>{assert.ok(node);await act(async()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})))}
const input=async(node,value)=>{assert.ok(node);const prototype=node.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype;await act(async()=>{Object.getOwnPropertyDescriptor(prototype,'value').set.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}))})}
const button=label=>[...document.querySelectorAll('button')].find(node=>node.textContent===label)
const submit=async()=>act(async()=>document.querySelector('.admin-correction-dialog').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
const setup=async(kind,language='en',onSaved=()=>{})=>{const root=createRoot(document.getElementById('root'));function Harness(){const[open,setOpen]=useState(true);return open?React.createElement(Correction,{kind,item:kind==='purchase'?{id:7}:{recordKey:'employee-4'},onClose:()=>setOpen(false),onSaved}):null}await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Harness))));return root}

test('cash correction requires actual-payment confirmation and retries retain the same request key and inputs',async()=>{
 const requests=[];let saved=0
 globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){requests.push(JSON.parse(options.body));return{ok:requests.length>1,status:requests.length>1?200:409,headers:{get:()=>''},json:async()=>requests.length>1?{id:7}:{code:'DOC_CORRECTION_REVIEW'}}}return{ok:true,json:async()=>purchase()}}
 const root=await setup('purchase','en',()=>saved++)
 try{
 await input(document.querySelector('input[aria-label="Weight / quantity: OCC"]'),'110')
 await input(document.querySelector('textarea'),'Correct recorded weight')
 await click(document.querySelector('input[type=checkbox]'))
 assert.equal(button('Save correction').disabled,true)
 assert.equal(document.querySelectorAll('input[type=checkbox]').length,2)
 await click(document.querySelectorAll('input[type=checkbox]')[1])
 assert.equal(button('Save correction').disabled,false)
 await submit()
 assert.equal(document.querySelector('input[aria-label="Weight / quantity: OCC"]').value,'110')
 assert.equal(document.querySelector('textarea').value,'Correct recorded weight')
 assert.ok(document.querySelector('[role=alert]'))
 assert.equal(saved,0)
 await submit()
 assert.equal(requests.length,2);assert.equal(requests[0].requestKey,requests[1].requestKey)
 assert.deepEqual(requests[1].items,[{id:70,quantity:'110',unitPrice:'0.1'}])
 assert.equal(requests[1].confirmedCashPayment,true)
 assert.equal(saved,1);assert.equal(document.querySelector('.admin-correction-dialog'),null)
 assert.match(document.querySelector('.kcs-notice-panel').textContent,/Document corrected/)
 }finally{await act(async()=>root.unmount())}
})

test('reload asks before discarding and changing a value clears both confirmations',async()=>{
 let reads=0,confirmations=0
 globalThis.fetch=async()=>{reads++;return{ok:true,json:async()=>purchase()}}
 const root=await setup('purchase')
 try{
 await input(document.querySelector('input[aria-label="Weight / quantity: OCC"]'),'111')
 await click(document.querySelector('input[type=checkbox]'));await click(document.querySelectorAll('input[type=checkbox]')[1])
 await input(document.querySelector('input[aria-label="Unit price (RM): OCC"]'),'0.125')
 assert.ok([...document.querySelectorAll('input[type=checkbox]')].every(node=>!node.checked))
 window.confirm=()=>{confirmations++;return false};await click(button('Reload document'))
 assert.equal(reads,1);assert.equal(confirmations,1);assert.equal(document.querySelector('input[aria-label="Weight / quantity: OCC"]').value,'111')
 window.confirm=()=>true;await click(button('Reload document'))
 assert.equal(reads,2);assert.equal(document.querySelector('input[aria-label="Weight / quantity: OCC"]').value,'100')
 }finally{await act(async()=>root.unmount())}
})

test('amount-only expense correction preserves missing historical metadata and fixed identity',async()=>{
 let posted
 globalThis.fetch=async(url,options={})=>{if(options.method==='POST')posted=JSON.parse(options.body);return{ok:true,json:async()=>options.method==='POST'?{}:expense()}}
 const root=await setup('expense')
 try{
 const amount=[...document.querySelectorAll('label')].find(node=>node.textContent==='Amount (RM)').querySelector('input')
 await input(amount,'12.30')
 // The final textarea is the mandatory correction reason, separate from remarks.
 const reason=[...document.querySelectorAll('label')].find(node=>node.textContent==='Reason for correction (required)').querySelector('textarea')
 await input(reason,'Correct receipt total')
 await click(document.querySelector('input[type=checkbox]'));await click(document.querySelectorAll('input[type=checkbox]')[1])
 await submit()
 assert.deepEqual(posted.changes,{amount:'12.30'})
 assert.equal(posted.revision,'revision-1');assert.equal(posted.confirmedCashPayment,true)
 assert.ok(!('employeeId' in posted));assert.ok(!('paymentMethod' in posted.changes))
 }finally{await act(async()=>root.unmount())}
})

test('correction controls and historical changes render in Chinese and Malay',async()=>{
 for(const[language,title,save]of[['zh','更正采购单','保存更正'],['ms','Betulkan bil belian','Simpan pembetulan']]){
 globalThis.fetch=async()=>({ok:true,json:async()=>({...purchase(),history:[{id:1,actorName:'Admin',reason:'Actual weight',createdAt:'2026-12-10 10:00:00',beforeTotalCents:900,afterTotalCents:1000,before:{bill:{weightMethod:'estimated'},items:[{id:70,productName:'OCC',quantity:90,unitPrice:0.1}]},after:{bill:{weightMethod:'factory'},items:[{id:70,productName:'OCC',quantity:100,unitPrice:0.1}]}}]})})
 const root=await setup('purchase',language)
 try{assert.equal(document.querySelector('.admin-correction-dialog').getAttribute('aria-label'),title);assert.ok(button(save));assert.match(document.querySelector('.admin-correction-history').textContent,/RM 9.00 → RM 10.00/);assert.match(document.querySelector('.admin-correction-history').textContent,/OCC/)}finally{await act(async()=>root.unmount())}
 }
})

test('a pending expense request blocks editing and missing proof has no receipt link',async()=>{
 globalThis.fetch=async()=>({ok:true,json:async()=>({...expense(),record:{...expense().record,hasProof:false,receiptUrl:'/api/expenses/employee-4/receipt'},pendingRequestId:22})})
 const root=await setup('expense')
 try{assert.match(document.querySelector('[role=alert]').textContent,/pending amount correction/);assert.equal(document.querySelector('.admin-correction-dialog fieldset').disabled,true);assert.equal(button('Save correction').disabled,true);assert.equal(document.querySelector('.admin-correction-dialog a'),null)}finally{await act(async()=>root.unmount())}
})

test('saving prevents closing or editing until the server responds',async()=>{
 let release,posts=0
 globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){posts++;return new Promise(resolve=>{release=()=>resolve({ok:true,json:async()=>({id:7})})})}return{ok:true,json:async()=>purchase()}}
 const root=await setup('purchase')
 try{
 await input(document.querySelector('input[aria-label="Weight / quantity: OCC"]'),'101')
 await input(document.querySelector('textarea'),'Checked actual weight')
 await click(document.querySelector('input[type=checkbox]'));await click(document.querySelectorAll('input[type=checkbox]')[1])
 await submit()
 assert.equal(posts,1);assert.equal(button('Close').disabled,true);assert.equal(document.querySelector('.admin-correction-dialog fieldset').disabled,true)
 await act(async()=>document.querySelector('.admin-correction-dialog').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
 assert.ok(document.querySelector('.admin-correction-dialog'))
 await act(async()=>release())
 assert.equal(document.querySelector('.admin-correction-dialog'),null)
 }finally{await act(async()=>root.unmount())}
})

test('expense archive uses the de-duplicated correction count and keeps distinct history access',async()=>{
 const{default:Archive}=await vite.ssrLoadModule('/src/ExpenseRecordsPage.jsx')
 for(const canAdminCorrect of [true,false]){
 globalThis.fetch=async()=>({ok:true,json:async()=>({items:[{...expense().record,correctionCount:1,adminCorrectionCount:2,adminMetadataCorrectionCount:1,totalCorrectionCount:2}],canAdminCorrect,canCorrect:true,employees:[],vehicles:[]})})
 const root=createRoot(document.getElementById('root'))
 try{await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(Archive,{}))));assert.match(document.querySelector('.expense-table tbody').textContent,/Corrected \(2\)/);assert.ok(button('Amount correction history'));assert.equal(Boolean(button('Document correction history (2)')),canAdminCorrect);assert.equal(Boolean(button('Correct document')),canAdminCorrect)}finally{await act(async()=>root.unmount())}
 }
})
