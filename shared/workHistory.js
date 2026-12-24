import {addCalendarDays,kuchingDate} from './kuchingTime.js'

// SQLite timestamps are UTC; service/follow-up dates are already local dates.
export function historyDate(value){
 if(!value)return ''
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value
 const text=String(value),instant=new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)?text:text.replace(' ','T')+'Z')
 return Number.isNaN(instant.getTime())?'':kuchingDate(instant)
}
export const memoDate=row=>row.due_date||historyDate(row.created_at)
export const appointmentDate=row=>row.scheduledDate||row.requestedCollectionDate||historyDate(row.createdAt)
export const recentWorkDate=(date,today=kuchingDate())=>Boolean(date)&&date>=addCalendarDays(today,-1)&&date<=today
export const pendingAppointment=row=>!['completed','rejected','cancelled'].includes(row.status)&&row.completionStatus!=='completed'

export function workHistoryRows(memos=[],appointments=[],closures={}){
 return [
  ...memos.map(r=>({key:'memo-'+r.id,type:'memo',date:memoDate(r),status:r.completed_at?'completed':'pending',subject:r.customer||'',detail:r.note,person:r.created_by||'',reviewedBy:r.completed_by||'',reviewedDate:historyDate(r.completed_at),source:r})),
  ...appointments.map(r=>({key:'appointment-'+r.id,type:'appointment',date:appointmentDate(r),status:r.completionStatus==='completed'?'completed':r.status,subject:[...new Set([r.customerName||r.temporaryCustomerName,r.branchName].filter(Boolean))].join(' / '),detail:[r.specialRequirement,r.remark].filter(Boolean).join(' · '),person:r.createdBy||'',reviewedBy:r.approvedBy||'',reviewedDate:historyDate(r.approvedAt),source:r})),
  ...(closures.items||[]).map(r=>closureRow(r,'pending')),
  ...(closures.history||[]).map(r=>closureRow(r,r.status||'approved')),
  ...(closures.unreported||[]).map(r=>({...closureRow(r,'unreported'),key:'unreported-'+r.tripId}))
 ].sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key,undefined,{numeric:true}))
}
function closureRow(r,status){return {key:'close-'+r.id,type:'close',date:r.date,status,subject:[r.driverName,r.plate].filter(Boolean).join(' · '),detail:[r.reason,...(r.reportedStops||r.stops||[]).map(s=>[s.branchCode,s.name,s.driverReason].filter(Boolean).join(' · '))].filter(Boolean).join('\n'),person:r.driverName||'',reviewedBy:r.reviewedBy||'',reviewedDate:historyDate(r.reviewedAt),source:r}}

export function filterWorkHistory(rows,filters,sort){
 const visible=rows.filter(r=>Object.entries(filters).every(([key,values])=>values==null||values.includes(String(r[key]||''))))
 if(sort?.key)visible.sort((a,b)=>String(a[sort.key]||'').localeCompare(String(b[sort.key]||''),undefined,{numeric:true})*(sort.direction==='desc'?-1:1)||a.key.localeCompare(b.key,undefined,{numeric:true}))
 return visible
}
