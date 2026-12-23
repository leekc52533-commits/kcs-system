import {useI18n} from './i18n.jsx'
import ProofViewer from './ProofViewer.jsx'
import AttachmentDownload from './AttachmentDownload.jsx'
import {vehicleAttachmentFields as fields} from './vehicleAttachmentFields.js'

export default function VehicleRecordAttachments({vehicleId,kind,record,canView}){
 const{language}=useI18n(),w=({zh:{receipt:'加油单',photo:'轮胎照片',invoice:'维修单据',before:'维修前照片',after:'维修后照片',download:'下载'},en:{receipt:'Fuel receipt',photo:'Tyre photo',invoice:'Maintenance invoice',before:'Before photo',after:'After photo',download:'Download'},ms:{receipt:'Resit minyak',photo:'Foto tayar',invoice:'Invois penyelenggaraan',before:'Foto sebelum',after:'Foto selepas',download:'Muat turun'}})[language]
 const files=(fields[kind]||[]).filter(([,prefix])=>record[`${prefix}StorageKey`]||record[`${prefix}OriginalName`])
 return files.length?<span className="vehicle-record-attachments">{files.map(([slot,prefix])=>{
  const name=record[`${prefix}OriginalName`]||w[slot],url=`/api/vehicles/${vehicleId}/records/${kind}/${record.id}/${slot}`
  return <span key={slot}>{canView&&record[`${prefix}StorageKey`]?<><ProofViewer url={url} allowPdf fileName={name} label={w[slot]}><span data-i18n-raw>{name}</span></ProofViewer> · <AttachmentDownload url={url} fileName={name}>{w.download}</AttachmentDownload></>:<span data-i18n-raw>{name}</span>}</span>
 })}</span>:'—'
}
