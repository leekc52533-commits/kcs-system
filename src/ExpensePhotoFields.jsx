import {useEffect,useRef,useState} from 'react'
import {useUi} from './i18n.jsx'
import ProofPhotoPicker from './ProofPhotoPicker.jsx'
import './ExpensePhotoFields.css'

// Separate busy flags prevent one picker from enabling submit while the other
// is still capturing or compressing. Failed saves leave both photos in the form.
export default function ExpensePhotoFields({form,setForm,disabled=false,onBusyChange}){
  const ui=useUi(),[busy,setBusy]=useState({proof:false,paymentProof:false}),callback=useRef(onBusyChange)
  callback.current=onBusyChange
  const processing=busy.proof||busy.paymentProof
  useEffect(()=>{callback.current?.(processing)},[processing])
  useEffect(()=>()=>callback.current?.(false),[])
  return <section className="expense-photo-fields">
    <p>{ui('Upload at least one photo: receipt or payment proof. You may upload both.')}</p>
    {[['proof','Expense receipt'],['paymentProof','Payment proof']].map(([key,label])=><div key={key} role="group" aria-label={ui(label)} data-expense-photo={key}>
      <b>{ui(label)}</b>
      <ProofPhotoPicker value={form[key]} disabled={disabled||busy[key==='proof'?'paymentProof':'proof']} onBusyChange={value=>setBusy(current=>({...current,[key]:value}))} onChange={value=>setForm(current=>({...current,[key]:value}))}/>
    </div>)}
  </section>
}
