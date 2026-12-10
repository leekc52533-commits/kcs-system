// Validate one explicit report for every current unfinished stop, on both submission paths.
export function attachWorkCloseReasons(stops,reasons){
 const invalid=()=>{throw Object.assign(Error('WORK_CLOSE_REASON'),{code:'WORK_CLOSE_REASON',statusCode:400})}
 if(!Array.isArray(reasons)||reasons.length!==stops.length)invalid()
 const byId=new Map()
 for(const row of reasons){
  if(!row||!Number.isInteger(row.stopId)||byId.has(row.stopId)||typeof row.reason!=='string')invalid()
  const reason=row.reason.trim()
  if(!reason||reason.length>500)invalid()
  byId.set(row.stopId,reason)
 }
 if(stops.some(s=>!byId.has(s.id)))invalid()
 return stops.map(s=>({...s,driverReason:byId.get(s.id)}))
}
