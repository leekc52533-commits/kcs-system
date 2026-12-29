const purchaseTimeFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuching',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
export function purchaseTime(value){
 const raw=String(value||'').trim();if(!raw)return ''
 const normalized=/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)?raw:raw.replace(' ','T')+'Z'
 const d=new Date(normalized);if(!Number.isFinite(d.getTime()))return ''
 return purchaseTimeFormatter.format(d)
}
const text=value=>value==null?'':String(value).trim()
const date=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(text(value));return m?`${m[3]}/${m[2]}/${m[1]}`:text(value)}
const money=value=>`RM ${(Number(value||0)/100).toFixed(2)}`
const entered=value=>{const time=text(value).match(/T(\d{2}:\d{2})/)?.[1];return time?`${date(value)} ${time}`:date(value)}
export const archiveKeys={
 ledger:['serviceDateLabel','employeeName','transactionTypeLabel','amountLabel','paymentChannel','ledgerReference','description','createdBy','createdAtLabel','receiptLabel'],
 expense:['expenseNumber','correctionStatus','serviceDateLabel','expenseTypeLabel','employeeName','category','description','amountLabel','paymentMethod','referenceNumber','vehiclePlate','odometerKm','companyName','tinNumber','remarks','createdBy','createdAtLabel','receiptLabel','paymentProofLabel'],
 purchase:['serviceDateLabel','billNumber','issuedTime','paymentMethod','customerName','branchName','issuedBy','crew','car','totalLabel','proofLabel','customerReceipt','statusLabel']
}
// Compare legacy PYYYYMMDD and current PYYMMDD numbers on the same date scale.
// This is a sort key only: stored numbers and exact-match filters stay unchanged.
function purchaseNumberSortKey(value){
 const raw=text(value),match=/^P(\d{8}|\d{6})-(\d+)$/i.exec(raw)
 if(!match)return raw
 return `P${match[1].length===6?'20':''}${match[1]}-${match[2]}`
}
export function archiveValue(kind,row,key,sort=false){
 if(!archiveKeys[kind]?.includes(key))return ''
 if(kind==='purchase'&&sort&&['billNumber','customerReceipt'].includes(key))return purchaseNumberSortKey(row.billNumber)
 if(key==='expenseNumber')return row.documentNumber||(row.recordKey?`EXP-${row.expenseType==='employee'?'E':'A'}-${String(row.sourceId).padStart(6,'0')}`:'')
 if(key==='correctionStatus'){const count=Number(row.totalCorrectionCount??row.correctionCount??0);return sort?count:count?'Corrected':'Unchanged'}
 if(key==='serviceDateLabel')return sort?text(row.serviceDate):date(row.serviceDate)
 if(key==='issuedTime')return purchaseTime(row.issuedAt)
 if(key==='createdAtLabel')return sort?text(row.createdAt):entered(row.createdAt)
 if(key==='transactionTypeLabel')return ({opening_balance:'Opening Balance',top_up:'Top Up',cash_purchase:'Cash Purchase',expense:'Expense',reversal:'Reversal',adjustment:'Adjustment'})[row.transactionType]||text(row.transactionType)
 if(key==='ledgerReference')return text(row.billNumber||row.referenceNumber)
 if(key==='amountLabel')return sort?Number(row.amountCents):money(row.amountCents)
 if(key==='totalLabel')return sort?Number(row.totalCents):money(row.totalCents)
 if(key==='odometerKm')return row.odometerKm==null?'':sort?Number(row.odometerKm):text(row.odometerKm)
 if(key==='expenseTypeLabel')return row.expenseType==='admin'?'Admin Expense':'Employee Expense'
 if(key==='customerReceipt')return text(row.billNumber)
 if(key==='receiptLabel')return (row.expenseType?(row.hasReceipt??row.hasProof):row.hasProof)?'Uploaded':'Missing'
 if(key==='paymentProofLabel')return row.hasPaymentProof?'Uploaded':'Missing'
 if(key==='proofLabel')return row.proofId?'Uploaded':row.paymentMethod==='Credit'?'Not required':'Missing'
 if(key==='statusLabel')return row.status==='voided'?'Voided':'Issued'
 if(key==='car')return text(row.registrationNumber||row.vehicleCode)
 return text(row[key])
}
export const archiveHistoryKeys={ledger:['serviceDateLabel','createdAtLabel','ledgerReference'],expense:['expenseNumber','serviceDateLabel','createdAtLabel','referenceNumber'],purchase:['serviceDateLabel','billNumber','customerReceipt']}
export function hasArchiveHistorySelection(kind,query={}){let c=query.columns;try{if(typeof c==='string')c=JSON.parse(c)}catch{c={}}return (kind==='purchase'&&Object.hasOwn(c||{},'serviceDateLabel')&&c.serviceDateLabel===null)||(archiveHistoryKeys[kind]||[]).some(k=>Array.isArray(c?.[k]))}
export function applyArchiveColumns(kind,rows,query={}){
 let selected={}
 try{const parsed=typeof query.columns==='string'?JSON.parse(query.columns):query.columns;if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))selected=parsed}catch{}
 const historical=archiveHistoryKeys[kind]||[],allRows=rows
 if(query.exportRange==='1'||!hasArchiveHistorySelection(kind,query))rows=rows.filter(r=>(!(query._rangeFrom||query.from)||r.serviceDate>=(query._rangeFrom||query.from))&&(!query._rangeToExclusive||r.serviceDate<query._rangeToExclusive)&&(!query.to||r.serviceDate<=query.to))
 const keys=archiveKeys[kind],collator=new Intl.Collator('en',{numeric:true,sensitivity:'base'})
 const filterOptions=Object.fromEntries(keys.map(key=>[key,[...new Set(['',...(historical.includes(key)?allRows:rows).map(row=>text(archiveValue(kind,row,key)))])].sort((a,b)=>collator.compare(a,b))]))
 for(const key of historical.filter(k=>k.endsWith('Label'))){const source=new Map(allRows.map(r=>[text(archiveValue(kind,r,key)),text(archiveValue(kind,r,key,true))]));filterOptions[key].sort((a,b)=>['serviceDateLabel','createdAtLabel'].includes(key)?(a===''?(b===''?0:1):b===''?-1:collator.compare(source.get(b)||'',source.get(a)||'')):collator.compare(source.get(a)||'',source.get(b)||''))}
 if(kind==='purchase')for(const key of ['billNumber','customerReceipt'])filterOptions[key].sort((a,b)=>collator.compare(purchaseNumberSortKey(a),purchaseNumberSortKey(b)))
 const sets=keys.filter(key=>Array.isArray(selected[key])).map(key=>[key,new Set(selected[key].filter(v=>typeof v==='string'))])
 const items=rows.filter(row=>sets.every(([key,set])=>set.has(text(archiveValue(kind,row,key)))))
 if(keys.includes(query.sortKey)&&['asc','desc'].includes(query.sortDirection)){
  const sign=query.sortDirection==='desc'?-1:1,key=query.sortKey
  items.sort((a,b)=>{const x=archiveValue(kind,a,key,true),y=archiveValue(kind,b,key,true);return sign*(x===''?(y===''?0:-1):y===''?1:typeof x==='number'&&typeof y==='number'?x-y:collator.compare(String(x),String(y)))})
 }
 return{items,filterOptions}
}
