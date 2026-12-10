import {createHash} from 'node:crypto'
import {withImmediateTransaction} from './branchServiceDateGuard.mjs'
import {refreshAlert} from './cashFloatService.mjs'
import {isFullAdministrator} from './fullAdministratorAccess.mjs'
import {validWeight,validUnitPrice} from '../shared/measurePrecision.js'

const reject=(code,statusCode=400)=>{throw Object.assign(new Error(code),{code,statusCode})}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')

// The current bill and its cash debit remain the canonical values used by reports
// and voids. Every correction retains their complete original values here.
export function ensureDocumentCorrectionSchema(db){
 db.exec(`CREATE TABLE IF NOT EXISTS purchase_bill_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purchase_bill_id INTEGER NOT NULL REFERENCES purchase_bills(id),
  account_id INTEGER NOT NULL REFERENCES auth_accounts(id),
  actor_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  request_key TEXT NOT NULL UNIQUE,
  payload_hash TEXT NOT NULL,
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL,
  created_at TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS purchase_bill_corrections_bill_idx ON purchase_bill_corrections(purchase_bill_id,id);
 CREATE TRIGGER IF NOT EXISTS purchase_bill_corrections_no_update BEFORE UPDATE ON purchase_bill_corrections BEGIN SELECT RAISE(ABORT,'Purchase correction history cannot be changed'); END;
 CREATE TRIGGER IF NOT EXISTS purchase_bill_corrections_no_delete BEFORE DELETE ON purchase_bill_corrections BEGIN SELECT RAISE(ABORT,'Purchase correction history cannot be deleted'); END;`)
}

function authorize(db,account){
 if(!isFullAdministrator(db,account))reject('DOC_CORRECTION_ACCESS',403)
 return db.prepare('SELECT a.id,a.employee_id employeeId,a.username,e.name FROM auth_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.id=?').get(account.id)
}

function snapshot(db,billId){
 const bill=db.prepare('SELECT * FROM purchase_bills WHERE id=?').get(Number(billId))
 if(!bill)reject('DOC_CORRECTION_NOT_FOUND',404)
 const items=db.prepare('SELECT * FROM purchase_bill_items WHERE purchase_bill_id=? ORDER BY id').all(bill.id)
 const ledger=db.prepare('SELECT * FROM cash_float_transactions WHERE purchase_bill_id=?').get(bill.id)||null
 const reversals=ledger?db.prepare('SELECT * FROM cash_float_transactions WHERE reversed_transaction_id=? ORDER BY id').all(ledger.id):[]
 const stop=bill.dispatch_stop_id?db.prepare('SELECT * FROM dispatch_stops WHERE id=?').get(bill.dispatch_stop_id)||null:null
 const proofs=db.prepare('SELECT * FROM purchase_payment_proofs WHERE purchase_bill_id=? ORDER BY id').all(bill.id)
 const voidRequests=db.prepare('SELECT id,status FROM purchase_bill_void_requests WHERE purchase_bill_id=? ORDER BY id').all(bill.id)
 return {bill,items,ledger,reversals,stop,proofs,voidRequests}
}

function assertCorrectable(current){
 if(current.bill.status!=='issued'||!current.items.length||current.voidRequests.some(x=>x.status==='pending'))reject('DOC_CORRECTION_STATE',409)
 const {bill,ledger,reversals}=current
 if(ledger&&(bill.payment_method!=='Cash'||ledger.transaction_type!=='cash_purchase'||ledger.amount_cents!==-bill.total_cents||ledger.employee_id!==bill.driver_employee_id||ledger.service_date!==bill.service_date||ledger.voided_at||reversals.length))reject('DOC_CORRECTION_CASH_CONFLICT',409)
}

