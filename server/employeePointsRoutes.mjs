import * as s from './employeePointsService.mjs'
import {pointsErrors} from '../shared/employeePointsWords.js'
export async function handlePointsRoute({db,session,url,request,response,readJson,sendJson}){
 const path=url.pathname,personal=path.startsWith('/api/mobile/points'),base=personal?'/api/mobile/points':'/api/points'
 if(path!==base&&!path.startsWith(base+'/'))return false
 response.setHeader('Cache-Control','private, no-store')
 const get=request.method==='GET',post=request.method==='POST'
 try{
  let result
  if(get&&path===base)result=s.pointsData(db,session,{personal})
  else if(personal&&get&&path===base+'/notifications')result=s.pointsNotifications(db,session)
  else if(get&&path===base+'/monthly')result=s.pointsMonthly(db,session,url.searchParams.get('month'),{personal})
  else if(!personal&&get&&path===base+'/annual')result=s.pointsAnnual(db,session)
  else if(get&&/^\/(entries|tasks)\/\d+\/(photos|appeal-photos|submission-photos)\/\d+$/.test(path.slice(base.length))){
   const [kind,id,type,index]=path.slice(base.length+1).split('/')
   const bytes=kind==='entries'?s.pointsPhoto(db,session,id,index,type):s.taskPhoto(db,session,id,index,type)
   response.writeHead(200,{'Content-Type':'image/jpeg','Content-Length':bytes.length,'X-Content-Type-Options':'nosniff'});response.end(bytes);return true
  }else if(post){
   const p=(await readJson(request)).payload,part=path.slice(base.length),id=Number(part.split('/')[2])
   if(!personal&&part==='/events')result=s.createPointsEvent(db,session,p)
   else if(!personal&&part==='/tasks')result=s.createPointsTask(db,session,p)
   else if(personal&&/^\/entries\/\d+\/read$/.test(part))result=s.readPointsNotice(db,session,id)
   else if(/^\/entries\/\d+\/appeal$/.test(part))result=s.appealPoints(db,session,id,p)
   else if(!personal&&/^\/entries\/\d+\/void$/.test(part))result=s.voidPointsEntry(db,session,id,p)
   else if(!personal&&/^\/appeals\/\d+\/review$/.test(part))result=s.reviewPointsAppeal(db,session,id,p)
   else if(/^\/tasks\/\d+\/submit$/.test(part))result=s.submitPointsTask(db,session,id,p)
   else if(!personal&&/^\/tasks\/\d+\/reschedule$/.test(part))result=s.rescheduleCleaning(db,session,id,p)
   else if(!personal&&/^\/tasks\/\d+\/cancel$/.test(part))result=s.cancelPointsTask(db,session,id,p)
   else if(!personal&&part==='/monthly/certify')result=s.certifyPointsMonth(db,session,p)
   else if(!personal&&part==='/annual/finalize')result=s.finalizePointsAwards(db,session,p)
  }
  if(result===undefined){sendJson(response,404,{code:'POINTS_NOT_FOUND',errorCode:'POINTS_NOT_FOUND',userMessages:{en:'Not found',zh:'找不到记录',ms:'Tidak ditemui'}});return true}
  sendJson(response,200,result);return true
 }catch(e){if(!pointsErrors[e.code||e.message])throw e;const code=e.code||e.message,[zh,en,ms]=pointsErrors[code];sendJson(response,e.statusCode||400,{code,errorCode:code,userMessages:{zh,en,ms}});return true}
}
