import {apiErrorMessage,isMobileSimulation,previewReadPath} from './apiClient.js'

const imageTypes=new Set(['image/png','image/jpeg','image/webp'])
export function attachmentFilename(disposition,fallback='attachment'){
 let name=''
 const encoded=disposition?.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)
 if(encoded){try{name=decodeURIComponent(encoded[1].trim())}catch{}}
 if(!name)name=disposition?.match(/filename\s*=\s*"([^"]*)"/i)?.[1]||disposition?.match(/filename\s*=\s*([^;]+)/i)?.[1]||fallback
 return String(name).replace(/[\p{Cc}/\\:*?"<>|]/gu,'_').trim().replace(/^\.+/,'')||'attachment'
}

// Protected files are read using the current app session, never by navigating to an API URL.
export async function loadProtectedAttachment(url,{signal,allowPdf=false,fileName}={}){
 if(isMobileSimulation())throw Error(apiErrorMessage({errorCode:'PERMISSION_DENIED'}))
 const target=new URL(previewReadPath(url),window.location.origin)
 if(target.origin!==window.location.origin||target.username||target.password)throw Error(apiErrorMessage({errorCode:'PERMISSION_DENIED'}))
 const response=await fetch(target.pathname+target.search,{credentials:'same-origin',cache:'no-store',redirect:'error',signal})
 if(!response.ok){
  const payload=await response.json().catch(()=>({}))
  throw Error(apiErrorMessage(response.status===401?{errorCode:'AUTH_REQUIRED'}:payload))
 }
 const blob=await response.blob()
 if(!imageTypes.has(blob.type)&&!(allowPdf&&blob.type==='application/pdf'))throw Error(apiErrorMessage({errorCode:'INVALID_FILE'}))
 const ext=blob.type==='application/pdf'?'pdf':blob.type==='image/jpeg'?'jpg':blob.type.split('/')[1]
 return{blob,fileName:attachmentFilename(response.headers?.get('Content-Disposition'),fileName||`attachment.${ext}`)}
}

export function downloadAttachmentBlob(blob,fileName){
 const url=URL.createObjectURL(blob),link=document.createElement('a')
 link.href=url;link.download=fileName;document.body.appendChild(link)
 try{link.click()}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
