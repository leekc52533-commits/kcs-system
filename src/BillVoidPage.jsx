import ProofViewer from './ProofViewer.jsx'
import {billExportFilename} from '../shared/billExportFilename.js'
import ApprovalCustomerLink from './ApprovalCustomerLink.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import CenteredNotice from './CenteredNotice.jsx'
import DataExportButton from './DataExportButton.jsx'
import {createPortal} from 'react-dom'
import {isNumericColumn} from './numericColumns.js'
import {formatWeight,formatUnitPrice} from '../shared/measurePrecision.js'
import BackButton from './BackButton.jsx'
import RecordActionIcon from './RecordActionIcon.jsx'
import {FilterHeader} from './ExpenseRecordsPage.jsx'
import ExpenseColumnOrder,{expenseColumnWords,normalizeExpenseOrder} from './ExpenseColumnOrder.jsx'
import TableBottomScroll from './TableBottomScroll.jsx'
import {useRef} from 'react'
import './ExpenseRecordsPage.css'
import {useCallback,useEffect,useState} from 'react'
import {useI18n} from './i18n.jsx'
import {apiRequest as api,isMobileSimulation} from './apiClient.js'
import ProofPhotoPicker from './ProofPhotoPicker.jsx'
import {proofData} from './paymentProofImage.js'
import './BillVoidPage.css'

