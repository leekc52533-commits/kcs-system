import {recentWorkDate} from '../shared/workHistory.js'
import {kuchingDate} from '../shared/kuchingTime.js'
import WorkCloseCollection from './WorkCloseCollection.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import CenteredNotice from './CenteredNotice.jsx'
import {useCallback,useEffect,useState} from 'react'
import {apiRequest,isEmployeePreview} from './apiClient.js'
import {useI18n} from './i18n.jsx'
import OutsideCloseDetails from './OutsideCloseDetails.jsx'
import './WorkClose.css'
const words={
 zh:{title:'申请结束今日工作',queue:'结束工作申请',history:'已批准记录',hint:'请为每一家未完成客户选择原因；选择其他原因时须填写说明。全部填好后才能提交，由主管直接批准结束。',reason:'原因（必填）',send:'提交申请',refresh:'刷新',pending:'已申请，等待主管批准',approved:'主管已批准结束行程',rejected:'申请已退回',protected:'已有记录的未完成客户',proof:'缺现金付款凭证',bill:'已有单据',work:'已有收货或凭证记录',approval:'另有待审批申请',inactive:'客户未启用',remaining:'未完成客户',empty:'没有未完成客户',review:'查看客户记录（可选）',approve:'批准结束',saved:'已批准结束行程',failed:'未能完成，请刷新后重试。原申请与记录仍保留。',stale:'记录已变化，请刷新后重新核对。',required:'请为每一家未完成客户填写原因。',notice:'批准只结束行程，未收客户及原单据保留；不会自动计为已收货。',load:'正在读取…',trip:'行程'},
 en:{title:'Request to finish today’s work',queue:'Finish-work requests',history:'Approved requests',hint:'Choose a reason for every unfinished customer. Add a note when selecting Other reason. Submit after all reasons are complete; management can then approve ending the trip.',reason:'Reason (required)',send:'Submit request',refresh:'Refresh',pending:'Requested — awaiting management approval',approved:'Management approved ending the trip',rejected:'Request rejected',protected:'Unfinished customers with records',proof:'Cash payment proof missing',bill:'Bill exists',work:'Collection or evidence exists',approval:'Another approval is pending',inactive:'Inactive customer',remaining:'Unfinished customers',empty:'No unfinished customers',review:'View customer records (optional)',approve:'Approve ending trip',saved:'Trip closure approved',failed:'Unable to finish. Refresh and try again. The request and records are retained.',stale:'Records changed. Refresh and review them again.',required:'Enter a reason for every unfinished customer.',notice:'Approval only ends the trip. Uncollected customers and original bills are retained; they are not automatically counted as collected.',load:'Loading…',trip:'Trip'},
 ms:{title:'Mohon tamat kerja hari ini',queue:'Permohonan tamat kerja',history:'Rekod diluluskan',hint:'Pilih sebab bagi setiap pelanggan belum selesai. Isi catatan jika memilih Sebab lain. Hantar selepas semua sebab lengkap; pengurusan kemudian boleh meluluskan tamat perjalanan.',reason:'Sebab (wajib)',send:'Hantar permohonan',refresh:'Muat semula',pending:'Telah dimohon — menunggu kelulusan pengurusan',approved:'Pengurusan meluluskan tamat perjalanan',rejected:'Permohonan ditolak',protected:'Pelanggan belum selesai dengan rekod',proof:'Bukti bayaran tunai belum dimuat naik',bill:'Bil sudah ada',work:'Rekod kutipan atau bukti sudah ada',approval:'Permohonan lain menunggu kelulusan',inactive:'Pelanggan tidak aktif',remaining:'Pelanggan belum selesai',empty:'Tiada pelanggan belum selesai',review:'Lihat rekod pelanggan (pilihan)',approve:'Luluskan tamat perjalanan',saved:'Tamat perjalanan diluluskan',failed:'Tidak dapat diselesaikan. Muat semula dan cuba lagi. Permohonan dan rekod dikekalkan.',stale:'Rekod berubah. Muat semula dan semak lagi.',required:'Isi sebab bagi setiap pelanggan belum selesai.',notice:'Kelulusan hanya menamatkan perjalanan. Pelanggan belum dikutip dan bil asal dikekalkan; pelanggan tidak dikira sebagai telah dikutip secara automatik.',load:'Memuatkan…',trip:'Perjalanan'}}
