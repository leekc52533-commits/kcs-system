import {useCallback,useEffect,useRef,useState} from 'react'
import {apiRequest,isEmployeePreview} from './apiClient.js'
import {useI18n} from './i18n.jsx'
import CenteredNotice from './CenteredNotice.jsx'
import {formatDateDisplay} from './dateDisplay.js'
import {formatWeight} from '../shared/measurePrecision.js'
import {crewTicketWords} from '../shared/crewTicketWords.js'
export default function CrewTickets(){
 const {language}=useI18n(),w=crewTicketWords[language]||crewTicketWords.en
 const [number,setNumber]=useState(''),[found,setFound]=useState(null),[confirmed,setConfirmed]=useState(false),[items,setItems]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const request=useRef(0),alive=useRef(true)
 const load=useCallback(async()=>{try{const data=await apiRequest('/api/mobile/crew-tickets');if(alive.current)setItems(data.items)}catch(e){if(alive.current)setError(e.message)}},[])
 useEffect(()=>{alive.current=true;void load();const timer=setInterval(load,15000);return()=>{alive.current=false;clearInterval(timer)}},[load])
 const lookup=async event=>{event.preventDefault();if(busy||!number.trim())return;const ticket=++request.current;setBusy(true);setFound(null);setConfirmed(false);setError('');try{const data=await apiRequest('/api/mobile/crew-tickets/lookup?'+new URLSearchParams({ticketNumber:number.trim()}));if(alive.current&&ticket===request.current)setFound(data)}catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}}
 const save=async()=>{if(busy||!confirmed||!found?.canRegister||isEmployeePreview())return;setBusy(true);setError('');try{const result=await apiRequest('/api/mobile/crew-tickets/claim',{method:'POST',body:JSON.stringify({recordId:found.recordId,ticketNumber:found.ticketNumber,revision:found.revision,confirmed:true})});if(!alive.current)return;setFound(result);setConfirmed(false);await load();window.dispatchEvent(new Event('cargo-changed'))}catch(e){if(alive.current)setError(e.message)}finally{if(alive.current)setBusy(false)}}
 const card=ticket=><article className="cargo-card"><b data-i18n-raw>{ticket.ticketNumber}</b><p>{w.collection}: {formatDateDisplay(ticket.collectionDate)} · {w.delivery}: {formatDateDisplay(ticket.deliveryDate)}</p><p>{w.vehicle}: <span data-i18n-raw>{ticket.plate}</span> · {w.driver}: <span data-i18n-raw>{ticket.driverName}</span></p><p>{w.weight}: {formatWeight(ticket.weightKg)} kg · {w.settled}: {ticket.settledKg==null?w.unmatched:formatWeight(ticket.settledKg)+' kg'}</p><p role="status">{ticket.registered?w.registered:ticket.reviewRequired||ticket.ambiguous?w.review:ticket.paymentLocked?w.paid:w.pending}</p></article>
 return <section className="cargo-page"><h1>{w.title}</h1><p>{w.help}</p>{error&&<CenteredNotice key={error}>{error}</CenteredNotice>}<form onSubmit={lookup}><label>{w.number}<input aria-label={w.number} required maxLength={100} disabled={busy} value={number} autoComplete="off" autoCapitalize="characters" onChange={e=>{setNumber(e.target.value);setFound(null);setConfirmed(false);request.current++}}/></label><button disabled={busy||!number.trim()}>{busy?w.busy:w.lookup}</button></form>
 {found&&<>{card(found)}{found.canRegister&&<><label className="crew-ticket-confirm"><input type="checkbox" disabled={busy||isEmployeePreview()} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{w.confirm}</label><button disabled={busy||!confirmed||isEmployeePreview()} onClick={save}>{busy?w.busy:w.save}</button></>}</>}
 <h2>{w.history}</h2><button disabled={busy} onClick={()=>void load()}>{w.refresh}</button>{items===null?<p>{w.loading}</p>:!items.length?<p>{w.empty}</p>:items.map(ticket=><div key={ticket.recordId}>{card(ticket)}</div>)}</section>
}
