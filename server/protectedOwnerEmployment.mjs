const fail=code=>{throw Object.assign(new Error(code),{code,statusCode:403})}

// Employment changes must not bypass the protected-login and last-admin rules.
export function assertOwnerEmploymentChange(db,actor,employeeId,payload={}){
 const reducesAccess=(Object.hasOwn(payload,'employmentStatus')&&String(payload.employmentStatus).trim().toLowerCase()!=='active')||(Object.hasOwn(payload,'isActive')&&!payload.isActive)
 if(!reducesAccess)return
 const account=db.prepare('SELECT * FROM auth_accounts WHERE employee_id=?').get(employeeId)
 if(!account)return
 const protectedId=db.prepare('SELECT owner_account_id FROM company_menu WHERE id=1').get()?.owner_account_id||db.prepare("SELECT id FROM auth_accounts WHERE username='kcadmin' COLLATE NOCASE").get()?.id
 if(account.id===protectedId&&Number(actor?.id)!==Number(account.id))fail('PROTECTED_OWNER_ACCOUNT')
 const isOwner=row=>String(row.username||'').toLowerCase()==='kcadmin'||['owner_admin','admin'].includes(row.system_role||row.role)
 if(account.is_active&&isOwner(account)){
  const activeOwners=db.prepare("SELECT a.* FROM auth_accounts a JOIN employees e ON e.id=a.employee_id WHERE a.is_active=1 AND e.employment_status='active'").all().filter(isOwner)
  if(activeOwners.length<=1&&activeOwners.some(row=>row.id===account.id))fail('LAST_FULL_ADMIN_REQUIRED')
 }
}
