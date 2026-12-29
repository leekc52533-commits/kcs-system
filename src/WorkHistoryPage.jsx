import {useCallback,useEffect,useRef,useState} from 'react'
import {apiRequest} from './apiClient.js'
import {useI18n} from './i18n.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import {filterWorkHistory,workHistoryRows} from '../shared/workHistory.js'
import {historyCategories,historyCategoryLabel} from '../shared/historyCategories.js'
import {historySnapshotText} from './historyRecordText.js'
import {FilterHeader} from './ExpenseRecordsPage.jsx'
import DataExportButton from './DataExportButton.jsx'
import TableBottomScroll from './TableBottomScroll.jsx'
import AttendanceColumns,{readAttendanceColumns} from './AttendanceColumns.jsx'
import CenteredNotice from './CenteredNotice.jsx'
import OutsideCloseDetails from './OutsideCloseDetails.jsx'
import {confirmNavigation,setNavigationDirty} from './navigation.js'
import {WorkMemoEditor,words as memoWords} from './WorkMemoEntries.jsx'
import {WorkCloseRecord} from './WorkClose.jsx'
import './WorkHistoryPage.css'

export const historyWords={
 zh:{title:'历史记录',date:'日期',type:'类别',status:'状态',subject:'客户／员工／车辆',detail:'事项／原因',person:'登记人／司机',reviewedBy:'处理人',reviewedDate:'处理日期',memo:'工作备忘',appointment:'收货预约',close:'结束工作申请',pending:'待处理',completed:'已完成',approved:'已批准',rejected:'已拒绝',cancelled:'已取消',unreported:'待员工补交',new:'待安排',awaiting_supervisor:'待主管审核',awaiting_customer_account:'待建立客户',scheduled:'已安排',published:'已发布',refresh:'刷新',columns:'编辑表头',open:'查看／处理',failed:'记录未能加载，请刷新重试。',loading:'正在加载…',hint:'保留全部日期的记录；较早的待办仍可在这里处理。'},
 en:{title:'History',date:'Date',type:'Type',status:'Status',subject:'Customer / employee / vehicle',detail:'Item / reason',person:'Recorded by / driver',reviewedBy:'Reviewed by',reviewedDate:'Reviewed date',memo:'Work memo',appointment:'Collection appointment',close:'Finish-work request',pending:'Pending',completed:'Completed',approved:'Approved',rejected:'Rejected',cancelled:'Cancelled',unreported:'Awaiting employee report',new:'Awaiting scheduling',awaiting_supervisor:'Awaiting supervisor',awaiting_customer_account:'Awaiting customer account',scheduled:'Scheduled',published:'Published',refresh:'Refresh',columns:'Edit columns',open:'View / manage',failed:'Could not load records. Please refresh.',loading:'Loading…',hint:'Records from all dates are retained. Older pending items can still be handled here.'},
 ms:{title:'Rekod sejarah',date:'Tarikh',type:'Jenis',status:'Status',subject:'Pelanggan / pekerja / kenderaan',detail:'Perkara / sebab',person:'Direkod oleh / pemandu',reviewedBy:'Disemak oleh',reviewedDate:'Tarikh semakan',memo:'Memo kerja',appointment:'Janji temu kutipan',close:'Permohonan tamat kerja',pending:'Belum selesai',completed:'Selesai',approved:'Diluluskan',rejected:'Ditolak',cancelled:'Dibatalkan',unreported:'Menunggu laporan pekerja',new:'Menunggu jadual',awaiting_supervisor:'Menunggu penyelia',awaiting_customer_account:'Menunggu akaun pelanggan',scheduled:'Dijadualkan',published:'Diterbitkan',refresh:'Muat semula',columns:'Edit lajur',open:'Lihat / urus',failed:'Gagal memuatkan rekod. Sila muat semula.',loading:'Memuatkan…',hint:'Rekod semua tarikh disimpan. Perkara lama yang belum selesai masih boleh diurus di sini.'}
}
const categoryWords={
 zh:{directory:'历史记录分类',choose:'选择要查看的记录',back:'返回分类',before:'修改前',after:'修改后',reviewReason:'处理原因',recorded:'已记录',previous:'上一页',next:'下一页',startDate:'请假开始',endDate:'请假结束',denied:'无法查看此类记录。'},
 en:{directory:'History categories',choose:'Choose a record category',back:'Back to categories',before:'Before',after:'After',reviewReason:'Review reason',recorded:'Recorded',previous:'Previous',next:'Next',startDate:'Leave starts',endDate:'Leave ends',denied:'This history category is unavailable.'},
 ms:{directory:'Kategori sejarah',choose:'Pilih kategori rekod',back:'Kembali ke kategori',before:'Sebelum',after:'Selepas',reviewReason:'Sebab semakan',recorded:'Direkod',previous:'Sebelumnya',next:'Seterusnya',startDate:'Cuti bermula',endDate:'Cuti berakhir',denied:'Kategori sejarah ini tidak tersedia.'}
}
export default function WorkHistoryPage({category='',onCategory,...props}){
 const {language}=useI18n(),w=categoryWords[language]||categoryWords.en
 if(!category)return <HistoryDirectory onCategory={onCategory}/>
 if(!historyCategories.some(c=>c[0]===category))return <section className="page"><p role="alert">{w.denied}</p><button onClick={()=>onCategory?.('')}>{w.back}</button></section>
 return <WorkHistoryRecords key={category} category={category} onCategory={onCategory} {...props}/>
}
function HistoryDirectory({onCategory}){
 const {language}=useI18n(),w=categoryWords[language]||categoryWords.en,[allowed,setAllowed]=useState(null),[error,setError]=useState(''),[retry,setRetry]=useState(0)
 useEffect(()=>{let live=true;setError('');apiRequest('/api/work-history').then(data=>{if(live)setAllowed(data.categories)}).catch(e=>{if(live)setError(e.message)});return()=>{live=false}},[retry])
 return <section className="page work-history-page" aria-label={w.directory}>
  <p>{w.choose}</p>
  {error&&<><CenteredNotice>{error}</CenteredNotice><button onClick={()=>setRetry(n=>n+1)}>{historyWords[language]?.refresh||historyWords.en.refresh}</button></>}
  {allowed===null&&!error&&<p role="status">{historyWords[language]?.loading||historyWords.en.loading}</p>}
  <div className="work-history-categories">{historyCategories.filter(c=>allowed?.includes(c[0])).map(([key])=><button key={key} type="button" onClick={()=>onCategory?.(key)}>{historyCategoryLabel(key,language)}<span aria-hidden="true">›</span></button>)}</div>
 </section>
}
export function WorkHistoryRecords({account,onManageAppointment,category,onCategory}){
 const {language,t}=useI18n(),w=historyWords[language]||historyWords.en
 const cw=categoryWords[language]||categoryWords.en,title=historyCategoryLabel(category,language),original=['memo','appointment','close'].includes(category)
 const keys=['date','status','subject','detail','person','reviewedBy','reviewedDate',...(!original?['reviewReason','before','after']:[])],storageKey=`kcs.work-history-${category}-columns.v1`
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[selected,setSelected]=useState(null),[editor,setEditor]=useState(null)
 const [filters,setFilters]=useState({}),[sort,setSort]=useState({key:'date',direction:'desc'}),[menu,setMenu]=useState(null),[layout,setLayout]=useState(()=>readAttendanceColumns(keys,storageKey)),[columnsOpen,setColumnsOpen]=useState(false)
 const [detailDirty,setDetailDirty]=useState(false),[detailBusy,setDetailBusy]=useState(false)
 const [tablePage,setTablePage]=useState(1)
 useEffect(()=>{if(!selected||editor)return;setNavigationDirty(detailDirty||detailBusy);return()=>setNavigationDirty(false)},[selected,editor,detailDirty,detailBusy])
 const scrollRef=useRef(null),detailRef=useRef(null),live=useRef(false),sequence=useRef(0),editing=useRef(false)
 editing.current=Boolean(selected)
 const load=useCallback(async()=>{
  const n=++sequence.current;setLoading(true)
  try{
   let rows
   if(category==='memo')rows=workHistoryRows((await apiRequest('/api/work-memos')).items)
   else if(category==='appointment')rows=workHistoryRows([], (await apiRequest('/api/special-requests')).items)
   else if(category==='close')rows=workHistoryRows([],[],await apiRequest('/api/dispatch/work-close?scope=all'))
   else rows=(await apiRequest('/api/work-history/'+category)).items.map(r=>({...r,before:historySnapshotText(r.before,language),after:historySnapshotText(r.after,language)}))
   if(live.current&&n===sequence.current){setData(rows);setError('')}
  }catch(e){if(live.current&&n===sequence.current){setError([403,404].includes(e.status)?'denied':e.message||'failed');if([401,403,404].includes(e.status))setData([])}}
  finally{if(live.current&&n===sequence.current)setLoading(false)}
 },[category,language])
 useEffect(()=>{live.current=true;void load();const poll=()=>{if(!document.hidden&&!editing.current)void load()},timer=setInterval(poll,30000);window.addEventListener('focus',poll);return()=>{live.current=false;clearInterval(timer);window.removeEventListener('focus',poll)}},[load])
 const display=(r,key)=>['date','reviewedDate'].includes(key)?formatDateDisplay(r[key]):['type','status'].includes(key)?cw[r[key]]||w[r[key]]||r[key]:r[key]||''
 const columns=keys.map(key=>[key,category==='leave'&&['before','after'].includes(key)?cw[key==='before'?'startDate':'endDate']:cw[key]||w[key]]),shown=layout.order.filter(key=>!layout.hidden.includes(key)).map(key=>columns.find(c=>c[0]===key)).filter(Boolean)
 const visible=filterWorkHistory(data||[],filters,sort),row=(data||[]).find(r=>r.key===selected)
 const pages=Math.max(1,Math.ceil(visible.length/100)),currentPage=Math.min(tablePage,pages),pageRows=visible.slice((currentPage-1)*100,currentPage*100)
 useEffect(()=>setTablePage(1),[filters,sort])
 const open=r=>{
  if(detailBusy||!confirmNavigation(t('common.unsaved')))return
  if(r.type==='appointment'){onManageAppointment(r.source.id);return}
  setDetailDirty(false);setSelected(r.key);setEditor(r.type==='memo'?{...r.source}:null)
  requestAnimationFrame(()=>{detailRef.current?.scrollIntoView?.({block:'nearest'});detailRef.current?.focus()})
 }
 const close=()=>{if(!detailBusy&&confirmNavigation(t('common.unsaved'))){setSelected(null);setDetailDirty(false)}}
 const saved=async()=>{setDetailDirty(false);setSelected(null);setEditor(null);await load()}
 return <section className="page work-history-page">
  <DataExportButton name={title} rows={visible} dateKey="date" columns={shown.map(([key,label])=>({key,label,value:r=>display(r,key)}))}/>
  <div className="work-history-toolbar"><button type="button" disabled={detailBusy} onClick={()=>onCategory?.('')}>{cw.back}</button><strong>{title}</strong><button type="button" disabled={loading||Boolean(selected)} onClick={load}>{w.refresh}</button><button type="button" onClick={()=>{setMenu(null);setColumnsOpen(true)}}>{w.columns}</button></div>
  {original&&<p className="work-history-hint">{w.hint}</p>}
  {columnsOpen&&<AttendanceColumns columns={columns} layout={layout} language={language} storageKey={storageKey} title={w.columns} onSave={setLayout} onClose={()=>setColumnsOpen(false)}/>}
  {error&&<CenteredNotice>{error==='failed'?w.failed:error==='denied'?cw.denied:error}</CenteredNotice>}
  {data===null&&loading&&<p role="status">{w.loading}</p>}
  <div className="work-history-scroll" ref={scrollRef}><table className="work-history-table"><thead><tr>{shown.map(([key,label])=><FilterHeader key={key} label={label} value={filters[key]??null} options={[...new Set((data||[]).map(r=>String(r[key]||'')))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(value=>({value,label:display({[key]:value},key)||'—'}))} onChange={value=>setFilters(f=>({...f,[key]:value}))} open={menu===key} onOpen={()=>setMenu(key)} onClose={()=>setMenu(null)} sortDirection={sort?.key===key?sort.direction:null} onSort={direction=>setSort(direction?{key,direction}:null)}/>)}{original&&<th>{w.open}</th>}</tr></thead>
  <tbody>{pageRows.map(r=><tr key={r.key}>{shown.map(([key])=><td key={key} data-i18n-raw>{display(r,key)}</td>)}{original&&<td><button type="button" className="link-button" aria-label={w.open+' · '+(r.subject||r.detail||formatDateDisplay(r.date))} onClick={()=>open(r)}>{w.open}</button></td>}</tr>)}</tbody></table></div>
  <TableBottomScroll scrollRef={scrollRef}/>
  {pages>1&&<div className="work-history-toolbar"><button disabled={currentPage===1} onClick={()=>setTablePage(currentPage-1)}>{cw.previous}</button><span>{currentPage} / {pages}</span><button disabled={currentPage===pages} onClick={()=>setTablePage(currentPage+1)}>{cw.next}</button></div>}
  {row&&<div className="work-history-detail work-memos" ref={detailRef} tabIndex={-1} onInputCapture={()=>{if(!editor)setDetailDirty(true)}} onChangeCapture={()=>{if(!editor)setDetailDirty(true)}}>
   {row.type==='memo'&&editor?<WorkMemoEditor key={row.key} editor={editor} setEditor={next=>{setEditor(next);if(!next)setSelected(null)}} canComplete={['owner_admin','operations_admin','supervisor'].includes(account?.role)} t={t} w={memoWords[language]||memoWords.en} onSaved={saved}/>:<OutsideCloseDetails key={row.key} open busy={detailBusy} dirty={detailDirty}><summary>{w.close} · {formatDateDisplay(row.date)}</summary><WorkCloseRecord item={row.source} status={row.status} onSaved={saved} onRefresh={load} onBusyChange={setDetailBusy}/><button type="button" disabled={detailBusy} onClick={close}>{t('common.close')}</button></OutsideCloseDetails>}
  </div>}
 </section>
}
