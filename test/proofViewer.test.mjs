import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage','FileReader'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())

const{default:Page}=await vite.ssrLoadModule('/src/ProofViewer.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const{default:Expenses}=await vite.ssrLoadModule('/src/ExpenseRecordsPage.jsx')
const{default:Sales,SalesForm}=await vite.ssrLoadModule('/src/SalesPage.jsx')
const{default:VehicleExpenses}=await vite.ssrLoadModule('/src/VehicleExpenses.jsx')
const{default:AttachmentDownload}=await vite.ssrLoadModule('/src/AttachmentDownload.jsx')
const{attachmentFilename}=await vite.ssrLoadModule('/src/protectedAttachments.js')
const attachmentApi=await vite.ssrLoadModule('/src/apiClient.js')
const click=async n=>act(async()=>n.dispatchEvent(new MouseEvent('click',{bubbles:true})))

window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
let revoked=[];URL.createObjectURL=()=> 'blob:proof';URL.revokeObjectURL=url=>revoked.push(url)
test('proof opens with current session in-page, releases photo and translates expired login',async()=>{
 for(const language of ['en','ms','zh']){
  let calls=[];revoked=[]
  fetch=async(url,options)=>{calls.push({url,options});return{ok:true,blob:async()=>new Blob(['proof'],{type:'image/png'})}}
  const root=createRoot(document.getElementById('root'))
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Page,{url:'/api/cash-floats/proofs/1'},'Proof'))))
   await click(document.querySelector('.proof-view-link'))
   assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/cash-floats/proofs/1');assert.equal(calls[0].options.credentials,'same-origin')
   assert.equal(document.querySelector('dialog img').getAttribute('src'),'blob:proof');assert.equal(document.querySelector('a[target="_blank"]'),null)
   await click(document.querySelector('dialog button'));assert.deepEqual(revoked,['blob:proof']);assert.equal(document.querySelector('dialog'),null)
   fetch=async()=>({ok:false,status:401,json:async()=>({errorCode:'AUTH_REQUIRED'})})
   await click(document.querySelector('.proof-view-link'));assert.equal(document.querySelector('dialog img'),null)
   assert.equal(document.querySelector('[role="alertdialog"] .kcs-notice-body').textContent,{en:'Please log in to KCS.',ms:'Sila log masuk ke KCS.',zh:'请先登录KCS。'}[language])
  }finally{await act(async()=>root.unmount())}
 }
})

test('expense and sales archive clicks load another employee’s proof inside the current page on phone and desktop',async()=>{
 const expense={recordKey:'employee-17',employeeId:2,employeeName:'Other Employee',expenseType:'employee',amountCents:1000,serviceDate:'2026-12-23',description:'Other',hasProof:true}
 const sale={id:27,rowKey:'27-0',billNumber:'TEST-27',createdBy:'Other Employee',settlementDate:'2026-12-23',deliveryDate:'2026-12-23'}
 const cases=[
  {Component:Expenses,props:{},path:'/api/expenses',data:{items:[expense]},photo:'/api/expenses/employee-17/receipt'},
  {Component:VehicleExpenses,props:{vehicleId:1},path:'/api/expenses',data:{items:[expense]},photo:'/api/expenses/employee-17/receipt'},
  {Component:Sales,props:{},path:'/api/sales',data:{items:[sale],filterOptions:{}},photo:'/api/sales/27/photo'}
 ]
 for(const width of [390,1280])for(const item of cases){
  window.innerWidth=width
  const calls=[],root=createRoot(document.getElementById('root')),originalUrl=window.location.href
  let status=200
  globalThis.fetch=async(url,options={})=>{
   calls.push({url,options})
   if(url===item.photo)return status===200?{ok:true,blob:async()=>new Blob(['proof'],{type:'image/jpeg'})}:{ok:false,status,json:async()=>({errorCode:status===401?'AUTH_REQUIRED':'PERMISSION_DENIED'})}
   assert.equal(String(url).split('?')[0],item.path)
   return{ok:true,json:async()=>item.data}
  }
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(item.Component,item.props))))
   assert.match(document.querySelector('tbody').textContent,/Other Employee/)
   assert.equal(document.querySelector('a[target="_blank"]'),null)
   const trigger=document.querySelector('tbody .proof-view-link')
   assert.ok(trigger)
   await click(trigger)
   assert.equal(calls.at(-1).url,item.photo)
   assert.equal(calls.at(-1).options.credentials,'same-origin')
   assert.equal(calls.at(-1).options.cache,'no-store')
   assert.equal(document.querySelector('dialog img').getAttribute('src'),'blob:proof')
   await click(document.querySelector('dialog button'))
   for(status of [401,403]){
    await click(trigger)
    assert.equal(document.querySelector('dialog img'),null)
    assert.ok(document.querySelector('dialog [role="alertdialog"]'))
    assert.equal(window.location.href,originalUrl)
    assert.ok(document.querySelector('tbody .proof-view-link'))
    await click(document.querySelector('dialog button'))
   }
  }finally{await act(async()=>root.unmount())}
 }
})

