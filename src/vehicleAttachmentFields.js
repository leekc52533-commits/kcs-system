export const vehicleAttachmentFields={fuel:[['receipt','receipt']],tyres:[['photo','photo']],maintenance:[['invoice','invoice'],['before','beforePhoto'],['after','afterPhoto']]}
export function hasVehicleRecordAttachments(kind,record){return(vehicleAttachmentFields[kind]||[]).some(([,prefix])=>record[`${prefix}StorageKey`]||record[`${prefix}OriginalName`])}
