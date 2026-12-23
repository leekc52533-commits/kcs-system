import {useEffect,useRef,useState} from 'react'
import {useI18n} from './i18n.jsx'
import CenteredNotice from './CenteredNotice.jsx'
import {downloadAttachmentBlob,loadProtectedAttachment} from './protectedAttachments.js'
import './ProofViewer.css'

export default function AttachmentDownload({url,fileName,children,beforeDownload}){
 const{t}=useI18n(),[busy,setBusy]=useState(false),[error,setError]=useState(''),pending=useRef(null)
 useEffect(()=>()=>pending.current?.abort(),[])
 const download=async event=>{
  event.stopPropagation()
  if(pending.current)return
  const controller=new AbortController();pending.current=controller;setError('');setBusy(true)
  try{
   const target=beforeDownload?await beforeDownload(url):url
   if(!target||controller.signal.aborted)return
   const result=await loadProtectedAttachment(target,{signal:controller.signal,allowPdf:true,fileName})
   if(!controller.signal.aborted)downloadAttachmentBlob(result.blob,result.fileName)
  }catch(e){if(!controller.signal.aborted)setError(e instanceof TypeError?t('apiError.generic'):e.message)}
  finally{pending.current=null;if(!controller.signal.aborted)setBusy(false)}
 }
 return <><button type="button" className="proof-view-link" data-preview-safe disabled={busy} aria-busy={busy} onClick={download}>{busy?t('void.loading'):children}</button>{error&&<CenteredNotice>{error}</CenteredNotice>}</>
}