test('saved sales photo enlargement stays in-page without submitting or discarding the edit form',async()=>{
 const root=createRoot(document.getElementById('root')),calls=[],saved=[]
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return{ok:true,blob:async()=>new Blob(['proof'],{type:'image/png'})}}
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(SalesForm,{initial:{id:27,remarks:'Preserved draft'},masters:{},onSave:value=>saved.push(value),onClose:()=>{throw new Error('Must keep the form open')}}))))
  await click(document.querySelector('.sales-proof'))
  assert.equal(calls[0].url,'/api/sales/27/photo')
  assert.equal(document.querySelector('dialog header strong').textContent,'Bill photo')
  assert.equal(document.querySelector('dialog img').getAttribute('alt'),'Bill photo')
  await click(document.querySelector('dialog button'))
  assert.equal(document.querySelector('.sales-fields > label:last-child input').value,'Preserved draft')
  assert.deepEqual(saved,[])
 }finally{await act(async()=>root.unmount())}
})

test('PDF preview stays in the dialog with a Unicode filename download fallback in all languages',async()=>{
 for(const language of ['en','ms','zh']){
  const root=createRoot(document.getElementById('root'));revoked=[]
  globalThis.fetch=async()=>({ok:true,headers:new Headers({'Content-Disposition':"inline; filename=\"certificate.pdf\"; filename*=UTF-8''%E8%BD%A6%E8%BE%86%E8%AF%81%E4%BB%B6.pdf"}),blob:async()=>new Blob(['%PDF-1.7'],{type:'application/pdf'})})
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(Page,{url:'/api/vehicle-documents/1/preview',allowPdf:true},'Certificate'))))
   await click(document.querySelector('.proof-view-link'))
   assert.equal(document.querySelector('dialog object').getAttribute('type'),'application/pdf')
   assert.equal(document.querySelector('dialog object').getAttribute('data'),'blob:proof')
   assert.equal(document.querySelector('dialog a').download,'车辆证件.pdf')
   assert.equal(document.querySelector('dialog a').textContent,{en:'Download PDF',ms:'Muat turun PDF',zh:'下载 PDF'}[language])
   await click(document.querySelector('dialog header button'));assert.deepEqual(revoked,['blob:proof'])
  }finally{await act(async()=>root.unmount())}
 }
})

