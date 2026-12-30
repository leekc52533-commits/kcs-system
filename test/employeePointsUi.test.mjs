import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const k of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[k]=dom.window[k]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
globalThis.ResizeObserver=class{observe(){}disconnect(){}};globalThis.requestAnimationFrame=fn=>setTimeout(fn,0);globalThis.cancelAnimationFrame=clearTimeout
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'});after(()=>vite.close())
const{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx'),{default:EmployeePoints}=await vite.ssrLoadModule('/src/EmployeePoints.jsx'),{pointsWords}=await vite.ssrLoadModule('/shared/employeePointsWords.js'),client=await vite.ssrLoadModule('/src/apiClient.js')
const data={canManage:true,locked:false,employees:[{id:1,name:'Manager'},{id:2,name:'TEST DRIVER',is_active:1}],tasks:[],entries:[{id:1,employee_id:2,name:'TEST DRIVER',employee_code:'TEST-2',source_key:'DOC-1',event_date:'2027-01-05',rule_code:'J04',points:-10,reason:'TEST reason',photos:[],appealPhotos:[],canAppeal:true,notified_at:'2027-01-05T01:00:00Z',startsAt:'2027-01-06T00:00:00Z',endsAt:'2027-01-06T16:00:00Z'}]}
const clickText=async value=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent===value);assert.ok(button,value);await act(async()=>button.click())}
const input=async(node,value)=>{const setter=Object.getOwnPropertyDescriptor(node.tagName==='TEXTAREA'?window.HTMLTextAreaElement.prototype:window.HTMLInputElement.prototype,'value').set;await act(async()=>{setter.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}))})}
const ok=body=>({ok:true,json:async()=>structuredClone(body)})
test('points UI three languages, column labels, failed saves retained and idempotent retry, employee preview stays read-only',async()=>{
 for(const language of ['zh','en','ms']){
  const root=createRoot(document.getElementById('root')),w=pointsWords[language],posts=[];let fail=true
  globalThis.fetch=async(url,options={})=>{if(options.method==='POST'){posts.push(JSON.parse(options.body));if(fail)return{ok:false,status:409,headers:new Headers(),json:async()=>({userMessages:{[language]:'TEST conflict'}})};return ok({ok:true})}return ok(data)}
  try{
   await act(async()=>root.render(React.createElement(I18nProvider,{language},React.createElement(EmployeePoints,{account:{role:'owner_admin',employeeId:1}}))))
   assert.match(document.querySelector('tbody').textContent,/TEST DRIVER/);assert.match(document.querySelector('tbody').textContent,/-10/)
   await act(async()=>document.querySelector(`[title="${w.columns}"]`).click());assert.ok(document.querySelector('.expense-column-list').textContent.includes(w.date));await act(async()=>document.querySelector('.expense-column-modal header button').click())
   await clickText(w.add)
   const dateInput=document.querySelector('.points-dialog .kcs-date-text');await input(dateInput,'31/02/2027');await act(async()=>document.querySelector('.points-dialog form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(posts.length,0);assert.ok(document.body.textContent.includes(w.invalidDate));await input(dateInput,'05-Jan-27')
   const labels=[...document.querySelectorAll('.points-dialog label')],source=labels.find(l=>l.textContent===w.source)?.querySelector('input');assert.ok(source,language+': '+JSON.stringify(labels.map(l=>l.textContent)));await input(source,'DOC-RETRY')
   const textareas=document.querySelectorAll('.points-dialog textarea');await input(textareas[0],'Verified event');await input(textareas[1],'Original evidence')
   const staff=[...document.querySelectorAll('.points-dialog .points-choices label')].find(l=>l.textContent.includes('TEST DRIVER')),rule=[...document.querySelectorAll('.points-dialog .points-choices label')].find(l=>l.textContent.startsWith('J04'))
   await act(async()=>staff.querySelector('input').click());await act(async()=>rule.querySelector('input').click());await act(async()=>document.querySelector('.points-dialog .points-check input').click())
   await act(async()=>document.querySelector('.points-dialog form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})))
   assert.equal(posts.length,1);assert.equal(source.value,'DOC-RETRY');assert.ok(document.querySelector('.points-dialog'));assert.equal(posts[0].sourceKey,'DOC-RETRY');assert.deepEqual(posts[0].ruleCodes,['J04'])
   window.confirm=()=>false;await act(async()=>document.querySelector('.points-dialog header button').click());assert.ok(document.querySelector('.points-dialog'))
   fail=false;await act(async()=>document.querySelector('.points-dialog form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));assert.equal(posts[1].requestKey,posts[0].requestKey);assert.equal(document.querySelector('.points-dialog'),null)
   await clickText(w.rules);assert.equal(document.querySelectorAll('tbody tr').length,96);assert.ok(document.body.textContent.includes(w.disciplinary))
   await act(async()=>root.unmount())
   client.setPreviewEmployee(2);const preview=createRoot(document.getElementById('root'));try{
    await act(async()=>preview.render(React.createElement(I18nProvider,{language},React.createElement(EmployeePoints,{personal:true,account:{role:'driver',employeeId:2}}))))
    assert.ok(![...document.querySelectorAll('button')].some(b=>b.textContent===w.appeal||b.textContent===w.markRead||b.textContent===w.add))
    await act(async()=>document.querySelector('.points-link').click());assert.ok(document.querySelector('.points-dialog'));assert.ok(!document.querySelector('.points-dialog fieldset').disabled)
   }finally{await act(async()=>preview.unmount());client.setPreviewEmployee(null)}
  }finally{try{await act(async()=>root.unmount())}catch{}client.setPreviewEmployee(null)}
 }
})
