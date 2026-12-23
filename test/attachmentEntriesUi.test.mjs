import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','Element','MutationObserver','Event','MouseEvent','localStorage','sessionStorage','FileReader'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
URL.createObjectURL=()=> 'blob:attachment';URL.revokeObjectURL=()=>{}
const{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const modules={}
for(const name of ['UnloadingArchivePage','RouteUnloadingRecords','BillVoidPage','NoGoodsNotice','DriverArrangementApprovals','DateRequestEvidence','RescheduleReminder','WorkCloseCollection','AdminDocumentCorrection','CargoControl','VehicleDetailPage'])modules[name]=await vite.ssrLoadModule(`/src/${name}.jsx`)
const click=async node=>{assert.ok(node);await act(async()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})))}
const expand=async()=>act(async()=>{for(const d of document.querySelectorAll('details')){d.open=true;d.dispatchEvent(new Event('toggle'))}})
const photo='/api/unloading-weights/7/photo',bill={id:7,billNumber:'P261223-007',status:'issued',serviceDate:'2026-12-23',issuedAt:'2026-12-23T10:00:00+08:00',customerName:'Company',branchName:'Branch',driverName:'Driver',plate:'TEST',paymentMethod:'Cash',totalCents:1000,weightMethod:'factory',printChoice:'no_print',proofs:[{id:17}],items:[]}
const cases=[
 {name:'unloading archive',Component:modules.UnloadingArchivePage.default,props:{},data:{'/api/unloading-archive':{items:[{id:7,code:'UL-20261223-000007',photoUrl:photo,date:'2026-12-23',status:'confirmed'}],filterOptions:{}}},photo},
 {name:'route unloading',Component:modules.RouteUnloadingRecords.default,props:{date:'2026-12-23',routeNumber:1},data:{'/api/dispatch/day/2026-12-23/route/1/unloading':{items:[{id:7,code:'UL-20261223-000007',photoUrl:photo,weighedAt:'2026-12-23T10:00:00+08:00',routes:[],status:'confirmed'}],handovers:[]}},expand,photo},
 {name:'void original proof',Component:modules.BillVoidPage.default,props:{mobile:true},data:{'/api/bill-voids':{items:[{id:7,bill_number:'P261223-007',payment_method:'Cash',status:'issued',service_date:'2026-12-23',items:[],requests:[],proofId:17}]}},photo:'/api/purchase-payment-proofs/17/photo'},
 {name:'No Goods proof',Component:modules.NoGoodsNotice.NoGoodsRecord,props:{stop:{id:7,noGoodsNotice:{id:7,contactMethod:'phone',createdAt:'2026-12-23T10:00:00Z'}}},photo:'/api/no-goods-notices/7/photo'},
 {name:'arrangement proof',Component:modules.DriverArrangementApprovals.default,props:{},data:{'/api/driver-arrangements':{items:[{id:7,kind:'no_goods',service_date:'2026-12-23',reason:'Customer unavailable'}]},'/api/gps-releases':{items:[]}},photo:'/api/driver-arrangements/7/photo'},
 {name:'date evidence',Component:modules.DateRequestEvidence.DateEvidenceReview,props:{item:{id:7,evidence:{details:'Customer request',photoUrl:'/api/dispatch/date-requests/7/proof'}}},photo:'/api/dispatch/date-requests/7/proof'},
 {name:'repeat date proof',Component:modules.RescheduleReminder.default,props:{review:true,value:{count:2,history:[{id:7,sourceDate:'2026-12-22',targetDate:'2026-12-23',hasProof:1}]}},expand,photo:'/api/dispatch/date-requests/7/repeat-proof'},
 {name:'finish-work bill proof',Component:modules.WorkCloseCollection.default,props:{requestId:2,stop:{id:8,name:'Branch'},onSaved(){}},data:{'/api/dispatch/work-close/2/stops/8/collection':{bills:[bill],version:'v1',blocker:null}},expand,photo:'/api/purchase-bills/proofs/17'},
 {name:'purchase correction original proof',Component:modules.AdminDocumentCorrection.default,props:{kind:'purchase',item:{id:7},onClose(){throw Error('Must preserve the correction form')},onSaved(){}},data:{'/api/purchase-bills/7/admin-correction':{bill:{...bill,paymentProofId:17},items:[],reviewToken:'v1',history:[]}},photo:'/api/purchase-bills/proofs/17'},
 {name:'cargo ticket original proof',Component:modules.CargoControl.CargoTicketForm,props:{record:{id:7,photoUrl:photo,serviceDate:'2026-12-23',vehicleId:1},batches:[],management:true},expand,photo},
 {name:'cargo review proof',Component:modules.CargoControl.default,props:{management:true},data:{'/api/cargo-control':{enabled:true,inventory:[],affected:[],reports:[],tickets:[{id:1,status:'approved',photoUrl:photo,payload:{ticketNumber:'TN-7',source:{record:{service_date:'2026-12-23'}}}}]}},expand,photo}
]

