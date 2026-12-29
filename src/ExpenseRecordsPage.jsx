import ExpensePhotoEditor from './ExpensePhotoEditor.jsx'
import {expensePhotoWords} from '../shared/expensePhotoWords.js'
import ExpensePhotoFields from './ExpensePhotoFields.jsx'
import {adminDocumentCorrectionWords} from '../shared/adminDocumentCorrectionWords.js'
import AdminDocumentCorrection,{AdminDocumentCorrectionButton} from './AdminDocumentCorrection.jsx'
import ArchivePager from './ArchivePager.jsx'
import ExportDateDialog,{downloadArchive} from './ExportDateDialog.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import DateInput from './DateInput.jsx'
import CenteredNotice from './CenteredNotice.jsx'
import {isNumericColumn} from './numericColumns.js'
import RecordActionIcon from './RecordActionIcon.jsx'
import ExpenseColumnOrder,{expenseColumnWords,readExpenseOrder} from './ExpenseColumnOrder.jsx'
import ExpenseCorrection from './ExpenseCorrection.jsx'
import ExpenseCorrectionCenter,{expenseNumber} from './ExpenseCorrectionCenter.jsx'
import {createPortal} from 'react-dom'
import TableBottomScroll from './TableBottomScroll.jsx'
import ExpenseDetailFields,{emptyExpenseDetails,ExpenseMerchantFields} from './ExpenseDetailFields.jsx'
import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {apiRequest as api} from './apiClient.js'
import {proofData} from './paymentProofImage.js'
import ProofViewer from './ProofViewer.jsx'
import {useUi,useI18n} from './i18n.jsx'
import './ExpenseRecordsPage.css'

const categories=['Fuel','Services','Repair','Spare Parts','Road Tax','Puspakom','Insurance','Other']
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kuching',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const money=cents=>`RM ${(Number(cents||0)/100).toFixed(2)}`
const displayDate=value=>{const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value||''));return match?`${match[3]}/${match[2]}/${match[1]}`:String(value||'')}
const displayDateTime=value=>{const date=displayDate(value),time=String(value||'').match(/T(\d{2}:\d{2})/)?.[1];return time?`${date} ${time}`:date}
const columns=[['expenseNumber','Expense No.'],['serviceDateLabel','Date'],['expenseTypeLabel','Type'],['employeeName','Employee / Admin'],['category','Category'],['description','Description'],['amountLabel','Amount'],['correctionStatus','Correction history'],['paymentMethod','Payment Method'],['referenceNumber','Invoice / Reference Number'],['vehiclePlate','Vehicle'],['odometerKm','Odometer (km)'],['companyName','Company Name'],['tinNumber','TIN Number'],['remarks','Remarks'],['createdBy','Entered By'],['createdAtLabel','Entered Time'],['receiptLabel','Receipt'],['paymentProofLabel','Payment proof']]