function publicSnapshot(current){
 const b=current.bill
 return {bill:{id:b.id,billNumber:b.bill_number,serviceDate:b.service_date,customerName:b.customer_name_snapshot,branchName:b.branch_name_snapshot,branchCode:b.branch_code_snapshot,driverName:b.driver_name_snapshot,registrationNumber:b.registration_number_snapshot,paymentMethod:b.payment_method,weightMethod:b.weight_method,printChoice:b.print_choice,status:b.status,subtotalCents:b.subtotal_cents,totalCents:b.total_cents,paymentProofId:current.proofs?.[0]?.id||null},
  items:current.items.map(i=>({id:i.id,productId:i.product_id,productName:i.product_name_snapshot,productCode:i.product_code_snapshot,unit:i.unit_snapshot,quantity:i.quantity,unitPrice:(i.unit_price_mills??i.unit_price_cents*10)/1000,lineTotalCents:i.line_total_cents}))}
}

function revision(db,id){return db.prepare('SELECT COALESCE(MAX(id),0) revision FROM purchase_bill_corrections WHERE purchase_bill_id=?').get(id).revision}

export function getPurchaseCorrection(billId,account,db){
 authorize(db,account);ensureDocumentCorrectionSchema(db)
 const current=snapshot(db,billId);assertCorrectable(current)
 const version=revision(db,current.bill.id)
 const history=db.prepare('SELECT * FROM purchase_bill_corrections WHERE purchase_bill_id=? ORDER BY id DESC LIMIT 100').all(current.bill.id).map(row=>{
  const before=JSON.parse(row.before_json),after=JSON.parse(row.after_json)
  return {id:row.id,actorName:row.actor_name,reason:row.reason,createdAt:row.created_at,beforeTotalCents:before.bill.total_cents,afterTotalCents:after.bill.total_cents,before:publicSnapshot(before),after:publicSnapshot(after)}
 })
 return {...publicSnapshot(current),reviewToken:hash({revision:version,...current}),revision:version,history,cash:{recorded:Boolean(current.ledger),amountCents:current.ledger?.amount_cents??null,balanceCents:current.ledger?db.prepare('SELECT COALESCE(SUM(amount_cents),0) balance FROM cash_float_transactions WHERE employee_id=?').get(current.ledger.employee_id).balance:null}}
}

function correctedItems(payload,current){
 if(!Array.isArray(payload.items)||payload.items.length!==current.items.length||payload.items.length>20)reject('DOC_CORRECTION_INVALID')
 const supplied=new Map()
 for(const item of payload.items){
  if(!item||!Number.isSafeInteger(item.id)||supplied.has(item.id)||Object.keys(item).some(key=>!['id','quantity','unitPrice'].includes(key))||!validWeight(item.quantity)||Number(item.quantity)>1000000||!validUnitPrice(item.unitPrice))reject('DOC_CORRECTION_INVALID')
  supplied.set(item.id,item)
 }
 return current.items.map(original=>{
  const input=supplied.get(original.id);if(!input)reject('DOC_CORRECTION_INVALID')
  const quantity=Number(input.quantity),mills=Math.round(Number(input.unitPrice)*1000)
  const total=Number((BigInt(Math.round(quantity*100))*BigInt(mills)+500n)/1000n)
  if(!Number.isSafeInteger(total))reject('DOC_CORRECTION_INVALID')
  return {...original,quantity,unit_price_mills:mills,unit_price_cents:Math.max(1,Math.round(mills/10)),line_total_cents:total}
 })
}