const errorText=(e,w)=>({WORK_CLOSE_STALE:w.stale,WORK_CLOSE_REASON:w.required}[e.code]||(e.code?.startsWith('WORK_CLOSE_')?w.failed:e.message||w.failed))
function StopList({rows,w}){return rows.map(s=><p key={s.id}><b data-i18n-raw>{s.branchCode} · {s.name}</b>{s.issue&&<> — {w[s.issue]}</>}</p>)}
const priorWords={
 zh:['先完成之前的行程','请为每一位未收客户填原因。提交后即可进入今天已批准的路线。','未收原因','稍后返回','提交未完成原因','本趟没有未处理客户，请确认完成。','完成本趟行程','待司机补交','提交未完成，请刷新后重试。'],
 ms:['Tutup perjalanan terdahulu','Isi sebab bagi setiap pelanggan yang belum dikutip. Selepas dihantar, laluan hari ini yang diluluskan boleh dibuka.','Sebab belum dikutip','Kembali kemudian','Hantar sebab hentian belum selesai','Tiada hentian tertunggak. Sahkan perjalanan selesai.','Selesaikan perjalanan','Menunggu laporan pemandu','Gagal menghantar. Muat semula dan cuba lagi.'],
 en:['Close previous trip','Give a reason for each uncollected stop. Submit to open today’s approved route.','Reason not collected','Return later','Submit reasons for unfinished stops','No outstanding stops. Confirm trip completion.','Complete trip','Awaiting driver report','Submission not confirmed. Refresh and try again.']
}
const closeChoices={
 zh:['选择实际情况','没有再返回收货','来不及去收货','其他原因','已收货：补开或核对放账单','确认已收货并完成此站'],
 ms:['Pilih keadaan sebenar','Tidak kembali untuk kutipan','Tidak sempat pergi','Sebab lain','Sudah dikutip: keluarkan atau semak bil kredit','Sahkan kutipan dan selesaikan hentian'],
 en:['Select what happened','Did not return to collect','Ran out of time','Other reason','Collected: issue or check Credit bill','Confirm collection and finish stop']
}
export function PreviousTripClose({trip,refresh,BillingPanel}){
 const {language}=useI18n(),w=priorWords[language]||priorWords.en,c=closeChoices[language]||closeChoices.en
 const [choices,setChoices]=useState({}),[notes,setNotes]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const reason=id=>({returned:c[1],time:c[2],other:notes[id]?.trim()})[choices[id]]||''
 const send=async e=>{e.preventDefault();if(busy||isEmployeePreview()||trip.stops.some(s=>!reason(s.id)))return;setBusy(true);setError('')
  try{await apiRequest('/api/mobile/trips/'+trip.tripId+'/previous-close',{method:'POST',body:JSON.stringify({reasons:trip.stops.map(s=>({stopId:s.id,reason:reason(s.id)}))})});await refresh()}catch{setError(w[8])}finally{setBusy(false)}}
 return <section className="mobile-card work-close"><h2>{w[0]}</h2><p>{formatDateDisplay(trip.date)} · {trip.plate} · #{trip.tripNumber}</p><p>{trip.stops.length?w[1]:w[5]}</p>
  {trip.stops.map(s=><details key={s.id} className="work-close-row"><summary>{s.branchCode} · {s.name}{s.deferred?' · '+w[3]:''}</summary>
   <label>{c[0]}<select value={choices[s.id]||''} disabled={busy} onChange={e=>setChoices({...choices,[s.id]:e.target.value})}><option value="">{c[0]}</option><option value="returned">{c[1]}</option><option value="time">{c[2]}</option><option value="other">{c[3]}</option>{!!s.credit&&<option value="bill">{c[4]}</option>}</select></label>
   {choices[s.id]==='other'&&<label>{w[2]}<textarea required maxLength={500} value={notes[s.id]||''} onChange={e=>setNotes({...notes,[s.id]:e.target.value})}/></label>}
   {choices[s.id]==='bill'&&!!s.credit&&BillingPanel&&<BillingPanel stop={s} priorClose confirmLabel={c[5]} onChanged={refresh}/>}
  </details>)}
  <form onSubmit={send}>{error&&<p role="alert">{error}</p>}<button className="primary-mobile" disabled={busy||isEmployeePreview()||trip.stops.some(s=>!reason(s.id))}>{trip.stops.length?w[4]:w[6]}</button></form></section>
}
export function WorkCloseRequest({tripId,onSaved}){
 const readOnly=isEmployeePreview()
 const{language}=useI18n(),w=words[language]||words.en,c=closeChoices[language]||closeChoices.en
 const[data,setData]=useState(null),[choices,setChoices]=useState({}),[notes,setNotes]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const remaining=(data?.stops||[]).filter(s=>!['completed','cancelled'].includes(s.status))
 const reason=id=>({returned:c[1],time:c[2],other:notes[id]?.trim()})[choices[id]]||''
 const canEdit=!readOnly&&data?.tripStatus==='in_progress'&&data?.request?.status!=='pending'
 const missing=remaining.some(s=>!reason(s.id))
 const load=async()=>{setBusy(true);setError('');try{setData(await apiRequest(`/api/mobile/trips/${tripId}/work-close`));setError('')}catch(e){setError(errorText(e,w))}finally{setBusy(false)}}
 const submit=async e=>{e.preventDefault();if(!canEdit||busy||missing)return;setBusy(true);setError('')
  const reasons=remaining.map(s=>({stopId:s.id,reason:reason(s.id)}))
  try{
   const result=await apiRequest(`/api/mobile/trips/${tripId}/work-close`,{method:'POST',body:JSON.stringify({version:data.version,reasons})})
   setData(current=>({...current,request:{...result,status:'pending',reportedStops:remaining.map(s=>({...s,driverReason:reason(s.id)}))}}))
   setChoices({});setNotes({});await load();onSaved?.()
  }catch(e){setError(errorText(e,w))}finally{setBusy(false)}
 }
 return <OutsideCloseDetails className="work-close" busy={busy} dirty={Object.keys(choices).length>0||Object.values(notes).some(Boolean)} onToggle={e=>{if(e.currentTarget.open&&!data&&!busy)void load()}}><summary>{w.title}</summary><p>{w.hint}</p>{error&&<CenteredNotice>{error}</CenteredNotice>}<button type="button" data-preview-safe disabled={busy} onClick={load}>{w.refresh}</button>{!data?(busy?<p>{w.load}</p>:null):<>
  {data.request&&<><p role="status">{w[data.request.status]}{data.request.reviewReason&&<> · <span data-i18n-raw>{data.request.reviewReason}</span></>}</p>{data.request.reason&&<p data-i18n-raw>{data.request.reason}</p>}{data.request.reportedStops?.map(s=><p key={s.id} data-i18n-raw>{s.branchCode} · {s.name}：{s.driverReason}</p>)}</>}
  <h4>{w.remaining} ({remaining.length})</h4>{!remaining.length&&<p>{w.empty}</p>}
  {canEdit?<form onSubmit={submit}>
   {remaining.map(s=><div className="work-close-row" key={s.id} data-stop-id={s.id}>
    <p><b data-i18n-raw>{s.branchCode} · {s.name}</b>{s.issue&&<> — {w[s.issue]}</>}</p>
    <label>{c[0]}<select required value={choices[s.id]||''} disabled={busy} onChange={e=>setChoices(current=>({...current,[s.id]:e.target.value}))}><option value="">{c[0]}</option><option value="returned">{c[1]}</option><option value="time">{c[2]}</option><option value="other">{c[3]}</option></select></label>
    {choices[s.id]==='other'&&<label>{w.reason}<textarea required maxLength={500} value={notes[s.id]||''} disabled={busy} onChange={e=>setNotes(current=>({...current,[s.id]:e.target.value}))}/></label>}
   </div>)}
   <button disabled={busy||missing}>{w.send}</button>
  </form>:<StopList rows={remaining} w={w}/>}
 </>}</OutsideCloseDetails>
}