export default function ExpenseRecordsPage({onBack}){
  const {language}=useI18n(),w=expenseColumnWords[language]||expenseColumnWords.en,aw=adminDocumentCorrectionWords[language]||adminDocumentCorrectionWords.en
  const [columnOrder,setColumnOrder]=useState(()=>readExpenseOrder(columns.map(c=>c[0]))),[showColumns,setShowColumns]=useState(false),[historyItem,setHistoryItem]=useState(null)
  const [correction,setCorrection]=useState(false),[showExport,setShowExport]=useState(false),[adminCorrection,setAdminCorrection]=useState(null),[photoEditor,setPhotoEditor]=useState(null)
  const ui=useUi(),tableRef=useRef(null),[openFilter,setOpenFilter]=useState(null)
  const[filters,setFilters]=useState({from:'',to:'',search:'',expenseType:'',category:'',employeeId:''}),[columnFilters,setColumnFilters]=useState({}),[sort,setSort]=useState({}),[data,setData]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[loading,setLoading]=useState(false),[showForm,setShowForm]=useState(false),[busy,setBusy]=useState(false)
  const [exportTarget,setExportTarget]=useState(null)
  useEffect(()=>{setExportTarget(document.getElementById('expense-header-export'))},[])
  const query=useMemo(()=>new URLSearchParams(Object.entries({...filters,columns:JSON.stringify(columnFilters),sortKey:sort.key,sortDirection:sort.direction}).filter(([,value])=>value)).toString(),[filters,columnFilters,sort])
  const requestId=useRef(0)
  const load=useCallback(async()=>{const id=++requestId.current;setLoading(true);setError('');try{const result=await api(`/api/expenses?${query}`);if(id===requestId.current)setData(result)}catch(item){if(id===requestId.current)setError(item.message)}finally{if(id===requestId.current)setLoading(false)}},[query])
  useEffect(()=>{load();return()=>{requestId.current++}},[load])

  const rows=useMemo(()=>(data?.items||[]).map(item=>({...item,serviceDateLabel:displayDate(item.serviceDate),expenseTypeLabel:item.expenseType==='admin'?'Admin Expense':'Employee Expense',amountLabel:money(item.amountCents),createdAtLabel:displayDateTime(item.createdAt),expenseNumber:item.documentNumber||expenseNumber(item.recordKey),correctionStatus:(item.totalCorrectionCount??item.correctionCount)>0?'Corrected':'Unchanged',receiptLabel:(item.hasReceipt??item.hasProof)?'Uploaded':'Missing',paymentProofLabel:item.hasPaymentProof?'Uploaded':'Missing'})),[data])
  const orderedColumns=columnOrder.map(key=>columns.find(c=>c[0]===key)).filter(Boolean)
  const columnLabel=(key,label)=>key==='expenseNumber'?w.number:key==='correctionStatus'?w.history:ui(label)
  const displayed=rows
  const save=async form=>{setBusy(true);setError('');setMessage('');try{const description=form.category==='Other'?form.otherDescription.trim():form.category;await api('/api/expenses',{method:'POST',body:JSON.stringify({...form,description:description||'Other',proof:form.proof?await proofData(form.proof):null,paymentProof:form.paymentProof?await proofData(form.paymentProof):null})});setShowForm(false);setMessage('✓ Expense and photos saved.');await load()}catch(item){setError(item.status===413?'The photo upload is too large. Retake the photos.':item.message)}finally{setBusy(false)}}
  return <div className="page purchase-archive expense-records unified-expenses">
    <div className="expense-toolbar expense-icon-toolbar"><button type="button" title={ui("Record Expense")} aria-label={ui("Record Expense")} className={'expense-record-action'+(showForm?' active':'')} onClick={()=>{setOpenFilter(null);setShowForm(true)}}>{ui("Record Expense")}</button>
      {exportTarget&&data?.canCorrect&&createPortal(<ExpenseCorrectionCenter.Entry iconOnly onClick={()=>setCorrection(true)}/>,exportTarget)}
      {exportTarget&&createPortal(<button type="button" title={ui("Download Excel with Receipts")} aria-label={ui("Download Excel with Receipts")} aria-haspopup="dialog" aria-expanded={showExport} onClick={()=>{setOpenFilter(null);setShowExport(true)}}><ExpenseExportIcon/></button>,exportTarget)}
      {exportTarget&&createPortal(<button type="button" title={w.title} aria-label={w.title} onClick={()=>{setOpenFilter(null);setShowColumns(true)}}><RecordActionIcon kind="columns"/></button>,exportTarget)}
    </div>
    {showColumns&&<ExpenseColumnOrder order={columnOrder} columns={columns.map(([k,l])=>[k,columnLabel(k,l)])} w={w} onSave={setColumnOrder} onClose={()=>setShowColumns(false)}/>}
    {historyItem&&<ExpenseCorrection readOnly item={historyItem} onClose={()=>setHistoryItem(null)}/>}
    {showExport&&<ExportDateDialog title={ui("Download Excel with Receipts")} initialFrom={filters.from} initialTo={filters.to} onDownload={range=>downloadArchive(`/api/expenses/export.xlsx?${query}&order=${encodeURIComponent(JSON.stringify(columnOrder))}`,range)} onClose={()=>setShowExport(false)}/>}
    {message&&<div className="data-success">{ui(message)}</div>}{error&&<CenteredNotice>{ui(error)}</CenteredNotice>}{loading&&!data&&<div className="data-loading">{ui("Loading Expense Records\u2026")}</div>}
    <div className="archive-table" ref={tableRef}><table className="expense-table"><thead><tr>{orderedColumns.map(([key,label])=>{
 const translated=['expenseTypeLabel','category','paymentMethod','receiptLabel','paymentProofLabel','proofLabel','statusLabel']
 const options=(data?.filterOptions?.[key]||['',...new Set(rows.map(row=>String(row[key]??'')).filter(Boolean))]).map(value=>({value,label:value===''?ui('Blank'):key==='correctionStatus'?(value==='Corrected'?w.corrected:w.unchanged):translated.includes(key)?ui(value):value}))
 return <FilterHeader numeric={isNumericColumn(key)} key={key} label={columnLabel(key,label)} open={openFilter===key} onOpen={()=>setOpenFilter(key)} onClose={()=>setOpenFilter(null)} value={columnFilters[key]??null} sortDirection={sort.key===key?sort.direction:null} onSort={direction=>setSort(direction?{key,direction}:{})} options={options} search={key==='description'?filters.search:undefined} onSearch={key==='description'?value=>setFilters(current=>({...current,search:value})):undefined} onChange={value=>setColumnFilters(current=>({...current,[key]:value}))}/>
 })}</tr></thead><tbody>{displayed.map(item=><tr key={item.recordKey}>{orderedColumns.map(([key])=><td data-numeric={isNumericColumn(key) || undefined} key={key}>{key==='expenseNumber'?<><span data-i18n-raw>{item.expenseNumber}</span>{data?.canAdminCorrect&&<AdminDocumentCorrectionButton onClick={()=>setAdminCorrection(item)}/>}{data?.canEditPhotos&&<button type="button" className="admin-correction-open" onClick={()=>setPhotoEditor(item)}>{(expensePhotoWords[language]||expensePhotoWords.en).title}</button>}</>:key==='correctionStatus'?((item.totalCorrectionCount??item.correctionCount)>0?<><span>{w.corrected} ({item.totalCorrectionCount??item.correctionCount})</span>{item.correctionCount>0&&<button type="button" className="expense-corrected-tag" onClick={()=>setHistoryItem(item)}>{aw.amountHistory}</button>}{item.adminCorrectionCount>0&&data?.canAdminCorrect&&<AdminDocumentCorrectionButton historyCount={item.adminCorrectionCount} onClick={()=>setAdminCorrection(item)}/>}</>:w.unchanged):key==='employeeName'?<><b data-i18n-raw>{item.employeeName}</b><small data-i18n-raw>{item.employeeCode||''}</small></>:key==='amountLabel'?<b>{item.amountLabel}</b>:key==='receiptLabel'?((item.hasReceipt??item.hasProof)?<ProofViewer url={`/api/expenses/${item.recordKey}/receipt`}>{ui("View receipt")}</ProofViewer>:ui('Missing')):key==='paymentProofLabel'?(item.hasPaymentProof?<ProofViewer url={`/api/expenses/${item.recordKey}/payment-proof`}>{ui('View payment proof')}</ProofViewer>:ui('Missing')):['expenseTypeLabel','category','paymentMethod'].includes(key)?ui(item[key]||'—'):<span data-i18n-raw>{item[key]??'—'}</span>}</td>)}</tr>)}</tbody></table>{!loading&&data&&!displayed.length&&<div className="archive-empty">{ui("No Expense Records found for this selection.")}</div>}</div>
    {!showForm&&<TableBottomScroll scrollRef={tableRef}/>}
    {photoEditor&&<ExpensePhotoEditor item={photoEditor} onClose={()=>setPhotoEditor(null)} onSaved={load}/>}
    {adminCorrection&&<AdminDocumentCorrection kind="expense" item={adminCorrection} onClose={()=>setAdminCorrection(null)} onSaved={load}/>}
    {correction&&<ExpenseCorrectionCenter onClose={()=>setCorrection(false)} onSaved={load}/>}
    {showForm&&<ExpenseForm vehicles={data?.vehicles||[]} error={error} employees={data?.employees||[]} busy={busy} close={()=>setShowForm(false)} save={save}/>}
  </div>
}

