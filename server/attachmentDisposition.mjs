// Keep original Unicode filenames without putting non-ASCII/control bytes into HTTP headers.
export function attachmentDisposition(name,download=false){
 const clean=String(name||'attachment').replace(/[\p{Cc}/\\]/gu,'_')
 const ascii=clean.replace(/[^\x20-\x7e]|[";]/g,'_')||'attachment'
 const encoded=encodeURIComponent(clean).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase())
 return`${download?'attachment':'inline'}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}
