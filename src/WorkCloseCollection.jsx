import ProofViewer from './ProofViewer.jsx'
import {useEffect,useState} from 'react'
import {apiRequest} from './apiClient.js'
import {useI18n} from './i18n.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import OutsideCloseDetails from './OutsideCloseDetails.jsx'

const labels={
 zh:['查看原单据','确认已收货，补完成本站','已核对单据，确认这家客户已收货','核对说明（必填）','保存失败，请重新查看单据后重试。','请先处理待审批申请。','现金单缺付款凭证，请先补齐。','没有唯一有效单据，请先处理原单据。','记录已结束或申请已处理，请刷新审核。','单号','收货日期','开单时间','司机／车辆','付款方式','品项','数量','单价','金额','有效','已作废','查看付款凭证','确认会记录当前操作人和时间，不补写历史到达时间。','读取中…'],
 en:['View original bills','Confirm collected and complete stop','I checked the bill and confirm this customer was collected','Review note (required)','Save failed. Reopen the bills and try again.','Resolve pending approvals first.','Cash payment proof is missing. Add it first.','A single valid bill is required. Resolve the original bills first.','The stop or request has ended. Refresh the review.','Bill number','Service date','Issued at','Driver / vehicle','Payment method','Item','Quantity','Unit price','Amount','Issued','Voided','View payment proof','This records the current reviewer and time, without inventing a historical arrival.','Loading…'],
 ms:['Lihat bil asal','Sahkan kutipan dan lengkapkan hentian','Saya telah menyemak bil dan mengesahkan kutipan pelanggan ini','Catatan semakan (wajib)','Gagal menyimpan. Buka semula bil dan cuba lagi.','Selesaikan permohonan menunggu kelulusan dahulu.','Bukti bayaran tunai tiada. Lengkapkan dahulu.','Satu bil sah diperlukan. Selesaikan bil asal dahulu.','Hentian atau permohonan telah tamat. Muat semula semakan.','Nombor bil','Tarikh kutipan','Masa bil dikeluarkan','Pemandu / kenderaan','Kaedah bayaran','Item','Kuantiti','Harga seunit','Amaun','Dikeluarkan','Dibatalkan','Lihat bukti bayaran','Pengesahan merekod penyemak dan masa semasa tanpa mencipta waktu ketibaan lama.','Memuatkan…']
}
export default function WorkCloseCollection({requestId,stop,onSaved,onBusyChange}){
 const {language}=useI18n(),w=labels[language]||labels.en
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false)
 const url=`/api/dispatch/work-close/${requestId}/stops/${stop.id}/collection`
 const load=async()=>{setBusy(true);setError('');setData(null);setConfirmed(false);try{setData(await apiRequest(url))}catch{setError(w[4])}finally{setBusy(false)}}
 useEffect(()=>{onBusyChange?.(busy);return()=>onBusyChange?.(false)},[busy,onBusyChange])
 const save=async()=>{if(!confirmed||!reason.trim()||busy||data?.blocker)return;setBusy(true);setError('');try{await apiRequest(url,{method:'POST',body:JSON.stringify({version:data.version,reason,confirmedCollected:true})});await onSaved()}catch{setError(w[4]);setData(null);setConfirmed(false)}finally{setBusy(false)}}
 return <OutsideCloseDetails busy={busy} dirty={!!reason||confirmed} onToggle={e=>{if(e.currentTarget.open&&!data&&!busy)void load()}}>
  <summary>{w[0]} · <span data-i18n-raw>{stop.branchCode} · {stop.name}</span></summary>
  {busy&&<p role="status">{w[22]}</p>}{error&&<p role="alert">{error}</p>}
  {!busy&&!data&&<button type="button" onClick={load}>{w[0]}</button>}
  {data&&<>{data.bills.map(b=><article key={b.id}>
   <p data-i18n-raw><b>{b.customerName} · {b.branchName}</b></p>
   <p>{w[9]}: <span data-i18n-raw>{b.billNumber}</span> · {b.status==='issued'?w[18]:w[19]}</p>
   <p>{w[10]}: {formatDateDisplay(b.serviceDate)} · {w[11]}: {b.issuedAt}</p>
   <p>{w[12]}: <span data-i18n-raw>{b.driverName} · {b.plate}</span> · {w[13]}: {b.paymentMethod}</p>
   <div style={{overflowX:'auto'}}><table><thead><tr>{w.slice(14,18).map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{b.items.map((i,n)=><tr key={n}><td data-i18n-raw>{i.name}</td><td>{Number(i.quantity).toFixed(2)} {i.unit}</td><td>{Number(i.price).toFixed(3)}</td><td>RM {(i.totalCents/100).toFixed(2)}</td></tr>)}</tbody></table></div>
   <p>{w[17]}: RM {(b.totalCents/100).toFixed(2)}</p>
   {b.proofs.map(p=><p key={p.id}><ProofViewer url={`/api/purchase-bills/proofs/${p.id}`}>{w[20]}</ProofViewer></p>)}
  </article>)}
  {data.blocker?<p role="alert">{w[{approval:5,proof:6,bill:7,state:8}[data.blocker]]}</p>:<>
   <p>{w[21]}</p><label>{w[3]}<textarea maxLength={500} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
   <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>{w[2]}</label>
   <button type="button" disabled={busy||!confirmed||!reason.trim()} onClick={save}>{w[1]}</button>
  </>}
  </>}
 </OutsideCloseDetails>
}
