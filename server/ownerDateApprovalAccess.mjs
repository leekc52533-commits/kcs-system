import {isActivePinnedOwner,isFullAdministrator} from './fullAdministratorAccess.mjs'
// Preserve the original owner binding; additional full admins require a live database grant.
export function canDirectApproveDate(db,account){
 if(!Number(account?.id))return false
 if(isFullAdministrator(db,account))return true
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='company_menu'").get())return false
 return isActivePinnedOwner(db,account,db.prepare('SELECT owner_account_id FROM company_menu WHERE id=1').get()?.owner_account_id)
}
export function isDirectDateApproval(db,payload,account){
 return payload?.ownerDirectApproval===true&&canDirectApproveDate(db,account)
}