export function FilterHeader({numeric=false,label,value,options,onChange,sortDirection,onSort,open,onOpen,onClose,search,onSearch,searchLabel="Search all expense records",searchPlaceholder="Employee, description or reference",optionSearchLabel="Find an option",matchOptionValue=false,filterable=true,className}){
 const ui=useUi(),{language}=useI18n(),trigger=useRef(null),panel=useRef(null),[term,setTerm]=useState(''),[optionPage,setOptionPage]=useState(0),[position,setPosition]=useState({left:8,top:80})
 useEffect(()=>{if(!open)return;setTerm('');setOptionPage(0);const rect=trigger.current.getBoundingClientRect();setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-296)),top:Math.max(8,Math.min(rect.bottom+4,window.innerHeight-360))});const dismiss=e=>{if(!panel.current?.contains(e.target)&&!trigger.current?.contains(e.target))onClose()},key=e=>{if(e.key==='Escape'){onClose();trigger.current?.focus()}};document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',key);return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',key)}},[open])
 const matching=useMemo(()=>options.filter(item=>(item.label+(matchOptionValue?' '+item.value:'')).toLocaleLowerCase().includes(term.toLocaleLowerCase())),[options,term,matchOptionValue])
 const currentOptionPage=Math.min(optionPage,Math.max(0,Math.ceil(matching.length/100)-1))
 const selected=value==null?null:new Set(value),all=selected==null,checked=v=>all||selected.has(v),toggle=v=>onChange(checked(v)?options.map(o=>o.value).filter(x=>checked(x)&&x!==v):[...(value||[]),v])
 return <th className={className} data-filtered={Boolean(value!=null||search) || undefined} data-numeric={numeric || undefined} aria-sort={sortDirection==='asc'?'ascending':sortDirection==='desc'?'descending':'none'}><button type="button" ref={trigger} className={'expense-filter-trigger'+(value!=null||search||sortDirection?' active':'')} aria-expanded={open} aria-haspopup="dialog" onClick={open?onClose:onOpen}><span className="archive-filter-label">{label}</span> <span aria-hidden="true">{sortDirection==='asc'?'↑ ':sortDirection==='desc'?'↓ ':''}▼</span></button>{open&&createPortal(<div ref={panel} role="dialog" aria-label={label} className="expense-filter-menu" style={{...position,maxHeight:Math.max(120,window.innerHeight-position.top-8)}}>
 <div className="archive-sort-actions"><button type="button" aria-pressed={sortDirection==='asc'} onClick={()=>onSort('asc')}>{ui('Sort ascending')} ↑</button><button type="button" aria-pressed={sortDirection==='desc'} onClick={()=>onSort('desc')}>{ui('Sort descending')} ↓</button></div>
 {onSearch&&<input className="archive-option-search" aria-label={ui(searchLabel)} autoFocus value={search} placeholder={ui(searchPlaceholder)} onChange={e=>onSearch(e.target.value)}/>}
 {filterable&&<><input className="archive-option-search" aria-label={ui(optionSearchLabel)} placeholder={ui(optionSearchLabel)} autoFocus={!onSearch} value={term} onChange={e=>{setTerm(e.target.value);setOptionPage(0)}}/>
 <div className="archive-check-options" role="group" aria-label={ui('Select value')}><label className="archive-check archive-select-all"><input type="checkbox" checked={all||options.length>0&&options.every(o=>checked(o.value))} onChange={e=>onChange(e.target.checked?null:[])}/><span>{ui('Select all')}</span></label>{matching.slice(currentOptionPage*100,(currentOptionPage+1)*100).map(item=><label key={item.value} className="archive-check"><input type="checkbox" value={item.value} checked={checked(item.value)} onChange={()=>toggle(item.value)}/><span data-i18n-raw>{item.label}</span></label>)}</div><ArchivePager page={currentOptionPage} count={matching.length} size={100} onChange={setOptionPage}/></>}
 <div className="archive-filter-footer">{filterable&&<button type="button" onClick={()=>{onChange(null);onSearch?.('');setTerm('')}}>{language==='zh'?'清除':language==='ms'?'Kosongkan':'Clear'}</button>}<button type="button" onClick={onClose}>OK</button></div></div>,document.body)}</th>
}

