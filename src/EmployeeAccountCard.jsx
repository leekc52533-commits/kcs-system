import CenteredNotice,{showCenteredNotice} from './CenteredNotice.jsx'
import {reportWord} from '../shared/dailyReportWords.js'
import {useRef,useState} from 'react'
import PasswordInput from './PasswordInput.jsx'
import {useI18n} from './i18n.jsx'
import {apiRequest as api} from './apiClient.js'
import {passwordMessage} from './formValidation.js'

const roles=['owner_admin','operations_admin','supervisor','office','driver','crew']
const roleOf=actor=>actor?.systemRole||actor?.role
const canManage=actor=>['owner_admin','operations_admin'].includes(roleOf(actor))
export function NewEmployeeAccountFields({actor,value,onChange}){
 const{t}=useI18n()
 if(!canManage(actor))return <p>{t('staff.accountRestricted')}</p>
 return <div className="employee-detail-grid"><label className="wide"><input type="checkbox" checked={Boolean(value)} onChange={event=>onChange(event.target.checked?{username:'',role:'driver',password:''}:null)}/>{t('staff.createLogin')}</label>{value&&<><label>{t('auth.username')}<input autoComplete="off" value={value.username} placeholder={t('staff.codeDefault')} onChange={event=>onChange({...value,username:event.target.value})}/></label><label>{t('auth.systemRole')}<select value={value.role} onChange={event=>onChange({...value,role:event.target.value})}>{roles.filter(role=>roleOf(actor)==='owner_admin'||!['owner_admin','operations_admin'].includes(role)).map(role=><option key={role} value={role}>{t('staff.role.'+role)}</option>)}</select></label><label>{t('account.temporaryPassword')}<PasswordInput autoComplete="new-password" value={value.password} onChange={event=>onChange({...value,password:event.target.value})}/></label></>}</div>
}
export default function EmployeeAccountCard({employee,actor,refresh,blocked=false,stage}){
 const{t,language}=useI18n(),owner=roleOf(actor)==='owner_admin',protectedOwner=Boolean(employee.accountId&&(Number(employee.accountId)===Number(actor?.protectedOwnerAccountId)||String(employee.username||'').toLowerCase()==='kcadmin')),eligible=employee.employmentStatus==='active'
 const [draft,setDraft]=useState({username:employee.username||employee.employeeCode,role:employee.systemRole||'driver'}),[newAccount,setNewAccount]=useState(null),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('')
 const allowed=canManage(actor)&&(owner||!['owner_admin','operations_admin'].includes(employee.systemRole))&&(!protectedOwner||Number(actor?.id)===Number(employee.accountId))
 const pending=useRef({}),[permissions,setPermissions]=useState(employee.accountPermissions||[]),[active,setActive]=useState(employee.accountActive)
 const notifyUnlock=key=>{const notice=t(key);setMessage(notice);showCenteredNotice(notice)}
 const queue=(payload,create=false)=>{pending.current={...pending.current,...payload};stage(async()=>{const body={...pending.current};if((create||body.password)&&passwordMessage(body.password,t))throw new Error(passwordMessage(body.password,t));await api(create?'/api/auth/accounts':`/api/auth/accounts/${employee.accountId}`,{method:create?'POST':'PATCH',body:JSON.stringify(body)});pending.current={};setPassword('');if(body.unlock)notifyUnlock('account.unlocked');else setMessage(t('account.updated'))})}
 const changeAccount=next=>{setDraft(next);if(stage)queue(next)}
 const changeNewAccount=next=>{setNewAccount(next);if(stage){pending.current={};if(next)queue({...next,employeeId:employee.id,username:next.username.trim()||employee.employeeCode},true);else stage(async()=>{})}}
 const update=async(payload,create=false)=>{
  if(stage){queue(payload,create);if(payload.unlock){setError('');notifyUnlock('account.unlockPending')}return}
  setError('');setMessage('');if((create||payload.password)&&passwordMessage(payload.password,t)){setError(passwordMessage(payload.password,t));return}
  setBusy(true)
  try{await api(create?'/api/auth/accounts':`/api/auth/accounts/${employee.accountId}`,{method:create?'POST':'PATCH',body:JSON.stringify(payload)});setPassword('');setNewAccount(null);if(payload.unlock)notifyUnlock('account.unlocked');await refresh();if(!payload.unlock)setMessage(t('account.updated'))}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 return <div className="employee-account-card">{blocked&&<p>{t('staff.saveFirst')}</p>}<fieldset disabled={busy||blocked}>{error&&<CenteredNotice>{error}</CenteredNotice>}{message&&<div role="status">{message}</div>}{employee.accountId?<>
 <p>{t('list.accountStatus')}: <b>{t(active?'common.active':'common.disabled')}</b></p>
 <div className="employee-detail-grid"><label>{t('auth.username')}<input value={draft.username} disabled={!allowed||!owner||protectedOwner||busy} onChange={e=>changeAccount({...draft,username:e.target.value})}/></label><label>{t('auth.systemRole')}<select value={draft.role} disabled={!allowed||!owner||protectedOwner||busy} onChange={e=>changeAccount({...draft,role:e.target.value})}>{roles.filter(role=>owner||role!=='owner_admin'||employee.systemRole==='owner_admin').map(role=><option value={role} key={role}>{t('staff.role.'+role)}</option>)}</select></label></div>
 {allowed&&<><div className="account-actions">{owner&&!protectedOwner&&!stage&&<button disabled={busy} onClick={()=>update(draft)}>{t('common.save')}</button>}<button disabled={busy||protectedOwner||(!active&&!eligible)} onClick={()=>{setActive(!active);update({isActive:!active})}}>{t(active?'staff.disableLogin':'staff.enableLogin')}</button><button disabled={busy||protectedOwner} onClick={()=>update({unlock:true})}>{t('account.unlock')}</button></div>
 <form onSubmit={event=>{event.preventDefault();if(passwordMessage(password,t)){setError(passwordMessage(password,t));return}void update({password})}}><label>{t('account.temporaryPassword')}<PasswordInput autoComplete="new-password" value={password} onChange={e=>{setPassword(e.target.value);if(stage){if(e.target.value)queue({password:e.target.value});else{delete pending.current.password;queue({})}}}}/></label>{!stage&&<button disabled={busy}>{t('account.resetPassword')}</button>}</form>
 {owner&&<div className="account-permissions">{draft.role==='owner_admin'&&<p>{t('staff.fullAdminAllAccess')}</p>}{['employee_identity_sensitive','employee_payroll_sensitive','employee_sensitive_import','daily_report_full','daily_report_finance'].map(permission=><label key={permission}><input type="checkbox" disabled={busy||!allowed||draft.role==='owner_admin'} checked={draft.role==='owner_admin'||permissions.includes(permission)} onChange={()=>{const next=permissions.includes(permission)?permissions.filter(x=>x!==permission):[...permissions,permission];setPermissions(next);update({permissions:next})}}/>{permission.startsWith('daily_report_')?reportWord(language,permission):t('staff.permission.'+permission)}</label>)}</div>}</>
 }</>:eligible?<><NewEmployeeAccountFields actor={actor} value={newAccount} onChange={changeNewAccount}/>{newAccount&&!stage&&<button disabled={busy} onClick={()=>update({...newAccount,employeeId:employee.id,username:newAccount.username.trim()||employee.employeeCode},true)}>{t('account.createAction')}</button>}</>:<p>{t('staff.departureHelp')}</p>}{employee.accountId&&!eligible&&<p>{t('staff.ineligible')}</p>}{!allowed&&employee.accountId&&<p>{t('staff.accountRestricted')}</p>}</fieldset></div>
}