const money=n=>`RM ${(Number(n)/100).toFixed(2)}`
export default function BillVoidPage({mobile=false,onBack}){
 const {t,language}=useI18n(),[showColumns,setShowColumns]=useState(false),[data,setData]=useState(null),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const [showRequest,setShowRequest]=useState(false),[billNumber,setBillNumber]=useState(''),[requestReason,setRequestReason]=useState('')
 const requestWords=language==='zh'?{number:'原单号',missing:'找不到此单号，或此单目前不能申请作废。',cancel:'取消'}:language==='ms'?{number:'Nombor bil asal',missing:'Bil tidak dijumpai atau tidak boleh dimohon pembatalan.',cancel:'Batal'}:{number:'Original bill number',missing:'Bill not found or unavailable for a void request.',cancel:'Cancel'}
 const requestFormRef=useRef(null)
 useEffect(()=>{
  if(!showRequest||busy)return
  let start=null
  const down=e=>{start={x:e.clientX,y:e.clientY}}
  const dismiss=e=>{
   if(!start||Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)return
   const target=e.target
   if(!(target instanceof Element)||requestFormRef.current?.contains(target)||target.closest('button,a,input,textarea,select,label,summary,[role="dialog"],[role="button"]')||window.getSelection()?.toString())return
   setShowRequest(false)
  }
  document.addEventListener('pointerdown',down)
  document.addEventListener('click',dismiss)
  return()=>{document.removeEventListener('pointerdown',down);document.removeEventListener('click',dismiss)}
 },[showRequest,busy])
 const [headerTarget,setHeaderTarget]=useState(null)
 useEffect(()=>{setHeaderTarget(mobile?null:document.getElementById('void-header-actions'))},[mobile])
 const load=useCallback(()=>api(`/api/bill-voids${mobile?'?scope=own':''}`).then(setData),[mobile])
 useEffect(()=>{load().catch(e=>setError(e.message))},[load])
 const run=async(fn)=>{setBusy(true);setError('');setNotice('');try{await fn();await load();setNotice(t('void.saved'))}catch(e){setError(e.message)}finally{setBusy(false)}}
 const items=(data?.items||[]).filter(b=>(mobile||b.requests.length>0)&&(filter==='all'||b.requests.some(r=>r.status===filter))&&[b.bill_number,b.customer_name_snapshot,b.branch_name_snapshot,b.branch_code_snapshot,b.driver_name_snapshot].some(s=>String(s||'').toLowerCase().includes(search.toLowerCase())))
 return <section className={mobile?"bill-void-page":"bill-void-page page purchase-archive expense-records bill-void-desktop"}>{!mobile&&headerTarget?createPortal(<><button data-preview-safe className="record-icon-button" title={t('void.refresh')} aria-label={t('void.refresh')} disabled={busy} onClick={()=>run(async()=>{})}><RecordActionIcon kind="refresh"/></button>{!mobile&&<button className="record-icon-button" title={(expenseColumnWords[language]||expenseColumnWords.en).title} aria-label={(expenseColumnWords[language]||expenseColumnWords.en).title} onClick={()=>setShowColumns(true)}><RecordActionIcon kind="columns"/></button>}</>,headerTarget):<div className={mobile?"bill-void-toolbar":"expense-toolbar expense-icon-toolbar"}>{onBack&&(mobile?<button data-preview-safe onClick={onBack}>←</button>:<BackButton iconOnly onClick={onBack}/>)}{mobile&&<h1>{t('void.title')}</h1>}<button data-preview-safe className="record-icon-button" title={t('void.refresh')} aria-label={t('void.refresh')} disabled={busy} onClick={()=>run(async()=>{})}><RecordActionIcon kind="refresh"/></button>{!mobile&&<button className="record-icon-button" title={(expenseColumnWords[language]||expenseColumnWords.en).title} aria-label={(expenseColumnWords[language]||expenseColumnWords.en).title} onClick={()=>setShowColumns(true)}><RecordActionIcon kind="columns"/></button>}</div>}{mobile?<><p>{t('void.help')}</p><label>{t('void.search')}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t('void.filter')}<select value={filter} onChange={e=>setFilter(e.target.value)}>{['all','pending','approved','rejected'].map(s=><option key={s} value={s}>{t('void.'+s)}</option>)}</select></label></>:<><div><button className="void-request-action" onClick={()=>setShowRequest(true)}>{t('void.request')}</button></div>{showRequest&&<form ref={requestFormRef} className="void-request-form" onSubmit={e=>{e.preventDefault();const bill=data?.items.find(b=>b.bill_number.toLowerCase()===billNumber.trim().toLowerCase());if(!bill?.canRequest){setError(requestWords.missing);return}run(async()=>{await api(`/api/bill-voids/${bill.id}/request`,{method:'POST',body:JSON.stringify({reason:requestReason})});setShowRequest(false);setBillNumber('');setRequestReason('')})}}><label>{requestWords.number}<input required value={billNumber} onChange={e=>setBillNumber(e.target.value)} disabled={busy}/></label><label>{t('void.reason')}<textarea required maxLength={2000} value={requestReason} onChange={e=>setRequestReason(e.target.value)} disabled={busy}/></label><button className="void-request-action" disabled={busy||!billNumber.trim()||!requestReason.trim()}>{language==='zh'?'提交':language==='ms'?'Hantar':'Submit'}</button><button type="button" disabled={busy} onClick={()=>setShowRequest(false)}>{requestWords.cancel}</button></form>}</>}{error&&<CenteredNotice>{error}</CenteredNotice>}{notice&&<p role="status">{notice}</p>}{!data&&!error&&<p>{t('void.loading')}</p>}{mobile&&data&&!items.length&&<p>{t('void.empty')}</p>}{mobile?items.map(b=><BillCard key={b.id} bill={b} canReview={false} run={run} busy={busy}/>):<VoidArchive showOrder={showColumns} onCloseOrder={()=>setShowColumns(false)} items={items} canReview={false} run={run} busy={busy}/>}</section>
}
function BillCard({bill:b,canReview,run,busy}){
 const {t}=useI18n(),[reason,setReason]=useState(''),[note,setNote]=useState(''),[reissue,setReissue]=useState(false)
 const latest=b.requests[0]
 return <article className="bill-void-card"><h2 data-i18n-raw>{b.bill_number}</h2><p data-i18n-raw>{formatDateDisplay(b.service_date)} · {b.customer_name_snapshot} · {b.branch_code_snapshot} — {b.branch_name_snapshot}</p><p data-i18n-raw>{b.driver_name_snapshot} · {b.registration_number_snapshot||b.vehicle_code_snapshot}</p><strong>{money(b.total_cents)} · {t('void.'+b.payment_method)} · {t('void.'+b.status)}</strong><details><summary>{t('void.items')}</summary>{b.items.map((i,n)=><p key={n} data-i18n-raw>{i.product_name_snapshot} · {i.quantity} {i.unit_snapshot} · {money(i.line_total_cents)}</p>)}</details>{b.proofId&&<ProofViewer url={`/api/purchase-payment-proofs/${b.proofId}/photo`}>{t('void.proof')}</ProofViewer>}
 {b.requests.map(r=><div className="bill-void-history" key={r.id}><b>{t('void.'+r.status)}</b>{r.documentNumber&&<p data-i18n-raw>{r.documentNumber}</p>}<p data-i18n-raw>{r.requested_name} · {formatDateDisplay(r.requested_at)}</p><p>{r.reason}</p>{r.reviewed_at&&<p data-i18n-raw>{r.reviewed_name} · {formatDateDisplay(r.reviewed_at)}</p>}{r.review_note&&<p>{r.review_note}</p>}{r.status==='approved'&&<p>{t(r.reversal_transaction_id?'void.reversed':'void.noDeduction')}</p>}{r.replacement_bill_id&&<p>{t('void.replacementLinked',{id:r.replacement_bill_id})}</p>}</div>)}
 {b.canRequest&&<form onSubmit={e=>{e.preventDefault();run(async()=>{await api(`/api/bill-voids/${b.id}/request`,{method:'POST',body:JSON.stringify({reason})});setReason('')})}}><label>{t('void.reason')}<textarea required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy||!reason.trim()}>{t('void.request')}</button></form>}
 {canReview&&latest?.status==='pending'&&<div><label>{t('void.reviewNote')}<textarea maxLength={2000} value={note} onChange={e=>setNote(e.target.value)}/></label><div className="bill-void-toolbar"><button disabled={busy} onClick={()=>{if(window.confirm(t('void.confirm',{number:b.bill_number,amount:money(b.total_cents)})))run(()=>api(`/api/bill-voids/${latest.id}/approve`,{method:'POST',body:JSON.stringify({note})}))}}>{t('void.approve')}</button><button disabled={busy||!note.trim()} onClick={()=>run(()=>api(`/api/bill-voids/${latest.id}/reject`,{method:'POST',body:JSON.stringify({note})}))}>{t('void.reject')}</button></div></div>}
 {(b.canReissue||reissue||b.canViewReplacement)&&<><button disabled={busy} onClick={()=>setReissue(!reissue)}>{t(b.canViewReplacement?'void.viewReplacement':'void.reissue')}</button>{reissue&&<ReplacementForm billId={b.id} onDone={()=>run(async()=>{})}/>}</>}
 </article>
}
export function ReplacementForm({billId,onDone}){
 const {t}=useI18n(),[data,setData]=useState(null),[items,setItems]=useState([{productId:'',quantity:'',unitPrice:''}]),[weightMethod,setWeight]=useState('on_site'),[printChoice,setPrint]=useState('no_print'),[photo,setPhoto]=useState(null),[processing,setProcessing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{api(`/api/bill-voids/${billId}/replacement`).then(setData).catch(e=>setError(e.message))},[billId])
 const submit=async e=>{e.preventDefault();if(data?.readOnly)return;setBusy(true);setError('');try{const bill=data.bill||await api(`/api/bill-voids/${billId}/replacement`,{method:'POST',body:JSON.stringify({items,weightMethod,printChoice})});setData(d=>({...d,bill}));if(bill.paymentMethod==='Cash'&&!bill.paymentProofUploaded){await api(`/api/bill-voids/${billId}/replacement-proof`,{method:'POST',body:JSON.stringify({photo:await proofData(photo)})});setData(d=>({...d,bill:{...bill,paymentProofUploaded:true}}));setPhoto(null)}await onDone()}catch(e){setError(e.message)}finally{setBusy(false)}}
 const needsProof=data&&!data.readOnly&&(data.bill?data.bill.paymentMethod==='Cash'&&!data.bill.paymentProofUploaded:data.stop.paymentMethod==='Cash')
 return <form onSubmit={submit}>{error&&<CenteredNotice>{error}</CenteredNotice>}{data&&<>{!data.readOnly&&<p>{t('void.reissueHelp')}</p>}{data.bill?<><div className="purchase-receipt"><h2>LEE SAI KER ENTERPRISE</h2><p data-i18n-raw>{data.bill.billNumber} · {formatDateDisplay(data.bill.serviceDate)}</p><p data-i18n-raw>{data.bill.branchName} · {data.bill.registrationNumber||data.bill.vehicleCode}</p>{data.bill.items.map((i,n)=><p key={n} data-i18n-raw>{i.quantity} {i.unit} · {i.shortForm||i.productName} · {money(i.lineTotalCents)}</p>)}<b>{t('void.total')}: {money(data.bill.totalCents)}</b><p>{t('void.'+data.bill.paymentMethod)}</p></div><button type="button" disabled={isMobileSimulation()} onClick={e=>{document.querySelectorAll('.purchase-receipt').forEach(n=>n.classList.toggle('void-print-selected',n===e.currentTarget.previousElementSibling));document.body.classList.add('void-printing');try{window.print()}finally{document.body.classList.remove('void-printing')}}}>{t('void.print')}</button></>:<><label>{t('void.weight')}<select value={weightMethod} onChange={e=>setWeight(e.target.value)}>{['on_site','factory','estimated'].map(s=><option key={s} value={s}>{t('void.'+s)}</option>)}</select></label><label>{t('void.print')}<select value={printChoice} onChange={e=>setPrint(e.target.value)}>{['print','no_print'].map(s=><option key={s} value={s}>{t('void.'+s)}</option>)}</select></label>{items.map((item,index)=><div className="bill-void-item" key={index}><label>{t('void.product')}<select required value={item.productId} onChange={e=>setItems(a=>a.map((x,n)=>n===index?{...x,productId:e.target.value,unitPrice:data.temporary?'':formatUnitPrice(data.products.find(p=>String(p.productId)===e.target.value)?.currentPrice||0)}:x))}><option value="">{t('void.select')}</option>{data.products.map(p=><option key={p.productId} value={p.productId}>{p.fullName}{!data.temporary&&` · RM ${formatUnitPrice(p.currentPrice)} / ${p.unit}`} </option>)}</select></label><label>{t('void.quantity')}<input required type="number" min="0.01" max="1000000" step="0.01" value={item.quantity} onBlur={()=>setItems(a=>a.map((x,n)=>n===index&&x.quantity!==''?{...x,quantity:formatWeight(x.quantity)}:x))} onChange={e=>setItems(a=>a.map((x,n)=>n===index?{...x,quantity:e.target.value}:x))}/></label>{data.temporary&&<label>{t('intake.price')}<input required type="number" min="0.001" max="99999.999" step="0.001" value={item.unitPrice} onChange={e=>setItems(a=>a.map((x,n)=>n===index?{...x,unitPrice:e.target.value}:x))} onBlur={()=>setItems(a=>a.map((x,n)=>n===index&&x.unitPrice!==''?{...x,unitPrice:formatUnitPrice(x.unitPrice)}:x))}/></label>}{items.length>1&&<button type="button" onClick={()=>setItems(a=>a.filter((_,n)=>n!==index))}>{t('void.remove')}</button>}</div>)}<button type="button" disabled={items.length>=20} onClick={()=>setItems(a=>[...a,{productId:'',quantity:'',unitPrice:''}])}>{t('void.addItem')}</button><p>{t('void.total')}: {money(items.reduce((sum,i)=>sum+Math.round(Math.round(Number(i.quantity||0)*100)*Math.round(Number((data.temporary?i.unitPrice:data.products.find(p=>String(p.productId)===String(i.productId))?.currentPrice)||0)*1000)/1000),0))}</p></>}{needsProof&&<><p>{t('void.newProof')}</p><ProofPhotoPicker value={photo} onChange={setPhoto} onBusyChange={setProcessing} disabled={busy}/></>}{!data.readOnly&&(!data.bill||needsProof)&&<button disabled={busy||processing||needsProof&&!photo}>{t(data.bill?'void.saveProof':'void.createNew')}</button>}{data.bill&&!data.readOnly&&!needsProof&&<p>{t('void.saved')}</p>}</>}</form>
}

