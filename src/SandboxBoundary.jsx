import {useEffect,useState} from 'react'
import './Sandbox.css'
export const sandboxBuild=import.meta.env.VITE_KCS_SANDBOX==='1'
export default function SandboxBoundary({children}){
 const verify=sandboxBuild||window.location.port==='8443'
 const [ready,setReady]=useState(!verify),[error,setError]=useState(false),[blocked,setBlocked]=useState(false)
 useEffect(()=>{
  if(!sandboxBuild)return
  const guard=event=>{const link=event.target.closest?.('a[href]');if(!link)return;try{if(new URL(link.href,window.location.href).origin===window.location.origin)return}catch{}event.preventDefault();event.stopPropagation();setBlocked(true)}
  document.addEventListener('click',guard,true)
  return()=>document.removeEventListener('click',guard,true)
 },[])
 useEffect(()=>{
  if(!verify)return
  let active=true
  fetch('/api/environment',{cache:'no-store',signal:AbortSignal.timeout(10000)}).then(async r=>{
   const data=await r.json()
   if(!sandboxBuild||!r.ok||data.mode!=='sandbox'||data.origin!==window.location.origin)throw Error('Wrong environment')
   if(active)setReady(true)
  }).catch(()=>{if(active)setError(true)})
  return()=>{active=false}
 },[verify])
 if(!ready)return <div className="sandbox-loading" data-i18n-raw>{error?'测试环境验证失败，请联系管理员。 / Test environment verification failed. / Pengesahan sistem ujian gagal.':'正在检查测试环境… / Checking test environment… / Menyemak sistem ujian…'}{error&&<button onClick={()=>window.location.reload()}>重试 / Retry / Cuba lagi</button>}</div>
 return <>{sandboxBuild&&<div className="sandbox-banner" data-i18n-raw>TEST · 测试系统 · SISTEM UJIAN<br/><small>仅测试资料 / Test data only / Data ujian sahaja</small>{blocked&&<small role="status" style={{display:'block'}}>测试系统不拨号或打开外部链接 / External links and calls disabled / Pautan luar dan panggilan dimatikan</small>}</div>}{children}</>
}
