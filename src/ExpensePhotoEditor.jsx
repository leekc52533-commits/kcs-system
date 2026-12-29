import {useCallback,useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {apiRequest} from './apiClient.js'
import {useI18n,useUi} from './i18n.jsx'
import CenteredNotice,{showCenteredNotice} from './CenteredNotice.jsx'
import ProofPhotoPicker from './ProofPhotoPicker.jsx'
import ProofViewer from './ProofViewer.jsx'
import {proofData} from './paymentProofImage.js'
import {adminDocumentCorrectionWords} from '../shared/adminDocumentCorrectionWords.js'
import {formatDateDisplay} from './dateDisplay.js'
import './AdminDocumentCorrection.css'

import {expensePhotoWords} from '../shared/expensePhotoWords.js'

const slots=[['proof','Expense receipt','hasReceipt','receiptUrl'],['paymentProof','Payment proof','hasPaymentProof','paymentProofUrl']]

export default function ExpensePhotoEditor({item,onClose,onSaved}){
 const {language}=useI18n(),ui=useUi(),w=expensePhotoWords[language]||expensePhotoWords.en,common=adminDocumentCorrectionWords[language]||adminDocumentCorrectionWords.en
 const [data,setData]=useState(null),[changes,setChanges]=useState({}),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[processing,setProcessing]=useState({}),[error,setError]=useState(null),[loading,setLoading]=useState(true)
 const panel=useRef(null),pointer=useRef(null),submission=useRef(null),generation=useRef(0),mounted=useRef(true)
 const endpoint=`/api/expenses/${encodeURIComponent(item.recordKey)}/photos`,photoBusy=Object.values(processing).some(Boolean),blocked=busy||photoBusy
 const dirty=Object.keys(changes).length>0||Boolean(reason)||confirmed
 const load=useCallback(async()=>{
  const ticket=++generation.current;setLoading(true);setError(null)
  try{const result=await apiRequest(endpoint);if(!mounted.current||ticket!==generation.current)return;setData(result);setChanges({});setReason('');setConfirmed(false);submission.current=null}catch(e){if(mounted.current&&ticket===generation.current)setError(e)}finally{if(mounted.current&&ticket===generation.current)setLoading(false)}
 },[endpoint])
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false}},[load])
 useEffect(()=>{const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow='hidden';panel.current?.querySelector('button')?.focus();return()=>{document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus()}},[])
 useEffect(()=>{const warn=e=>{if(dirty){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 const close=()=>{if(blocked)return;if(dirty&&!window.confirm(common.discard))return;onClose()}
 const update=(slot,value)=>{setChanges(current=>({...current,[slot]:value}));setConfirmed(false)}
 const restore=slot=>{setChanges(current=>{const next={...current};delete next[slot];return next});setConfirmed(false)}
 const hasPhoto=data&&slots.some(([slot,,flag])=>Object.hasOwn(changes,slot)?Boolean(changes[slot]):Boolean(data.record[flag]))
 const save=async event=>{
  event.preventDefault();if(blocked||loading||!data||data.pendingRequestId)return
  if(!hasPhoto){setError({message:w.help});return}
  if(!Object.keys(changes).length){setError({message:common.noChanges});return}
  if(!reason.trim()||reason.trim().length>500||!confirmed){setError({message:common.review});return}
  setBusy(true);setError(null)
  try{
   const photos=Object.fromEntries(await Promise.all(Object.entries(changes).map(async([slot,value])=>[slot,value?await proofData(value):null])))
   const body={changes:photos,reason:reason.trim(),confirmed:true,revision:data.revision},serialized=JSON.stringify(body)
   if(submission.current?.serialized!==serialized)submission.current={serialized,key:crypto.randomUUID()}
   await apiRequest(endpoint,{method:'POST',body:JSON.stringify({...body,requestKey:submission.current.key})})
  }catch(e){setError(e);setBusy(false);return}
  setBusy(false);showCenteredNotice(w.success);onSaved?.();onClose()
 }
 const keyDown=event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close()}
  if(event.key==='Tab'){const controls=[...panel.current.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),summary')].filter(node=>node.getClientRects().length),first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}}
 }
 return createPortal(<div className="admin-correction-overlay" onPointerDown={event=>{pointer.current=event.target===event.currentTarget?{x:event.clientX,y:event.clientY}:null}} onPointerCancel={()=>{pointer.current=null}} onClick={event=>{if(event.target===event.currentTarget&&pointer.current&&Math.hypot(event.clientX-pointer.current.x,event.clientY-pointer.current.y)<5)close();pointer.current=null}}>
  <form ref={panel} className="admin-correction-dialog" role="dialog" aria-modal="true" aria-label={w.title} noValidate onSubmit={save} onKeyDown={keyDown}>
   <header><h2>{w.title} · <span data-i18n-raw>{item.documentNumber||item.expenseNumber||item.recordKey}</span></h2><button type="button" aria-label={common.close} disabled={blocked} onClick={close}>×</button></header>
   {error&&<CenteredNotice>{error.message||common.retry}</CenteredNotice>}
   {loading?<p role="status">{common.loading}</p>:<button type="button" disabled={blocked} onClick={()=>{if(!dirty||window.confirm(common.reloadConfirm))void load()}}>{common.reload}</button>}
   {data&&!loading&&<><p>{w.help}</p>{data.pendingRequestId&&<p>{common.pending}</p>}
    <fieldset disabled={busy||Boolean(data.pendingRequestId)}><div className="admin-correction-grid">{slots.map(([slot,label,flag,url])=><section key={slot} data-expense-photo={slot} aria-label={ui(label)}>
     <h3>{ui(label)}</h3>
     {data.record[flag]&&<><ProofViewer url={`${data.record[url]}?revision=${data.revision}`}>{ui(slot==='proof'?'View receipt':'View payment proof')}</ProofViewer><p>{Object.hasOwn(changes,slot)?changes[slot]?null:w.removed:w.retained}</p></>}
     <ProofPhotoPicker value={changes[slot]||null} disabled={busy||Boolean(data.pendingRequestId)||Boolean(processing[slot==='proof'?'paymentProof':'proof'])} onBusyChange={value=>setProcessing(current=>current[slot]===value?current:{...current,[slot]:value})} onChange={value=>{if(!value&&!data.record[flag])restore(slot);else update(slot,value)}}/>
     {data.record[flag]&&!Object.hasOwn(changes,slot)&&<button type="button" disabled={blocked} onClick={()=>update(slot,null)}>{w.remove}</button>}
     {Object.hasOwn(changes,slot)&&<button type="button" disabled={blocked} onClick={()=>restore(slot)}>{data.record[flag]?w.restore:ui('Cancel')}</button>}
    </section>)}</div>
    <label>{common.reason}<textarea maxLength={500} value={reason} onChange={event=>{setReason(event.target.value);setConfirmed(false)}}/></label>
    <label className="admin-correction-check"><input type="checkbox" checked={confirmed} onChange={event=>setConfirmed(event.target.checked)}/>{common.confirm}</label></fieldset>
    <section className="admin-correction-history"><h3>{w.history}</h3>{!data.history.length&&<p>{common.emptyHistory}</p>}{data.history.map(row=><article key={row.id}><p data-i18n-raw>{row.reason}</p><small data-i18n-raw>{row.actorName} · {formatDateDisplay(new Date(row.createdAt).toLocaleDateString('en-CA',{timeZone:'Asia/Kuching'}))} {new Date(row.createdAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuching'})}</small>{row.slots.map(slot=><div key={slot}><b>{ui(slot==='proof'?'Expense receipt':'Payment proof')}</b>{['before','after'].map(side=><p key={side}>{common[side]}: {row[side][slot]?<ProofViewer url={row[side][slot]}>{w.view}</ProofViewer>:ui('Missing')}</p>)}</div>)}</article>)}</section>
   </>}
   <footer><button type="button" disabled={blocked} onClick={close}>{common.close}</button><button type="submit" disabled={blocked||loading||!data||!hasPhoto||!Object.keys(changes).length||!reason.trim()||!confirmed||Boolean(data?.pendingRequestId)}>{busy?common.saving:common.save}</button></footer>
  </form>
 </div>,document.body)
}
