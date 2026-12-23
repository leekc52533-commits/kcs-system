import fs from 'node:fs'
import path from 'node:path'
import {db as defaultDb,uploadsDir} from './database.mjs'

const records={
 fuel:{table:'vehicle_fuel_records',slots:{receipt:'receipt'}},
 tyres:{table:'vehicle_tyre_records',slots:{photo:'photo'}},
 maintenance:{table:'vehicle_maintenance_records',slots:{invoice:'invoice',before:'before_photo',after:'after_photo'}}
}
const types={'.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.pdf':'application/pdf'}
const fail=(code,statusCode)=>{throw Object.assign(Error(code),{code,statusCode})}
export function vehicleRecordAttachment(vehicleId,kind,recordId,slot,database=defaultDb,storageRoot=uploadsDir){
 const spec=records[kind],prefix=spec?.slots[slot]
 if(!prefix)fail('NOT_FOUND',404)
 const row=database.prepare(`SELECT ${prefix}_storage_key storageKey,${prefix}_original_name originalName FROM ${spec.table} WHERE id=? AND vehicle_id=?`).get(Number(recordId),Number(vehicleId))
 if(!row?.storageKey)fail('NOT_FOUND',404)
 let buffer
 try{
  const root=fs.realpathSync(storageRoot),vehicleRoot=path.resolve(root,'vehicles',String(Number(vehicleId)))
  const file=fs.realpathSync(path.resolve(root,row.storageKey))
  if(!file.startsWith(vehicleRoot+path.sep)||!fs.statSync(file).isFile())fail('NOT_FOUND',404)
  buffer=fs.readFileSync(file)
 }catch{fail('NOT_FOUND',404)}
 const contentType=types[path.extname(row.storageKey).toLowerCase()]
 const valid=contentType==='image/png'?buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
  contentType==='image/jpeg'?buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff:
  contentType==='image/webp'?buffer.subarray(0,4).toString()==='RIFF'&&buffer.subarray(8,12).toString()==='WEBP':
  contentType==='application/pdf'?buffer.subarray(0,5).toString()==='%PDF-':false
 if(!valid)fail('INVALID_FILE',415)
 return{buffer,contentType,originalName:row.originalName||path.basename(row.storageKey)}
}
