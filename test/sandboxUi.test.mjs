import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import React,{act,useEffect} from 'react'
import {JSDOM} from 'jsdom'
import {createServer} from 'vite'
const dom=new JSDOM('<html><body></body></html>',{url:'https://dispatch.leesaiker.com:8443/'})
for(const key of ['window','document','Node','NodeFilter','HTMLElement','MutationObserver','Event','MouseEvent','localStorage','sessionStorage'])globalThis[key]=dom.window[key]
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true})
globalThis.IS_REACT_ACT_ENVIRONMENT=true
const {createRoot}=await import('react-dom/client')
const vite=await createServer({logLevel:'silent',define:{'import.meta.env.VITE_KCS_SANDBOX':'"1"'},server:{middlewareMode:true},appType:'custom'})
after(()=>vite.close())
const {default:Boundary}=await vite.ssrLoadModule('/src/SandboxBoundary.jsx'),{default:Toolbar}=await vite.ssrLoadModule('/src/SandboxToolbar.jsx'),{I18nProvider}=await vite.ssrLoadModule('/src/i18n.jsx'),h=React.createElement
async function mount(element){const div=document.createElement('div');document.body.append(div);const root=createRoot(div);await act(async()=>{root.render(element);await new Promise(r=>setTimeout(r,10))});return{div,async close(){await act(async()=>root.unmount());div.remove()}}}
test('test frontend refuses wrong backend before mounting any app effects',async()=>{
 let calls=0,mounted=0
 function App(){useEffect(()=>{mounted++},[]);return h('p',null,'app')}
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({mode:'production'}))}
 let view=await mount(h(Boundary,null,h(App)));assert.equal(calls,1);assert.equal(mounted,0);assert.match(view.div.textContent,/verification failed/);await view.close()
 globalThis.fetch=async()=>new Response(JSON.stringify({mode:'sandbox',origin:'https://dispatch.leesaiker.com'}))
 view=await mount(h(Boundary,null,h(App)));assert.equal(mounted,0);await view.close()
 globalThis.fetch=async()=>new Response(JSON.stringify({mode:'sandbox',origin:window.location.origin}))
 view=await mount(h(Boundary,null,h(App)));assert.equal(mounted,1);assert.match(view.div.textContent,/TEST/)
 const link=document.createElement('a');link.href='tel:+600000000';view.div.append(link)
 const event=new MouseEvent('click',{bubbles:true,cancelable:true});await act(async()=>link.dispatchEvent(event));assert.equal(event.defaultPrevented,true);assert.match(view.div.textContent,/External links and calls disabled/)
 await view.close()
})
test('only test admin sees translated location and guarded reset controls',async()=>{
 for(const [language,label] of [['en','Test administration'],['ms','Pengurusan ujian'],['zh','测试管理']]){
 const posts=[];globalThis.fetch=async(url,options)=>{if(options?.method==='POST')posts.push({url,p:JSON.parse(options.body)});return new Response(JSON.stringify(url.endsWith('/status')?{generation:'run-test'}:{ok:true}))}
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition(resolve){resolve({coords:{latitude:1.55,longitude:110.35}})}}})
 let view=await mount(h(I18nProvider,{language,setLanguage(){}},h(Toolbar,{account:{id:2,role:'crew'}})));assert.equal(view.div.querySelector('details'),null);await view.close()
 view=await mount(h(I18nProvider,{language,setLanguage(){}},h(Toolbar,{account:{id:1,role:'owner_admin'}})))
 assert.equal(view.div.querySelector('summary').textContent,label)
 await act(async()=>view.div.querySelectorAll('button')[0].click());assert.deepEqual(posts[0],{url:'/api/sandbox/location',p:{latitude:1.55,longitude:110.35,confirmed:true}})
 await act(async()=>view.div.querySelectorAll('button')[1].click());assert.ok(view.div.querySelector('input'));assert.equal(view.div.querySelectorAll('button')[2].disabled,true)
 assert.match(view.div.textContent,/RESET TEST/);await view.close()
 }
})
