const message=(status,zh,en,ms)=>({status,messages:{zh,en,ms}})
const common={
 access:message(403,'只有已启用的全权管理员可以更正单据。','An active full administrator account is required to correct documents.','Hanya akaun pentadbir penuh yang aktif boleh membetulkan dokumen.'),
 notFound:message(404,'找不到这张单据，请返回列表重新选择。','This document was not found. Return to the list and select it again.','Dokumen ini tidak ditemui. Kembali ke senarai dan pilih semula.'),
 fields:message(400,'请检查更正内容，填写原因并勾选已核对。金额、数量和单价必须有效。','Check the changes, enter a reason and confirm your review. Amounts, quantities and prices must be valid.','Semak perubahan, isi sebab dan sahkan semakan. Amaun, kuantiti dan harga mesti sah.'),
 stale:message(409,'单据或关联记录已改变，请重新载入并核对后再提交。','The document or related records have changed. Reload and review before submitting again.','Dokumen atau rekod berkaitan telah berubah. Muat semula dan semak sebelum menghantar lagi.'),
 state:message(409,'这张单据已作废、已冲销、有待审批申请或关联账目冲突，目前不能更正。','This document is voided, reversed, has a pending request or conflicting accounting records and cannot be corrected.','Dokumen ini telah dibatalkan, diterbalikkan, mempunyai permohonan tertangguh atau rekod akaun bercanggah dan tidak boleh dibetulkan.'),
 retry:message(409,'这次提交已使用过且内容不同，请重新载入单据后再更正。','This submission was already used with different changes. Reload the document before correcting it.','Penghantaran ini telah digunakan dengan perubahan berbeza. Muat semula dokumen sebelum membetulkannya.'),
 cash:message(400,'请先确认更正后的现金金额与实际支付金额一致。原付款凭证会保留。','Confirm that the corrected cash amount matches the amount actually paid. The original proof is retained.','Sahkan amaun tunai yang dibetulkan sama dengan bayaran sebenar. Bukti asal dikekalkan.'),
 pending:message(409,'这张单据还有待审批的更正或作废申请，请先处理原申请。','This document has a pending correction or void request. Resolve that request first.','Dokumen ini mempunyai permohonan pembetulan atau pembatalan tertangguh. Selesaikan permohonan itu dahulu.'),
 noChange:message(400,'更正内容与原单相同，无需重复保存。','The values are unchanged; there is nothing to save.','Nilai tidak berubah; tiada perubahan untuk disimpan.')
}
export const adminCorrectionErrors={
 EXPENSE_PHOTO_ACCESS:message(403,'只有已启用的 Admin 可以修改费用照片。','An active administrator account is required to edit expense photos.','Hanya akaun pentadbir yang aktif boleh mengubah foto belanja.'),
 EXPENSE_PHOTO_REQUIRED:message(400,'请至少保留一张照片：费用凭证或付款证明。','Keep at least one photo: receipt or payment proof.','Kekalkan sekurang-kurangnya satu foto: resit atau bukti bayaran.'),
 PROTECTED_OWNER_ACCOUNT:message(403,'原始负责人账号受保护，不能由其他账号修改其登录权限或停用。','The original owner account is protected. Other accounts cannot change its login access or disable it.','Akaun pemilik asal dilindungi. Akaun lain tidak boleh mengubah akses log masuk atau menyahaktifkannya.'),
 LAST_FULL_ADMIN_REQUIRED:message(403,'必须保留至少一个已启用且在职的全权管理员账号。','Keep at least one active full administrator whose employment is active.','Kekalkan sekurang-kurangnya satu pentadbir penuh yang aktif dan masih bekerja.'),
 FULL_ADMIN_GRANT_FORBIDDEN:message(403,'只有全权管理员可以授予或撤回全权管理员角色。','Only a full administrator can grant or revoke the full administrator role.','Hanya pentadbir penuh boleh memberikan atau menarik balik peranan pentadbir penuh.'),
 DOC_CORRECTION_ACCESS:common.access,DOCUMENT_CORRECTION_ACCESS:common.access,
 DOC_CORRECTION_NOT_FOUND:common.notFound,DOCUMENT_CORRECTION_NOT_FOUND:common.notFound,
 DOC_CORRECTION_INVALID:common.fields,DOCUMENT_CORRECTION_FIELDS:common.fields,
 DOC_CORRECTION_REVIEW:common.stale,DOCUMENT_CORRECTION_STALE:common.stale,
 DOC_CORRECTION_STATE:common.state,DOCUMENT_CORRECTION_STATE:common.state,
 DOC_CORRECTION_DUPLICATE:common.retry,DOCUMENT_CORRECTION_RETRY:common.retry,
 DOC_CORRECTION_CASH_CONFIRM:common.cash,DOCUMENT_CORRECTION_CASH_CONFIRM:common.cash,
 DOCUMENT_CORRECTION_PENDING:common.pending,DOCUMENT_CORRECTION_NO_CHANGE:common.noChange,
 DOC_CORRECTION_REASON:message(400,'请填写更正原因，最多500个字符。','Enter a correction reason of up to 500 characters.','Isi sebab pembetulan sehingga 500 aksara.'),
 DOC_CORRECTION_CASH_CONFLICT:message(409,'原现金扣款与单据金额不一致，请先核对备用金账目。','The original cash deduction does not match the document. Reconcile the cash float records first.','Potongan tunai asal tidak sepadan dengan dokumen. Semak rekod wang runcit dahulu.'),
}
