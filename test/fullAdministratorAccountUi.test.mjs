import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act} from 'react'
import {createServer} from 'vite'
import {JSDOM} from 'jsdom'

const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://localhost/'})
for(const key of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[key]=dom.window[key]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});globalThis.IS_REACT_ACT_ENVIRONMENT=true
const{createRoot}=await import('react-dom/client'),vite=await createServer({logLevel:'silent',server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const{default:Card,NewEmployeeAccountFields}=await vite.ssrLoadModule('/src/EmployeeAccountCard.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx')
const actor={id:41,role:'owner_admin',protectedOwnerAccountId:41}
const employee={id:19,accountId:19,employeeCode:'EMP-0019',username:'EMP-0019',systemRole:'operations_admin',employmentStatus:'active',accountActive:true,accountPermissions:[]}
const render=async(component,props)=>{const root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(I18nProvider,{language:'en'},React.createElement(component,props))));return root}
const change=async(node,value)=>{await act(async()=>{node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}))})}

test('full-administrator selection stages the role without writing or adding permanent extra grants',async()=>{
 let operation,writes=[]
 globalThis.fetch=async(url,options)=>{writes.push([url,JSON.parse(options.body)]);return{ok:true,json:async()=>({})}}
 const root=await render(Card,{employee,actor,refresh:async()=>{},stage:op=>{operation=op}})
 try{
  const select=document.querySelector('.employee-detail-grid select')
  assert.ok([...select.options].some(option=>option.value==='owner_admin'))
  await change(select,'owner_admin')
  assert.equal(writes.length,0);assert.equal(typeof operation,'function')
  assert.equal(document.querySelectorAll('.account-permissions input:checked').length,5)
  assert.ok([...document.querySelectorAll('.account-permissions input')].every(input=>input.disabled))
  await act(async()=>operation())
  assert.deepEqual(writes,[['/api/auth/accounts/19',{username:'EMP-0019',role:'owner_admin'}]])
 }finally{await act(async()=>root.unmount())}
})

test('promoted administrators can be demoted without unintentionally retaining implicit full-admin grants',async()=>{
 let operation,writes=[]
 globalThis.fetch=async(url,options)=>{writes.push(JSON.parse(options.body));return{ok:true,json:async()=>({})}}
 const root=await render(Card,{employee:{...employee,systemRole:'owner_admin'},actor,refresh:async()=>{},stage:op=>{operation=op}})
 try{
  const select=document.querySelector('.employee-detail-grid select');assert.equal(select.disabled,false)
  await change(select,'office')
  assert.equal(document.querySelectorAll('.account-permissions input:checked').length,0)
  await act(async()=>operation())
  assert.deepEqual(writes,[{username:'EMP-0019',role:'office'}])
 }finally{await act(async()=>root.unmount())}
})

test('the pinned original owner is protected even when their username is not kcadmin',async()=>{
 const root=await render(Card,{employee:{...employee,accountId:41,username:'original-owner',systemRole:'owner_admin'},actor:{id:19,role:'owner_admin',protectedOwnerAccountId:41},refresh:async()=>{},stage:()=>{throw Error('must not stage')}})
 try{
  assert.equal(document.querySelector('.employee-detail-grid select').disabled,true)
  assert.equal(document.querySelector('.employee-detail-grid input').disabled,true)
  assert.equal(document.querySelector('.account-actions'),null)
  assert.equal(document.querySelector('input[autocomplete="new-password"]'),null)
 }finally{await act(async()=>root.unmount())}
})

test('operations administrators cannot select full-admin in create or edit controls',async()=>{
 let root=await render(NewEmployeeAccountFields,{actor:{role:'operations_admin'},value:{username:'new',role:'driver',password:''},onChange:()=>{}})
 try{assert.ok(![...document.querySelector('select').options].some(option=>['owner_admin','operations_admin'].includes(option.value)))}finally{await act(async()=>root.unmount())}
 root=await render(Card,{employee:{...employee,systemRole:'driver'},actor:{id:7,role:'operations_admin'},refresh:async()=>{},stage:()=>{throw Error('must not stage')}})
 try{assert.equal(document.querySelector('.employee-detail-grid select').disabled,true);assert.ok(![...document.querySelector('.employee-detail-grid select').options].some(option=>option.value==='owner_admin'))}finally{await act(async()=>root.unmount())}
})