function ExpenseForm({employees,vehicles=[],initialEmployeeId='',error,busy,close,save}){
  const ui=useUi()
  const [recognizing,setRecognizing]=useState(false)
  const configured=employees.filter(item=>item.configured),[form,setForm]=useState({...emptyExpenseDetails,expenseType:'employee',employeeId:initialEmployeeId,serviceDate:today(),amount:'',category:'',otherDescription:'',paymentMethod:'Cash',referenceNumber:'',proof:null,paymentProof:null}),[processing,setProcessing]=useState(false),update=(key,value)=>setForm(current=>({...current,[key]:value})),employeeExpense=form.expenseType==='employee',canSave=(!employeeExpense||Boolean(form.employeeId))&&Boolean(form.proof||form.paymentProof)
  return <div className="cash-modal" role="dialog" aria-modal="true"><form onSubmit={event=>{event.preventDefault();if(!busy&&!processing&&!recognizing&&canSave)save(form)}}><header><div><small>{ui("EXPENSE RECORD")}</small><h2>{ui("Record Expense")}</h2></div><button type="button" className="close" onClick={close}>×</button></header><label>{ui("Expense Type")}<select value={form.expenseType} onChange={event=>update('expenseType',event.target.value)}><option value="employee">{ui("Employee Expense")}</option><option value="admin">{ui("Admin Expense")}</option></select></label>{employeeExpense&&<label>{ui("Employee")}<select required value={form.employeeId} onChange={event=>update('employeeId',event.target.value)}><option value="">{ui("Select employee")}</option>{employees.map(item=><option disabled={!item.configured} key={item.employeeId} value={item.employeeId}>{item.employeeName}{item.configured?'':ui(' — Not Set Up')}</option>)}</select></label>}{employeeExpense&&!configured.length&&<div className="expense-no-account">{ui("No employee has completed Cash Float setup. Set up an employee in Cash Float first.")}</div>} {!employeeExpense&&<label>{ui("Payment Method")}<select value={form.paymentMethod} onChange={event=>update('paymentMethod',event.target.value)}><option value="Cash">{ui("Cash")}</option><option value="Bank Transfer">{ui("Bank Transfer")}</option><option value="TNG">{ui("TNG")}</option><option value="Card">{ui("Card")}</option></select></label>}<label>{formatDateDisplay(ui("Date"))}<DateInput required type="date" max={today()} value={form.serviceDate} onChange={event=>update('serviceDate',event.target.value)}/></label><label>{ui("Amount (RM)")}<input required min="0.01" step="0.01" type="number" inputMode="decimal" value={form.amount} onChange={event=>update('amount',event.target.value)}/></label><label>{ui("Description")}<select required value={form.category} onChange={event=>update('category',event.target.value)}><option value="">{ui("Select description")}</option>{categories.map(item=><option key={item} value={item}>{ui(item)}</option>)}</select></label>{form.category==='Other'&&<label>{ui("Other description")}<input value={form.otherDescription} onChange={event=>update('otherDescription',event.target.value)}/></label>}<ExpenseMerchantFields form={form} setForm={setForm} disabled={busy||recognizing}/><ExpensePhotoFields form={form} setForm={setForm} disabled={busy||recognizing} onBusyChange={setProcessing}/><ExpenseDetailFields form={form} setForm={setForm} vehicles={vehicles} category={form.category} proof={form.proof} busy={busy} onReadingChange={setRecognizing}/>{error&&<CenteredNotice>{error}</CenteredNotice>}<footer><button type="button" className="secondary" onClick={close}>{ui("Cancel")}</button><button disabled={busy||processing||recognizing||!canSave}>{ui(busy?'Saving…':'Save Expense')}</button></footer></form></div>
}

export {ExpenseForm}


function ExpenseExportIcon(){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 15v6h16v-6"/></svg>}
