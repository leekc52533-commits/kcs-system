// Stable URL keys; each category is an independent page, never a combined feed.
export const historyCategories=[
 ['memo','工作备忘','Work memos','Memo kerja'],
 ['appointment','收货预约','Collection appointments','Janji temu kutipan'],
 ['close','结束工作申请','Finish-work requests','Permohonan tamat kerja'],
 ['leave','请假记录','Leave records','Rekod cuti'],
 ['date-change','客户改期','Collection date changes','Perubahan tarikh kutipan'],
 ['route-order','路线次序修改','Route order changes','Perubahan turutan laluan'],
 ['vehicle-change','车辆调整','Vehicle changes','Perubahan kenderaan'],
 ['gps-change','GPS 修改','GPS changes','Perubahan GPS'],
 ['no-goods','无货申请','No-goods requests','Permohonan tiada barang'],
 ['gps-release','GPS 放行申请','GPS release requests','Permohonan pelepasan GPS'],
 ['purchase-correction','采购单更正','Purchase corrections','Pembetulan belian'],
 ['sales-correction','销售单更正','Sales corrections','Pembetulan jualan'],
 ['expense-correction','费用单更正','Expense corrections','Pembetulan perbelanjaan']
]
export const historyCategoryLabel=(key,language='en')=>historyCategories.find(row=>row[0]===key)?.[language==='zh'?1:language==='ms'?3:2]||''
