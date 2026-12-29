import {formatDateDisplay} from './dateDisplay.js'
const fields={
 systemReviewStatus:['系统设置复核','System settings review','Semakan tetapan sistem'],
 deliveryDate:['出货日期','Delivery date','Tarikh penghantaran'],slipNumber:['秤单号码','Weighing ticket','Nombor tiket timbang'],weightKg:['重量 (kg)','Weight (kg)','Berat (kg)'],rounding:['调整额 (RM)','Rounding (RM)','Pembundaran (RM)'],
 date:['日期','Date','Tarikh'],startDate:['开始日期','Start date','Tarikh mula'],endDate:['结束日期','End date','Tarikh akhir'],
 amount:['金额 (RM)','Amount (RM)','Amaun (RM)'],total:['合计 (RM)','Total (RM)','Jumlah (RM)'],items:['明细','Items','Butiran'],
 bill_number:['单号','Bill number','Nombor bil'],documentNumber:['单号','Document number','Nombor dokumen'],service_date:['业务日期','Service date','Tarikh urusan'],serviceDate:['业务日期','Service date','Tarikh urusan'],settlement_date:['结算日期','Settlement date','Tarikh penyelesaian'],
 buyer_name:['买家','Buyer','Pembeli'],vehicle_plate:['车牌','Vehicle plate','Nombor kenderaan'],vehiclePlate:['车牌','Vehicle plate','Nombor kenderaan'],vehicleId:['车辆','Vehicle','Kenderaan'],sourceVehicleId:['原车辆','Original vehicle','Kenderaan asal'],targetVehicleId:['新车辆','New vehicle','Kenderaan baharu'],
 employeeName:['员工','Employee','Pekerja'],driverId:['司机','Driver','Pemandu'],assistantIds:['跟车员','Attendants','Kelindan'],routeNumber:['路线','Route','Laluan'],order:['次序','Order','Turutan'],direction:['移动方向','Direction','Arah'],reason:['原因','Reason','Sebab'],
 description:['说明','Description','Keterangan'],category:['类别','Category','Kategori'],product_name_snapshot:['货品','Product','Barang'],quantity:['数量／重量','Quantity / weight','Kuantiti / berat'],unit_price:['单价','Unit price','Harga seunit'],unitPrice:['单价','Unit price','Harga seunit'],amountCents:['金额 (RM)','Amount (RM)','Amaun (RM)'],totalCents:['合计 (RM)','Total (RM)','Jumlah (RM)'],
 payment_method:['付款方式','Payment method','Kaedah bayaran'],paymentMethod:['付款方式','Payment method','Kaedah bayaran'],weight_method:['称重方式','Weighing method','Kaedah timbangan'],print_choice:['打印选择','Print choice','Pilihan cetakan'],
 referenceNumber:['参考号码','Reference number','Nombor rujukan'],companyName:['公司名称','Company name','Nama syarikat'],tinNumber:['税号','TIN','TIN'],odometerKm:['里程 (km)','Odometer (km)','Odometer (km)'],remarks:['备注','Remarks','Catatan'],remark:['备注','Remark','Catatan'],
 latitude:['纬度','Latitude','Latitud'],longitude:['经度','Longitude','Longitud'],status:['状态','Status','Status'],verification_status:['验证状态','Verification status','Status pengesahan'],address:['地址','Address','Alamat'],review_decision:['审核决定','Review decision','Keputusan semakan'],review_reason:['审核原因','Review reason','Sebab semakan']
}
const values={up:['上移','Move up','Alih ke atas'],down:['下移','Move down','Alih ke bawah'],approved:['已批准','Approved','Diluluskan'],rejected:['已拒绝','Rejected','Ditolak'],pending:['待处理','Pending','Belum selesai'],withdrawn:['已撤回','Withdrawn','Ditarik balik']}
export function historySnapshotText(snapshot,language){
 const index=language==='zh'?0:language==='ms'?2:1
 return Object.entries(snapshot||{}).map(([key,value])=>{
  if(Array.isArray(value))value=value.map((item,i)=>`${i+1}. ${historySnapshotText(item,language)}`).join('\n')
  else if(['date','startDate','endDate','serviceDate','service_date','settlement_date','deliveryDate'].includes(key))value=formatDateDisplay(value)
  else if(['amountCents','totalCents'].includes(key))value=(Number(value)/100).toFixed(2)
  else if(['direction','status','verification_status','review_decision','systemReviewStatus'].includes(key)&&values[value])value=values[value][index]
  return `${fields[key]?.[index]||key}: ${value??''}`
 }).join('\n')
}