const voidKeys=['billNumber','voidNumber','date','time','employee','customer','branch','vehicle','amount','status']
const voidLabels={
 en:['Purchase No.','Void No.','Request Date','Time','Employee','Customer','Branch','Vehicle','Amount','Status'],
 ms:['No. belian','No. pembatalan','Tarikh permohonan','Masa','Pekerja','Pelanggan','Cawangan','Kenderaan','Amaun','Status'],
 zh:['原单号','作废单号','申请日期','时间','员工','客户','分店','车牌','金额','状态']
}
function VoidArchive({items,canReview,run,busy,showOrder,onCloseOrder}){
 const {t,language}=useI18n(),lang=voidLabels[language]?language:'en',w=expenseColumnWords[lang],ref=useRef(null)
 const storageKey='kcs.void-column-order.v1'
 const [order,setOrder]=useState(()=>{try{return normalizeExpenseOrder(JSON.parse(localStorage.getItem(storageKey)),voidKeys)}catch{return voidKeys}})
 const [expanded,setExpanded]=useState(null),[open,setOpen]=useState(null),[filters,setFilters]=useState({}),[sort,setSort]=useState({})
 const rows=items.map(b=>{
  const r=b.requests[0],d=r?.requested_at?new Date(r.requested_at):null,valid=d&&!Number.isNaN(d.getTime())
  const parts=valid?Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuching',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(p=>[p.type,p.value])):{}
  return {id:b.id,bill:b,billNumber:b.bill_number||'',voidNumber:r?.documentNumber||'',date:valid?parts.year+'-'+parts.month+'-'+parts.day:'',time:valid?parts.hour+':'+parts.minute+':'+parts.second:'',employee:r?.requested_name||b.driver_name_snapshot||'',customer:b.customer_name_snapshot||'',branch:b.branch_name_snapshot||'',vehicle:b.registration_number_snapshot||b.vehicle_code_snapshot||'',amount:Number(b.total_cents||0),status:r?.status||b.status}
 })
 const display=(k,v)=>v===''||v==null?t('sales.blank'):k==='amount'?money(v):k==='status'?t('void.'+v):k==='date'?v.slice(8)+'/'+v.slice(5,7)+'/'+v.slice(0,4):v
 const visible=rows.filter(r=>Object.entries(filters).every(([k,selected])=>selected==null||selected.includes(String(r[k]??''))))
 if(sort.key)visible.sort((a,b)=>{const k=sort.key,result=k==='amount'?a[k]-b[k]:String(a[k]).localeCompare(String(b[k]),undefined,{numeric:true,sensitivity:'base'});return sort.direction==='desc'?-result:result})
 return <><DataExportButton fileName={range=>billExportFilename('void',range)} dateKey="date" name={t('void.title')} rows={visible} columns={order.map(k=>({key:k,label:voidLabels[lang][voidKeys.indexOf(k)],value:r=>display(k,r[k])}))}/>
 {showOrder&&<ExpenseColumnOrder storageKey={storageKey} order={order} columns={voidKeys.map((k,i)=>[k,voidLabels[lang][i]])} w={w} onSave={setOrder} onClose={onCloseOrder}/>}
 <div className="archive-table" ref={ref}><table><thead><tr>{order.map(k=><FilterHeader numeric={isNumericColumn(k)} key={k} label={voidLabels[lang][voidKeys.indexOf(k)]} open={open===k} onOpen={()=>setOpen(k)} onClose={()=>setOpen(null)} value={filters[k]??null} options={[...new Set(rows.map(r=>String(r[k]??'')))].sort((a,b)=>k==='date'?(a===''?(b===''?0:1):b===''?-1:b.localeCompare(a)):0).map(v=>({value:v,label:display(k,v)}))} onChange={v=>setFilters({...filters,[k]:v})} sortDirection={sort.key===k?sort.direction:null} onSort={direction=>setSort(direction?{key:k,direction}:{})}/>)}</tr></thead><tbody>{visible.map(r=><VoidRow key={r.id} row={r} order={order} display={display} expanded={expanded===r.id} onToggle={()=>setExpanded(expanded===r.id?null:r.id)} canReview={canReview} run={run} busy={busy}/>)}</tbody></table>{!visible.length&&<p className="archive-empty">{t('void.empty')}</p>}</div><TableBottomScroll scrollRef={ref}/></>
}
function VoidRow({row:r,order,display,expanded,onToggle,canReview,run,busy}){
 return <><tr>{order.map(k=><td data-numeric={isNumericColumn(k) || undefined} key={k} data-i18n-raw>{k==='billNumber'?<button className="bill-number" aria-expanded={expanded} onClick={onToggle}>{r[k]}</button>:['customer','branch'].includes(k)?<ApprovalCustomerLink branchCode={r.bill.branch_code_snapshot} disabled={busy}>{display(k,r[k])}</ApprovalCustomerLink>:display(k,r[k])}</td>)}</tr>{expanded&&<tr className="bill-detail"><td colSpan={order.length}><BillCard bill={r.bill} canReview={canReview} run={run} busy={busy}/></td></tr>}</>
}
