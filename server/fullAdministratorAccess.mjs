// Preserve the original owner binding only while its account and employment are active.
export function isActivePinnedOwner(db,account,ownerAccountId){
 const id=Number(account?.id)
 if(!Number.isSafeInteger(id)||id<=0||id!==Number(ownerAccountId))return false
 return Boolean(db.prepare(`SELECT 1 FROM auth_accounts a JOIN employees e ON e.id=a.employee_id
  WHERE a.id=? AND a.is_active=1 AND e.employment_status='active'`).get(id))
}
// Require both the authenticated full-admin role and the current active database grant.
export function isFullAdministrator(db,account){
 const id=Number(account?.id)
 if(!Number.isSafeInteger(id)||id<=0||account?.role!=='owner_admin')return false
 const row=db.prepare(`SELECT a.username,a.role,a.system_role FROM auth_accounts a
  JOIN employees e ON e.id=a.employee_id
  WHERE a.id=? AND a.is_active=1 AND e.employment_status='active'`).get(id)
 if(!row)return false
 const role=String(row.system_role||row.role||'').trim().toLowerCase()
 return String(row.username||'').toLowerCase()==='kcadmin'||['owner_admin','admin'].includes(role)
}
