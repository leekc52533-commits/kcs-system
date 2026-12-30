import rules from './employeePointsRules.json' with {type:'json'}
import {addCalendarDays,kuchingDate} from './kuchingTime.js'
export const POINTS_VERSION='2027-v1'
export const POINTS_START='2027-01-01'
export const POINTS_YEAR=2027
export const pointsRules=Object.freeze(rules.map(r=>Object.freeze(r)))
export const pointsRule=code=>pointsRules.find(r=>r.code===code)
export const pointsDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s
export function pointsMonthBounds(month){
 if(!/^2027-(0[1-9]|1[0-2])$/.test(month))throw Error('POINTS_DATE')
 const start=month+'-01';return{start,end:addCalendarDays(new Date(Date.UTC(2027,Number(month.slice(5)),1)).toISOString().slice(0,10),-1)}
}
export function appealWindow(notifiedAt){const date=addCalendarDays(kuchingDate(notifiedAt),1);return{startsAt:new Date(date+'T08:00:00+08:00').toISOString(),endsAt:new Date(addCalendarDays(date,1)+'T00:00:00+08:00').toISOString()}}
export function appealOpen(notifiedAt,now=new Date()){const w=appealWindow(notifiedAt),time=+new Date(now);return time>=Date.parse(w.startsAt)&&time<Date.parse(w.endsAt)}
export const pointsUnitWords={zh:{shift:'班',occurrence:'次',day:'日',trip:'趟',customer:'户',message:'条',document:'张',task:'项',stop:'站',batch:'批',week:'周',month:'月',person:'人'},en:{shift:'shift',occurrence:'occurrence',day:'day',trip:'trip',customer:'customer',message:'message',document:'document',task:'task',stop:'stop',batch:'batch',week:'week',month:'month',person:'person'},ms:{shift:'syif',occurrence:'kejadian',day:'hari',trip:'perjalanan',customer:'pelanggan',message:'mesej',document:'dokumen',task:'tugas',stop:'hentian',batch:'muatan',week:'minggu',month:'bulan',person:'orang'}}