function Review({item,onSaved,onRefresh,w,onBusyChange}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[childBusy,setChildBusy]=useState(false)
 useEffect(()=>{onBusyChange?.(busy||childBusy);return()=>onBusyChange?.(false)},[busy,childBusy,onBusyChange])
 const reload=async()=>{setBusy(true);setError('');try{await onRefresh()}catch(e){setError(errorText(e,w))}finally{setBusy(false)}}
 const approve=async()=>{if(busy)return;setBusy(true);setError('');try{await apiRequest('/api/dispatch/work-close/'+item.id,{method:'POST',body:JSON.stringify({decision:'approved',version:item.version})});await onSaved()}catch(e){setError(errorText(e,w))}finally{setBusy(false)}}
 return <div className="work-close"><p>{w.notice}</p>{error&&<CenteredNotice>{error}</CenteredNotice>}
  <button type="button" disabled={busy} onClick={approve}>{w.approve}</button>
  <button type="button" disabled={busy} onClick={reload}>{w.refresh}</button>
  {!!item.stops.length&&<OutsideCloseDetails busy={busy}><summary>{w.review} ({item.stops.length})</summary><StopList rows={item.stops} w={w}/>{item.stops.filter(s=>['bill','proof'].includes(s.issue)).map(s=><WorkCloseCollection key={s.id} requestId={item.id} stop={s} onSaved={reload} onBusyChange={setChildBusy}/>)}</OutsideCloseDetails>}
 </div>
}
export function WorkCloseRecord({item,onSaved,onRefresh,status='pending',onBusyChange}){
 const {language}=useI18n(),w=words[language]||words.en
 return <article><h4 data-i18n-raw>{item.driverName} · {item.plate}</h4><p>{formatDateDisplay(item.date)} · {w.trip} #{item.tripId}</p>
 {status==='unreported'?<><p>{(priorWords[language]||priorWords.en)[7]}</p>{item.stops?.map(s=><p key={s.id} data-i18n-raw>{s.branchCode} · {s.name}</p>)}</>:<><p data-i18n-raw>{item.reason}</p>{item.reportedStops?.map(s=><p key={s.id} data-i18n-raw>{s.branchCode} · {s.name}：{s.driverReason}</p>)}{status==='pending'?<Review item={item} onSaved={onSaved} onRefresh={onRefresh} w={w} onBusyChange={onBusyChange}/>:<><p>{w[status]}</p>{item.reviewReason&&<p data-i18n-raw>{item.reviewReason}</p>}</>}</>}
 </article>
}
export function WorkCloseApprovals({onSaved,today=kuchingDate()}){
 const{language}=useI18n(),w=words[language]||words.en,[data,setData]=useState({items:[]}),[error,setError]=useState(''),[message,setMessage]=useState('')
 const load=useCallback(async()=>{try{setData(await apiRequest('/api/dispatch/work-close'));setError('')}catch{setError('failed')}},[])
 useEffect(()=>{void load();const timer=setInterval(load,15000);return()=>clearInterval(timer)},[load])
 const saved=async()=>{setMessage(w.saved);await load();onSaved?.()}
 const items=data.items.filter(r=>recentWorkDate(r.date,today)),unreported=(data.unreported||[]).filter(r=>recentWorkDate(r.date,today)),count=new Set([...items,...unreported].map(r=>r.tripId)).size
 if(!count)return <>{error&&<CenteredNotice>{w[error]}</CenteredNotice>}{message&&<CenteredNotice>{message}</CenteredNotice>}</>
 return <section className="dashboard-approvals work-close"><h3>{w.queue} ({count})</h3>{error&&<CenteredNotice>{w[error]}</CenteredNotice>}{message&&<CenteredNotice>{message}</CenteredNotice>}
 {unreported.map(r=><WorkCloseRecord key={'unreported-'+r.tripId} item={r} status="unreported"/>)}
 {items.map(r=><WorkCloseRecord key={r.id} item={r} onSaved={saved} onRefresh={load}/>)}</section>
}