test('all remaining photo buttons keep the current page and form while using authenticated reads on phone and desktop',async()=>{
 for(const width of [390,1280])for(const language of ['en','ms','zh'])for(const item of cases){
  window.innerWidth=width
  const calls=[],root=createRoot(document.getElementById('root')),initialUrl=window.location.href
  globalThis.fetch=async(url,options={})=>{
   calls.push({url,options});assert.equal(options.method||'GET','GET',item.name)
   if(url===item.photo)return{ok:true,blob:async()=>new Blob(['image'],{type:'image/png'})}
   const data=item.data?.[String(url).split('?')[0]];assert.ok(data,`${item.name}: unexpected ${url}`)
   return{ok:true,json:async()=>data}
  }
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(item.Component,item.props))))
   if(item.expand)await item.expand()
   const trigger=document.querySelector('.proof-view-link');assert.ok(trigger,item.name)
   const draft=document.querySelector('textarea')
   if(draft)await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(draft,'Keep my review note');draft.dispatchEvent(new Event('input',{bubbles:true}))})
   const savedDraft=draft?.value
   await click(trigger)
   assert.equal(calls.at(-1).url,item.photo,item.name)
   assert.equal(calls.at(-1).options.credentials,'same-origin',item.name)
   assert.equal(document.querySelector('dialog img').getAttribute('src'),'blob:attachment',item.name)
   assert.equal(document.querySelector('a[target="_blank"]'),null,item.name)
   await click(document.querySelector('dialog header button'))
   assert.equal(window.location.href,initialUrl,item.name)
   if(draft){assert.equal(draft.isConnected,true,item.name);assert.equal(draft.value,savedDraft,item.name)}
  }finally{await act(async()=>root.unmount())}
 }
})

test('vehicle history exposes original fuel, tyre and maintenance files and PDF documents only to office roles',async()=>{
 const detail={id:1,vehicleCode:'TEST',registrationNumber:'TEST',status:'sold',preferredZones:[],documents:[{id:21,documentType:'other',originalName:'Certificate.pdf',versionNumber:1,contentType:'application/pdf'}],
 fuelRecords:[{id:11,receiptStorageKey:'vehicles/1/fuel.png',receiptOriginalName:'fuel.png'}],tyreRecords:[{id:12,photoStorageKey:'vehicles/1/tyre.png',photoOriginalName:'tyre.png'}],maintenanceRecords:[{id:13,maintenanceDate:'2026-12-23',invoiceStorageKey:'vehicles/1/repair.pdf',invoiceOriginalName:'repair.pdf'}]}
 for(const role of ['owner_admin','office','driver']){
  const root=createRoot(document.getElementById('root')),calls=[],downloads=[],oldClick=window.HTMLAnchorElement.prototype.click
  window.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download)}
  globalThis.fetch=async(url,options={})=>{
   calls.push({url,options})
   if(url==='/api/vehicles/1')return{ok:true,json:async()=>detail}
   if(String(url).startsWith('/api/expenses'))return{ok:true,json:async()=>({items:[]})}
   assert.match(url,/^\/api\/(vehicles\/1\/records\/(fuel\/11\/receipt|tyres\/12\/photo|maintenance\/13\/invoice)|vehicle-documents\/21\/(preview|download))$/)
   const pdf=String(url).includes('/invoice')||String(url).includes('/vehicle-documents/')
   return{ok:true,blob:async()=>new Blob([pdf?'%PDF-1.7':'image'],{type:pdf?'application/pdf':'image/png'})}
  }
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(modules.VehicleDetailPage.default,{vehicleId:1,resources:{employees:[]},currentUser:{role},onBack(){}}))))
   if(role==='driver'){assert.equal(document.querySelectorAll('.proof-view-link').length,0);continue}
   const sections=[...document.querySelectorAll('.vehicle-record-section')].filter(s=>s.querySelector('.proof-view-link'))
   assert.equal(sections.length,4)
   for(const section of sections){
    const buttons=section.querySelectorAll('.proof-view-link');assert.equal(buttons.length,2)
    await click(buttons[0]);assert.ok(document.querySelector('dialog img,dialog object'))
    await click(document.querySelector('dialog header button'));await click(buttons[1])
    assert.equal(calls.at(-1).options.credentials,'same-origin');assert.equal(calls.at(-1).options.method,undefined)
   }
   assert.equal(downloads.length,4)
  }finally{window.HTMLAnchorElement.prototype.click=oldClick;await act(async()=>root.unmount())}
 }
})