test('photo viewing retains employee-preview scoping and rejects remote, redirected HTML and unsupported files',async()=>{
 const root=createRoot(document.getElementById('root')),calls=[]
 try{
  attachmentApi.setPreviewEmployee(42)
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return{ok:true,blob:async()=>new Blob(['image'],{type:'image/png'})}}
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(Page,{url:'/api/no-goods-notices/1/photo'},'Proof'))))
  await click(document.querySelector('.proof-view-link'))
  assert.equal(calls[0].url,'/api/acting-collector/preview/42/read?path=%2Fapi%2Fno-goods-notices%2F1%2Fphoto')
  assert.equal(calls[0].options.redirect,'error')
  await click(document.querySelector('dialog header button'));attachmentApi.setPreviewEmployee(null)
  for(const [url,type,allowPdf]of [['https://example.com/photo','image/png',false],['/api/proof','text/html',true],['/api/proof','image/svg+xml',true],['/api/proof','application/pdf',false]]){
   const before=calls.length
   globalThis.fetch=async(url,options)=>{calls.push({url,options});return{ok:true,blob:async()=>new Blob(['wrong file'],{type})}}
   await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(Page,{url,allowPdf},'Proof'))))
   await click(document.querySelector('.proof-view-link'))
   assert.equal(document.querySelector('dialog img,dialog object'),null)
   assert.ok(document.querySelector('[role="alertdialog"]'))
   if(url.startsWith('https://example.com'))assert.equal(calls.length,before)
   await click(document.querySelector('dialog header button'))
  }
 }finally{attachmentApi.setPreviewEmployee(null);await act(async()=>root.unmount())}
})

test('attachment download waits for an audit reason, uses the same session and never downloads an error response',async()=>{
 const root=createRoot(document.getElementById('root')),calls=[],downloads=[],oldClick=window.HTMLAnchorElement.prototype.click
 window.HTMLAnchorElement.prototype.click=function(){downloads.push({url:this.href,name:this.download})}
 let reason=null,status=200
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return status===200?{ok:true,headers:new Headers({'Content-Disposition':'attachment; filename="identity.png"'}),blob:async()=>new Blob(['proof'],{type:'image/png'})}:{ok:false,status,json:async()=>({errorCode:status===401?'AUTH_REQUIRED':'PERMISSION_DENIED'})}}
 try{
  const beforeDownload=url=>reason?`${url}?reason=${encodeURIComponent(reason)}`:null
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(AttachmentDownload,{url:'/api/employee-documents/1',beforeDownload},'Download'))))
  await click(document.querySelector('.proof-view-link'));assert.equal(calls.length,0);assert.equal(downloads.length,0)
  reason='Document review'
  await click(document.querySelector('.proof-view-link'))
  assert.equal(calls[0].url,'/api/employee-documents/1?reason=Document%20review')
  assert.equal(calls[0].options.credentials,'same-origin');assert.equal(calls[0].options.cache,'no-store')
  assert.deepEqual(downloads,[{url:'blob:proof',name:'identity.png'}])
  for(status of [401,403]){await click(document.querySelector('.proof-view-link'));assert.equal(downloads.length,1);assert.ok(document.querySelector('[role="alertdialog"]'))}
  assert.equal(window.location.href,'https://localhost/')
  assert.equal(attachmentFilename('attachment; filename="../../unsafe.pdf"'),'_.._unsafe.pdf')
 }finally{window.HTMLAnchorElement.prototype.click=oldClick;await act(async()=>root.unmount())}
})

test('closing a pending attachment aborts it without showing or retaining the file',async()=>{
 const root=createRoot(document.getElementById('root'));let finish,signal
 globalThis.fetch=async(_url,options)=>{signal=options.signal;return new Promise(resolve=>{finish=resolve})}
 try{
  await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(Page,{url:'/api/vehicle-documents/1/preview',allowPdf:true},'Certificate'))))
  await click(document.querySelector('.proof-view-link'));assert.equal(signal.aborted,false)
  await click(document.querySelector('dialog header button'));assert.equal(signal.aborted,true)
  await act(async()=>finish({ok:true,blob:async()=>new Blob(['%PDF-1.7'],{type:'application/pdf'})}))
  assert.equal(document.querySelector('dialog'),null)
 }finally{await act(async()=>root.unmount())}
})
