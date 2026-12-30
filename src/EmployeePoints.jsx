import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {useI18n} from './i18n.jsx'
import {apiRequest as api,isEmployeePreview,previewReadPath} from './apiClient.js'
import {pointsRules,pointsRule,pointsUnitWords,POINTS_START} from '../shared/employeePoints.js'
import {pointsWords} from '../shared/employeePointsWords.js'
import {kuchingDate} from '../shared/kuchingTime.js'
import DateInput from './DateInput.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import CenteredNotice from './CenteredNotice.jsx'
import ProofPhotoPicker from './ProofPhotoPicker.jsx'
import NoticePhotos from './NoticePhotos.jsx'
import {FilterHeader} from './ExpenseRecordsPage.jsx'
import TableBottomScroll from './TableBottomScroll.jsx'
import DataExportButton from './DataExportButton.jsx'
import ExpenseColumnOrder,{expenseColumnWords,normalizeExpenseOrder} from './ExpenseColumnOrder.jsx'
import RecordActionIcon from './RecordActionIcon.jsx'
import {setNavigationDirty} from './navigation.js'
import './EmployeePoints.css'
import './NoticeBoard.css'
const months=Array.from({length:12},(_,i)=>`2027-${String(i+1).padStart(2,'0')}`)
const monthNow=()=>kuchingDate().startsWith('2027-')?kuchingDate().slice(0,7):kuchingDate()<'2027'?'2027-01':'2027-12'
const displayTime=v=>v?`${formatDateDisplay(kuchingDate(v))} ${new Date(v).toLocaleTimeString('en-GB',{timeZone:'Asia/Kuching',hour:'2-digit',minute:'2-digit'})}`:'—'
const localInputNow=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,16)
const asIso=v=>v?new Date(v+':00+08:00').toISOString():''
const encodePhoto=value=>new Promise((resolve,reject)=>{if(!value)return resolve([]);const r=new FileReader();r.onload=()=>resolve([{name:value.name||'proof.jpg',dataUrl:r.result}]);r.onerror=reject;r.readAsDataURL(value.blob)})
const ruleTitle=(code,language)=>pointsRule(code)?.title[language]||(code==='OVERDUE_DAY'?({zh:'单据每逾期一天追加扣分',en:'Additional overdue bill day',ms:'Hari tambahan bil lewat'}[language]):code)
function Tools({children,personal}){const[target,setTarget]=useState(null);useEffect(()=>setTarget(personal?null:document.getElementById('page-data-exports')),[personal]);return target?createPortal(children,target):<div className="points-tools">{children}</div>}
export default function EmployeePoints({account,personal=false,onBack}){
 const{language}=useI18n(),w=pointsWords[language]||pointsWords.en,[tab,setTab]=useState('ledger'),[data,setData]=useState(null),[report,setReport]=useState(null),[month,setMonth]=useState(monthNow),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[modal,setModal]=useState(null)
 const markRead=async row=>{try{await api(`/api/mobile/points/entries/${row.id}/read`,{method:'POST',body:'{}'});window.dispatchEvent(new Event('points-read'));reload()}catch(e){setError(e.message)}}
 const base=personal?'/api/mobile/points':'/api/points',reload=()=>setRefresh(r=>r+1)
 useEffect(()=>{let live=true;if(modal)return;const load=async()=>{try{const values=await Promise.all([api(base),tab==='monthly'?api(`${base}/monthly?month=${month}`):tab==='annual'?api('/api/points/annual'):null]);if(live){setData(values[0]);setReport(values[1]);setError('')}}catch(e){if(live)setError(e.message)}};load();const timer=setInterval(load,30000);return()=>{live=false;clearInterval(timer)}},[base,tab,month,refresh,modal])
 const changeTab=t=>{setReport(null);setTab(t)}
 const canManage=!personal&&!isEmployeePreview()&&data?.canManage&&!data.locked,open=(action,row)=>setModal({action,row})
 const columns=tab==='ledger'?[
  ['event_date',w.date],['name',w.employee],['employee_code',w.code],['source_key',w.source],['rule_code',w.rule],['points',w.points,true],['state',w.status],['reason',w.reason]
 ]:tab==='tasks'?[
  ['name',w.employee],['source_key',w.source],['kind',w.kind],['description',w.description],['due_at',w.deadline],['submitted_at',w.submitted],['state',w.status]
 ]:tab==='monthly'?[
  ['name',w.employee],['employee_code',w.code],['month',w.month],['base',w.base,true],['adjustment',w.adjustment,true],['total',w.total,true],['state',w.status]
 ]:tab==='annual'?[
  ['name',w.employee],['employee_code',w.code],['tenureStart',w.periodStart],['total',w.total,true],['state',w.status],['reasonLabel',w.reason],['shareLabel',w.award]
 ]:[['code',w.code],['title',w.rule],['points',w.points,true],['unit',w.unit]]
 const rows=tab==='ledger'?(data?.entries||[]).map(e=>({...e,state:e.voided_at?w.voided:e.appeal_id&&!e.decision?w.pending:w.active})):
  tab==='tasks'?(data?.tasks||[]).map(t=>({...t,state:t.cancelled_at?w.cancelled:t.submitted_at?w.taskClosed:w.pending})):
  tab==='monthly'?(report?.items||[]).map(r=>({...r,state:r.complete?w.complete:w.missing})):
  tab==='annual'?(report?.items||[]).map(r=>({...r,state:r.eligible?w.eligible:w.ineligible,reasonLabel:r.reasons.map(k=>w[k]).join(' · '),shareLabel:report.winners.includes(r.id)?`RM10,000 ÷ ${report.winners.length}`:'—'})):
  pointsRules.map(r=>({...r,title:r.title[language],unit:r.kind==='disciplinary'?w.disciplinary:(pointsUnitWords[language]||pointsUnitWords.en)[r.unit]}))
 const value=(r,k)=>typeof r[k]==='number'&&['points','base','adjustment','total'].includes(k)?r[k].toLocaleString('en-MY'):k==='rule_code'?`${r.rule_code} ${ruleTitle(r.rule_code,language)}`:k==='kind'?w[r.kind]:['event_date','tenureStart'].includes(k)?formatDateDisplay(r[k]||''):k.endsWith('_at')?displayTime(r[k]):r[k]??'—'
 return <section className={`page points-page ${personal?'points-personal':''}`} data-i18n-raw>
  {personal&&<header><button data-preview-safe type="button" onClick={onBack}>←</button><h1>{w.title}</h1></header>}
  <div className="points-tabs">{['ledger','tasks','monthly',...(!personal?['annual']:[]),'rules'].map(t=><button data-preview-safe type="button" className={tab===t?'selected':''} key={t} onClick={()=>changeTab(t)}>{w[t]}</button>)}</div>
  <p>{w.formal}</p>{data?.locked&&<p role="status">{w.locked}</p>}
  <Tools personal={personal}><button data-preview-safe className="points-icon" type="button" title={w.refresh} aria-label={w.refresh} onClick={reload}><RecordActionIcon kind="refresh"/></button></Tools>
  {tab==='ledger'&&canManage&&<button className="points-primary" onClick={()=>open('add')}>{w.add}</button>}
  {tab==='tasks'&&canManage&&<button className="points-primary" onClick={()=>open('taskAdd')}>{w.taskAdd}</button>}
  {tab==='monthly'&&<label className="points-month">{w.month}<select data-preview-safe value={month} onChange={e=>{setReport(null);setMonth(e.target.value)}}>{months.map(m=><option key={m}>{m}</option>)}</select></label>}
  {tab==='annual'&&report&&<><p>{report.yearEnded?w.awardHelp:w.provisional}</p><p>{w.winner}: {report.winners.length?report.items.filter(e=>report.winners.includes(e.id)).map(e=>e.name).join(' / '):w.noWinners}</p>{report.share&&<p>{w.share}: RM10,000 ÷ {report.share.denominator}</p>}{!report.locked&&account?.role==='owner_admin'&&<button className="points-primary" disabled={!report.yearEnded} onClick={()=>open('finalize',report)}>{w.finalize}</button>}</>}
  {tab==='rules'&&<p>{w.confirmedRules}</p>}
  {!data||(['monthly','annual'].includes(tab)&&!report)?<p>{w.loading}</p>:<PointsTable key={tab} rows={rows} columns={columns} value={value} name={w[tab]} storageKey={'kcs.points.'+tab} personal={personal} w={w} language={language} dateKey={tab==='ledger'?'event_date':undefined} onOpen={['ledger','tasks','monthly','annual'].includes(tab)?r=>open('details',r):undefined} actions={r=>tab==='ledger'?<>
   {personal&&!r.read_at&&!isEmployeePreview()&&<button onClick={()=>markRead(r)}>{w.markRead}</button>}
   {personal&&r.canAppeal&&!isEmployeePreview()&&!data.locked&&<button onClick={()=>open('appeal',r)}>{w.appeal}</button>}
   {canManage&&r.employee_id!==account?.employeeId&&r.appeal_id&&!r.decision&&<button onClick={()=>open('review',r)}>{w.review}</button>}
   {canManage&&r.employee_id!==account?.employeeId&&!r.voided_at&&<button onClick={()=>open('void',r)}>{w.void}</button>}
  </>:tab==='tasks'?<>{!r.submitted_at&&!r.cancelled_at&&!data.locked&&!isEmployeePreview()&&(personal||canManage)&&<button onClick={()=>open('submit',r)}>{w.submit}</button>}{canManage&&!r.submitted_at&&!r.cancelled_at&&r.kind==='cleaning'&&<button onClick={()=>open('reschedule',r)}>{w.reschedule}</button>}{canManage&&!r.cancelled_at&&<button onClick={()=>open('cancelTask',r)}>{w.cancelTask}</button>}</>:tab==='monthly'&&canManage&&r.id!==account?.employeeId?<button disabled={r.open||r.pendingAppeals>0||r.unresolvedTasks>0} onClick={()=>open('certify',r)}>{w.certify}</button>:null}/>}
  {error&&<CenteredNotice onClose={()=>setError('')}>{error}</CenteredNotice>}
  {modal&&<PointsDialog {...modal} tab={tab} base={base} data={data} account={account} month={month} w={w} language={language} onClose={()=>setModal(null)} onSaved={()=>{setModal(null);reload()}}/>}
 </section>
}
function PointsTable({rows,columns,value,name,storageKey,personal,w,language,onOpen,actions,dateKey}){
 const[filters,setFilters]=useState({}),[sort,setSort]=useState(null),[menu,setMenu]=useState(null),[arrange,setArrange]=useState(false),ref=useRef(null)
 const[order,setOrder]=useState(()=>{try{return normalizeExpenseOrder(JSON.parse(localStorage.getItem(storageKey)),columns.map(c=>c[0]))}catch{return columns.map(c=>c[0])}})
 const ordered=order.map(k=>columns.find(c=>c[0]===k)).filter(Boolean)
 let visible=rows.filter(r=>Object.entries(filters).every(([k,f])=>f==null||f.includes(String(r[k]??''))))
 if(sort)visible=[...visible].sort((a,b)=>(columns.find(c=>c[0]===sort.key)?.[2]?Number(a[sort.key])-Number(b[sort.key]):String(a[sort.key]??'').localeCompare(String(b[sort.key]??''),undefined,{numeric:true}))*(sort.direction==='desc'?-1:1))
 return <><Tools personal={personal}><button data-preview-safe type="button" className="points-icon" title={w.columns} aria-label={w.columns} onClick={()=>setArrange(true)}><RecordActionIcon kind="columns"/></button></Tools><DataExportButton inline={personal} name={name} dateKey={dateKey} rows={visible} columns={ordered.map(([key,label,numeric])=>({key,label,value:r=>numeric?r[key]:value(r,key)}))}/><div className="points-table-scroll" ref={ref}><table><thead><tr>{ordered.map(([key,label,numeric])=><FilterHeader key={key} label={label} numeric={numeric} value={filters[key]??null} options={[...new Set(rows.map(r=>String(r[key]??'')))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).map(v=>({value:v,label:String(value({[key]:v},key))}))} onChange={f=>setFilters(old=>({...old,[key]:f}))} open={menu===key} onOpen={()=>setMenu(key)} onClose={()=>setMenu(null)} sortDirection={sort?.key===key?sort.direction:null} onSort={direction=>setSort(direction?{key,direction}:null)}/>)}<th>{w.details}</th></tr></thead><tbody>{visible.map((r,i)=><tr key={r.id||r.code||i}>{ordered.map(([key,,numeric],j)=><td key={key} data-numeric={numeric||undefined}>{j===0&&onOpen?<button data-preview-safe className="points-link" onClick={()=>onOpen(r)}>{value(r,key)}</button>:value(r,key)}</td>)}<td className="points-actions">{actions?.(r)}</td></tr>)}</tbody></table></div>{!visible.length&&<p>{w.empty}</p>}<TableBottomScroll scrollRef={ref}/>{arrange&&<ExpenseColumnOrder storageKey={storageKey} order={order} columns={columns} w={expenseColumnWords[language]||expenseColumnWords.en} onSave={setOrder} onClose={()=>setArrange(false)}/>}</>
}
function PointsDialog({action,row,tab,base,data,account,month,w,language,onClose,onSaved}){
 const ref=useRef(null),requestKey=useRef(crypto.randomUUID()),[busy,setBusy]=useState(false),[photoBusy,setPhotoBusy]=useState(false),[error,setError]=useState(''),[dirty,setDirty]=useState(false),[search,setSearch]=useState('')
 const[form,setForm]=useState({eventDate:kuchingDate()<POINTS_START?POINTS_START:kuchingDate(),sourceKey:'',employeeIds:[],ruleCodes:[],reason:'',evidenceNote:'',photos:[],proof:null,confirmed:false,groupPhotoConfirmed:false,kind:'bill',ruleCode:'D02',employeeId:'',description:'',receivedAt:localInputNow(),deadlineAt:localInputNow(),cleaningDate:kuchingDate()<POINTS_START?POINTS_START:kuchingDate(),note:'',decision:'upheld',complete:true,requestedAt:'',leaveStartsAt:'',reasonConfirmed:false,arrivedAt:'',checkedAt:''})
 const change=patch=>{setDirty(true);setForm(f=>({...f,...patch}))}
 const blocked=busy||photoBusy
 const close=()=>{if(blocked)return;if(dirty&&!window.confirm(w.discard))return;onClose()}
 useEffect(()=>{const el=ref.current,previous=document.activeElement;el.showModal?.();return()=>{el.close?.();previous?.focus?.({preventScroll:true})}},[])
 useEffect(()=>{setNavigationDirty(dirty||blocked);const leave=e=>{if(dirty||blocked){e.preventDefault();e.returnValue=''}};window.addEventListener('beforeunload',leave);return()=>{setNavigationDirty(false);window.removeEventListener('beforeunload',leave)}},[dirty,blocked])
 const save=async e=>{e.preventDefault();if(blocked||isEmployeePreview())return;if(e.currentTarget.querySelector('[aria-invalid="true"]')){setError(w.invalidDate);return}setBusy(true);setError('');try{
  let path,p={...form,requestKey:requestKey.current,photos:await encodePhoto(form.proof)}
  if(action==='add'){path='/api/points/events';p.facts={requestedAt:form.requestedAt?asIso(form.requestedAt):undefined,leaveStartsAt:form.leaveStartsAt?asIso(form.leaveStartsAt):undefined,reasonConfirmed:form.reasonConfirmed,arrivedAt:form.arrivedAt?asIso(form.arrivedAt):undefined,checkedAt:form.checkedAt?asIso(form.checkedAt):undefined}}
  if(action==='taskAdd'){path='/api/points/tasks';p.receivedAt=asIso(form.receivedAt);if(form.ruleCode==='D06')p.deadlineAt=asIso(form.deadlineAt);p.employeeId=Number(form.employeeId)}
  if(action==='appeal')path=`${base}/entries/${row.id}/appeal`
  if(action==='review')path=`/api/points/appeals/${row.appeal_id}/review`
  if(action==='void')path=`/api/points/entries/${row.id}/void`
  if(action==='submit')path=`${base}/tasks/${row.id}/submit`
  if(action==='reschedule'){path=`/api/points/tasks/${row.id}/reschedule`;p.revision=row.revision}
  if(action==='cancelTask')path=`/api/points/tasks/${row.id}/cancel`
  if(action==='certify'){path='/api/points/monthly/certify';p={...p,employeeId:row.id,month,revision:row.revision}}
  if(action==='finalize'){path='/api/points/annual/finalize';p.revision=row.revision}
  await api(path,{method:'POST',body:JSON.stringify(p)});setNavigationDirty(false);onSaved()
 }catch(err){setError(err.message||w.failed)}finally{setBusy(false)}}
 const field=(key,label,multiline=false)=><label>{label}{multiline?<textarea value={form[key]} maxLength={2000} onChange={e=>change({[key]:e.target.value})}/>:<input value={form[key]} maxLength={key==='sourceKey'?160:2000} onChange={e=>change({[key]:e.target.value})}/>}</label>
 const dateField=(key,label,type='date')=><label>{label}<DateInput type={type} value={form[key]} onChange={e=>change({[key]:e.target.value})}/></label>
 const photoField=<label>{w.photo}<ProofPhotoPicker value={form.proof} disabled={blocked||isEmployeePreview()} onBusyChange={setPhotoBusy} onChange={proof=>change({proof})}/></label>
 const photoView=list=><NoticePhotos photos={(list||[]).map(p=>({...p,url:previewReadPath(p.url)}))}/>
 return <dialog ref={ref} className="points-dialog" onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}><header><h2>{w[action]}</h2><button data-preview-safe type="button" disabled={blocked} onClick={close}>{w.close}</button></header><form noValidate onSubmit={save}><fieldset disabled={busy||(action!=='details'&&isEmployeePreview())}>
  {action==='details'&&['monthly','annual'].includes(tab)&&<><h3>{row.name}</h3><p>{w.total}: {row.total.toLocaleString('en-MY')}</p>{tab==='annual'&&<p>{row.reasons.map(k=>w[k]).join(' · ')}</p>}{(row.months||[row]).map(m=><p key={m.month}>{m.month} · {m.base} + ({m.adjustment}) = {m.total} · {m.complete?w.complete:w.missing}{m.review?.reason?' · '+m.review.reason:''}</p>)}</>}
  {action==='details'&&row&&['ledger','tasks'].includes(tab)&&<><h3>{row.name}</h3><p>{row.source_key}</p><p>{row.reason||row.description}</p><p>{row.evidenceNote}</p>{photoView(row.photos)}{row.task_id&&photoView(data.tasks.find(t=>t.id===row.task_id)?.photos)}{tab==='ledger'?<><p>{ruleTitle(row.rule_code,language)} · {row.points}</p><p>{w.notification}: {displayTime(row.notified_at)}</p><p>{w.window}: {displayTime(row.startsAt)} ～ {displayTime(row.endsAt)}</p>{row.appeal_reason&&<p>{w.appeal}: {row.appeal_reason}</p>}{photoView(row.appealPhotos)}{row.review_reason&&<p>{w.reviewReason}: {row.review_reason}</p>}{row.void_reason&&<p>{w.void}: {row.void_reason}</p>}</>:<><p>{w.deadline}: {displayTime(row.due_at)}</p><p>{w.submitted}: {displayTime(row.submitted_at)}</p><p>{row.submission_note}</p>{photoView(row.submissionPhotos)}{row.changes.map((c,i)=><p key={i}>{displayTime(c.before_due)} → {displayTime(c.after_due)} · {c.reason}</p>)}</>}</>}
  {action==='add'&&<><p>{w.eventHelp}</p>{dateField('eventDate',w.date)}{field('sourceKey',w.source)}<label>{w.participants}<div className="points-choices">{data.employees.filter(e=>e.id!==account?.employeeId).map(e=><label key={e.id}><input type="checkbox" checked={form.employeeIds.includes(e.id)} onChange={()=>change({employeeIds:form.employeeIds.includes(e.id)?form.employeeIds.filter(id=>id!==e.id):[...form.employeeIds,e.id]})}/>{e.employee_code} {e.name}</label>)}</div></label><label>{w.search}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="points-choices">{pointsRules.filter(r=>(r.code+' '+r.title[language]).toLowerCase().includes(search.toLowerCase())).map(r=><label key={r.code}><input type="checkbox" checked={form.ruleCodes.includes(r.code)} onChange={()=>change({ruleCodes:form.ruleCodes.includes(r.code)?form.ruleCodes.filter(c=>c!==r.code):[...form.ruleCodes,r.code]})}/>{r.code} {r.title[language]} · {r.kind==='disciplinary'?w.disciplinary:r.points}</label>)}</div><p>{w.selected}: {form.ruleCodes.join(', ')} · {form.ruleCodes.reduce((n,c)=>n+pointsRule(c).points,0)}</p><p>{w.monthlyAward}</p>{field('reason',w.reason,true)}{field('evidenceNote',w.evidence,true)}{photoField}{form.ruleCodes.includes('M02')&&<><p>{w.groupHelp}</p><label className="points-check"><input type="checkbox" checked={form.groupPhotoConfirmed} onChange={e=>change({groupPhotoConfirmed:e.target.checked})}/>{w.group}</label></>}{form.ruleCodes.includes('A02')&&<>{dateField('requestedAt',w.leaveRequested,'datetime-local')}{dateField('leaveStartsAt',w.leaveStarts,'datetime-local')}<label className="points-check"><input type="checkbox" checked={form.reasonConfirmed} onChange={e=>change({reasonConfirmed:e.target.checked})}/>{w.leaveCheck}</label></>}{form.ruleCodes.includes('F01')&&<>{dateField('arrivedAt',w.yardArrived,'datetime-local')}{dateField('checkedAt',w.yardChecked,'datetime-local')}</>}</>}
  {action==='taskAdd'&&<><p>{w.taskHelp}</p><label>{w.employee}<select value={form.employeeId} onChange={e=>change({employeeId:e.target.value})}><option value="">—</option>{data.employees.filter(e=>e.is_active&&e.id!==account?.employeeId).map(e=><option key={e.id} value={e.id}>{e.employee_code} {e.name}</option>)}</select></label><label>{w.kind}<select value={form.kind} onChange={e=>change({kind:e.target.value,ruleCode:{bill:'D02',cleaning:'H01',message:'C01'}[e.target.value]})}>{['bill','cleaning','message'].map(k=><option key={k} value={k}>{w[k]}</option>)}</select></label>{form.kind==='bill'&&<label>{w.rule}<select value={form.ruleCode} onChange={e=>change({ruleCode:e.target.value})}>{['D01','D02','D03','D04','D05','D06'].map(c=><option key={c} value={c}>{ruleTitle(c,language)}</option>)}</select></label>}{form.kind==='cleaning'?dateField('cleaningDate',w.cleaningDate):dateField('receivedAt',w.received,'datetime-local')}{form.ruleCode==='D06'&&dateField('deadlineAt',w.deadline,'datetime-local')}{form.ruleCode==='D05'&&<p>{w.correctionHelp}</p>}{field('sourceKey',w.source)}{field('description',w.description,true)}{field('evidenceNote',w.evidence,true)}{photoField}</>}
  {['appeal','review','void','reschedule','cancelTask','certify'].includes(action)&&<><p>{row.name} · {row.source_key||month}</p>{row.appeal_reason&&<p>{row.appeal_reason}</p>}{action==='review'&&photoView(row.appealPhotos)}{field('reason',w.reason,true)}</>}
  {action==='appeal'&&photoField}
  {action==='review'&&<label>{w.review}<select value={form.decision} onChange={e=>change({decision:e.target.value})}><option value="upheld">{w.upheld}</option><option value="overturned">{w.overturned}</option></select></label>}
  {action==='submit'&&<><p>{row.name} · {row.description}</p>{field('note',w.note,true)}{photoField}</>}
  {action==='reschedule'&&dateField('cleaningDate',w.cleaningDate)}
  {action==='certify'&&<><p>{w.certHelp}</p><label className="points-check"><input type="checkbox" checked={form.complete} onChange={e=>change({complete:e.target.checked})}/>{w.completeCheck}</label></>}
  {action==='finalize'&&<><p>{w.awardHelp}</p><p>{w.winner}: {row.items.filter(e=>row.winners.includes(e.id)).map(e=>e.name).join(' / ')||w.noWinners}</p></>}
  {!['details','appeal','submit'].includes(action)&&<label className="points-check"><input type="checkbox" checked={form.confirmed} onChange={e=>change({confirmed:e.target.checked})}/>{w.confirm}</label>}
  {action!=='details'&&<button className="points-primary" type="submit" disabled={blocked||isEmployeePreview()}>{w.save}</button>}
 </fieldset></form>{error&&<CenteredNotice onClose={()=>setError('')}>{error}</CenteredNotice>}</dialog>
}
