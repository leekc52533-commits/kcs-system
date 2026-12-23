// Explicit one-time cutover. Preview is read-only; application startup never applies it.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {DatabaseSync,backup} from 'node:sqlite'
import {pathToFileURL} from 'node:url'
import {previewCargoCutover,ensureCargoControl,applyCargoCutover,cargoPolicy} from '../server/cargoControl.mjs'
const cutoffDate='2026-12-23'
const requireThat=(ok,message)=>{if(!ok)throw Error(message)}
const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex')
function files(root){return fs.readdirSync(root,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e=>{const p=path.join(root,e.name);requireThat(!e.isSymbolicLink(),'Upload storage contains a symbolic link; inspect it before backup.');return e.isDirectory()?files(p):e.isFile()?[p]:[]})}
export async function runCutover({dbPath,uploads,backupDir,revision,actor,apply=false,maintenanceStopped=false}){
 requireThat(dbPath&&path.isAbsolute(dbPath)&&fs.statSync(dbPath).isFile(),'Supply --db with an existing absolute database path.')
 const db=new DatabaseSync(dbPath,{readOnly:!apply});db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000')
 try{
  requireThat(!cargoPolicy(db),'This database already has a cargo cutover. Do not apply it again.')
  const plan=previewCargoCutover(db,cutoffDate),summary={cutoffDate,revision:plan.revision,archivedBatches:plan.batches.length,activeOldBatches:plan.batches.filter(b=>b.status==='active').length,ticketsToCheck:plan.affected,behavior:'Old stock remains pending and does not block new loads. No old stock is marked sold or paid.'}
  if(!apply)return summary
  requireThat(maintenanceStopped,'Stop the API and all database/upload writers, then explicitly pass --maintenance-stopped.')
  requireThat(revision===plan.revision,'Source data changed or preview revision missing. Preview again.')
  requireThat(actor&&String(actor).trim(),'Supply --actor with the reviewing administrator’s name.')
  requireThat(uploads&&path.isAbsolute(uploads)&&fs.statSync(uploads).isDirectory(),'Supply the actual absolute --uploads directory.')
  requireThat(backupDir&&path.isAbsolute(backupDir)&&!fs.existsSync(backupDir),'Supply a new absolute --backup directory.')
  const uploadRoot=fs.realpathSync(uploads),dbFile=fs.realpathSync(dbPath)
  requireThat(!path.resolve(backupDir).startsWith(uploadRoot+path.sep),'Backup must be outside upload storage.')
  const uploadFiles=files(uploadRoot)
  for(const w of plan.weights){const proof=path.resolve(uploadRoot,w.photo_storage_key);requireThat(proof.startsWith(uploadRoot+path.sep)&&fs.existsSync(proof),'A recorded ticket photo is missing; restore or review it before cutover.')}
  fs.mkdirSync(backupDir,{recursive:true,mode:0o700});fs.chmodSync(backupDir,0o700)
  const backupDb=path.join(backupDir,'before.sqlite');await backup(db,backupDb);fs.chmodSync(backupDb,0o600)
  const copy=new DatabaseSync(backupDb,{readOnly:true});try{requireThat(copy.prepare('PRAGMA integrity_check').get().integrity_check==='ok','Database backup integrity check failed.');requireThat(!copy.prepare('PRAGMA foreign_key_check').all().length,'Database backup has foreign-key violations.');requireThat(previewCargoCutover(copy,cutoffDate).revision===revision,'Backup does not match the reviewed source.')}finally{copy.close()}
  const inventory=[]
  for(const file of uploadFiles){const relative=path.relative(uploadRoot,file),destination=path.join(backupDir,'uploads',relative);fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});fs.copyFileSync(file,destination,fs.constants.COPYFILE_EXCL);fs.chmodSync(destination,0o600);const hash=digest(file);requireThat(hash===digest(destination),'Upload backup verification failed.');inventory.push({path:relative,sha256:hash})}
  fs.writeFileSync(path.join(backupDir,'manifest.json'),JSON.stringify({source:dbFile,uploads:uploadRoot,cutoffDate,revision,actor,createdAt:new Date().toISOString(),databaseSha256:digest(backupDb),files:inventory,plan},null,2),{flag:'wx',mode:0o600})
  // Schema/index and the archive transaction must either both commit or both roll back.
  db.exec('BEGIN IMMEDIATE')
  try{requireThat(previewCargoCutover(db,cutoffDate).revision===revision,'Source changed during backup. Keep backup; preview again.');ensureCargoControl(db);const result=applyCargoCutover(db,{cutoffDate,revision},{role:'owner_admin',actor});requireThat(db.prepare('PRAGMA integrity_check').get().integrity_check==='ok','Post-cutover integrity check failed.');db.exec('COMMIT');return{...summary,...result,backup:backupDir,applied:true}}catch(e){db.exec('ROLLBACK');throw e}
 }finally{db.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const argv=process.argv.slice(2),get=k=>{const i=argv.indexOf(k);return i<0?undefined:argv[i+1]}
 try{console.log(JSON.stringify(await runCutover({dbPath:get('--db'),uploads:get('--uploads'),backupDir:get('--backup'),revision:get('--revision'),actor:get('--actor'),apply:argv.includes('--apply'),maintenanceStopped:argv.includes('--maintenance-stopped')}),null,2))}catch(e){console.error(e.message);process.exitCode=1}
}
