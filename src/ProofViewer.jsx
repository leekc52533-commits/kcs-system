import CenteredNotice from './CenteredNotice.jsx'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {useI18n} from './i18n.jsx'
import {isMobileSimulation} from './apiClient.js'
import {loadProtectedAttachment} from './protectedAttachments.js'
import './ProofViewer.css'

export default function ProofViewer({url,children,label=children,allowPdf=false,fileName}){
 const [open,setOpen]=useState(false)
 return <><button type="button" className="proof-view-link" data-preview-safe title={typeof label==='string'?label:undefined} onClick={e=>{e.stopPropagation();setOpen(true)}}>{children}</button>{open&&createPortal(<ProofDialog url={url} label={label} allowPdf={allowPdf} fileName={fileName} close={()=>setOpen(false)}/>,document.body)}</>
}
function ProofDialog({url,label,allowPdf,fileName,close}){
 const {t,language}=useI18n(),ref=useRef(null),[file,setFile]=useState(null),[error,setError]=useState('')
 const words=({en:{download:'Download PDF',hint:'If the PDF is not displayed, download it to view.'},ms:{download:'Muat turun PDF',hint:'Jika PDF tidak dipaparkan, muat turun untuk melihatnya.'},zh:{download:'下载 PDF',hint:'如果 PDF 没有显示，请下载后查看。'}})[language]||{download:'Download PDF',hint:'If the PDF is not displayed, download it to view.'}
 useEffect(()=>{ref.current.showModal?.()},[])
 useEffect(()=>{
  const controller=new AbortController();let objectUrl='',active=true
  setFile(null);setError('')
  async function load(){
   try{
    if(isMobileSimulation()){
     if(!String(url).startsWith('data:image/svg+xml;charset=utf-8,'))throw new Error(t('apiError.invalid_file'))
     setFile({src:url,type:'image/svg+xml'});return
    }
    const result=await loadProtectedAttachment(url,{signal:controller.signal,allowPdf,fileName})
    if(!active)return
    objectUrl=URL.createObjectURL(result.blob);setFile({src:objectUrl,type:result.blob.type,name:result.fileName})
   }catch(e){if(active&&e.name!=='AbortError')setError(e instanceof TypeError?t('apiError.generic'):e.message)}
  }
  void load()
  return()=>{active=false;controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
 },[url,t,allowPdf,fileName])
 return <dialog ref={ref} className="proof-view-dialog" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}}>
 <header><strong>{label}</strong><button type="button" data-preview-safe title={t('common.back')} aria-label={t('common.back')} onClick={e=>{e.stopPropagation();close()}}>×</button></header>
 {error?<CenteredNotice>{error}</CenteredNotice>:file?file.type==='application/pdf'?<><p>{words.hint} <a href={file.src} download={file.name} data-preview-safe>{words.download}</a></p><object className="proof-view-pdf" data={file.src} type="application/pdf" aria-label={typeof label==='string'?label:'PDF'}><p>{words.hint}</p></object></>:<img src={file.src} alt={typeof label==='string'?label:''}/>:<p role="status">{t('void.loading')}</p>}
 </dialog>
}