export function correctPurchaseBill(billId,payload,account,db){
 const actor=authorize(db,account);ensureDocumentCorrectionSchema(db)
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(key=>!['reviewToken','requestKey','reason','confirmed','confirmedCashPayment','items','weightMethod','printChoice'].includes(key)))reject('DOC_CORRECTION_INVALID')
 const reason=typeof payload.reason==='string'?payload.reason.trim():'',requestKey=String(payload.requestKey||'')
 if(!reason||reason.length>500||payload.confirmed!==true)reject('DOC_CORRECTION_REASON')
 if(!/^[a-zA-Z0-9-]{16,80}$/.test(requestKey)||!['on_site','factory','estimated'].includes(payload.weightMethod)||!['print','no_print'].includes(payload.printChoice)||!/^[a-f0-9]{64}$/.test(String(payload.reviewToken||'')))reject('DOC_CORRECTION_INVALID')
 const fingerprint=hash({billId:Number(billId),...payload,reason})
 return withImmediateTransaction(db,()=>{
  // Check again inside the write transaction; a revoked administrator cannot save.
  authorize(db,account)
  const previous=db.prepare('SELECT * FROM purchase_bill_corrections WHERE request_key=?').get(requestKey)
  if(previous){
   if(previous.account_id!==actor.id||previous.purchase_bill_id!==Number(billId)||previous.payload_hash!==fingerprint)reject('DOC_CORRECTION_DUPLICATE',409)
   const after=JSON.parse(previous.after_json)
   return {id:after.bill.id,billNumber:after.bill.bill_number,totalCents:after.bill.total_cents,correctionId:previous.id,idempotent:true}
  }
  const before=snapshot(db,billId);assertCorrectable(before)
  if(payload.reviewToken!==hash({revision:revision(db,before.bill.id),...before}))reject('DOC_CORRECTION_REVIEW',409)
  const items=correctedItems(payload,before),total=items.reduce((sum,i)=>sum+i.line_total_cents,0)
  if(!Number.isSafeInteger(total))reject('DOC_CORRECTION_INVALID')
  const quantityChanged=items.some((item,i)=>item.quantity!==before.items[i].quantity)
  const changed=quantityChanged||items.some((item,i)=>item.unit_price_mills!==(before.items[i].unit_price_mills??before.items[i].unit_price_cents*10))||payload.weightMethod!==before.bill.weight_method||payload.printChoice!==before.bill.print_choice
  if(!changed)reject('DOC_CORRECTION_INVALID')
  const cashChanged=before.bill.payment_method==='Cash'&&total!==before.bill.total_cents
  if(cashChanged&&payload.confirmedCashPayment!==true)reject('DOC_CORRECTION_CASH_CONFIRM')
  if(before.ledger&&total<=0)reject('DOC_CORRECTION_INVALID')
  const when=new Date().toISOString()
  const update=db.prepare('UPDATE purchase_bill_items SET quantity=?,unit_price_mills=?,unit_price_cents=?,line_total_cents=? WHERE id=? AND purchase_bill_id=?')
  for(const i of items)update.run(i.quantity,i.unit_price_mills,i.unit_price_cents,i.line_total_cents,i.id,before.bill.id)
  db.prepare('UPDATE purchase_bills SET weight_method=?,print_choice=?,subtotal_cents=?,total_cents=?,updated_at=? WHERE id=?').run(payload.weightMethod,payload.printChoice,total,total,when,before.bill.id)
  if(before.ledger&&cashChanged){
   db.prepare('UPDATE cash_float_transactions SET amount_cents=? WHERE id=?').run(-total,before.ledger.id)
   refreshAlert(db,before.ledger.employee_id,when)
  }
  const kgItems=items.filter(i=>/kg|kilogram/i.test(String(i.unit_snapshot||'kg')))
  if(quantityChanged&&before.stop?.invoice_number===before.bill.bill_number&&kgItems.length){
   const weight=Math.round(kgItems.reduce((sum,i)=>sum+i.quantity,0)*100)/100
   db.prepare('UPDATE dispatch_stops SET collected_weight_kg=? WHERE id=? AND invoice_number=?').run(weight,before.stop.id,before.bill.bill_number)
  }
  const after=snapshot(db,before.bill.id)
  const result=db.prepare('INSERT INTO purchase_bill_corrections(purchase_bill_id,account_id,actor_name,reason,request_key,payload_hash,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(before.bill.id,actor.id,actor.name||actor.username,reason,requestKey,fingerprint,JSON.stringify(before),JSON.stringify(after),when)
  return {id:before.bill.id,billNumber:before.bill.bill_number,totalCents:total,correctionId:Number(result.lastInsertRowid),idempotent:false}
 })
}
