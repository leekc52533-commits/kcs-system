import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {randomUUID} from 'node:crypto'
import net from 'node:net'
import {assertSandboxConfiguration,sandboxMarker} from '../server/sandboxConfig.mjs'
const cwd=new URL('..',import.meta.url),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const photo={name:'test.png',type:'image/png',dataUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='}
test('sandbox rejects production paths, linked storage, unmarked database and external credentials',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sandbox-guards-')),root=path.join(dir,'kcs-sandbox'),data=path.join(root,'runs','run-'+randomUUID())
 fs.mkdirSync(data,{recursive:true});fs.writeFileSync(path.join(root,'.sandbox'),sandboxMarker)
 const env={...process.env,KCS_SANDBOX:'1',KCS_SANDBOX_ROOT:root,KCS_DATA_DIR:data,KCS_DB_PATH:path.join(data,'kcs-dispatch.db'),KCS_API_HOST:'127.0.0.1',KCS_API_PORT:'18788',KCS_SANDBOX_ORIGIN:'http://127.0.0.1:18788'}
 try{
 assert.doesNotThrow(()=>assertSandboxConfiguration(env))
 for(const extra of [{KCS_DB_PATH:'/var/lib/kcs/data/kcs-dispatch.db'},{KCS_API_PORT:'8787'},{KCS_API_HOST:'0.0.0.0'},{KCS_SANDBOX_ORIGIN:'https://dispatch.leesaiker.com'},{OPENAI_API_KEY:'test-only'}])assert.throws(()=>assertSandboxConfiguration({...env,...extra}))
 const sentinel=path.join(dir,'production.db'),db=new DatabaseSync(sentinel);db.exec('CREATE TABLE protected(value TEXT); INSERT INTO protected VALUES("original")'.replace('"original"',"'original'"));db.close();const original=fs.readFileSync(sentinel)
 fs.linkSync(sentinel,env.KCS_DB_PATH);assert.throws(()=>assertSandboxConfiguration(env));fs.unlinkSync(env.KCS_DB_PATH)
 fs.symlinkSync(dir,path.join(data,'uploads'));assert.throws(()=>assertSandboxConfiguration(env));fs.unlinkSync(path.join(data,'uploads'))
 fs.copyFileSync(sentinel,env.KCS_DB_PATH)
 const refused=spawnSync(process.execPath,['--input-type=module','-e',"await import('./server/database.mjs')"],{cwd,env,encoding:'utf8'})
 assert.notEqual(refused.status,0);assert.match(refused.stderr,/non-sandbox database/)
 assert.deepEqual(fs.readFileSync(env.KCS_DB_PATH),original);assert.deepEqual(fs.readFileSync(sentinel),original)
 fs.unlinkSync(env.KCS_DB_PATH)
 const blocked=spawnSync(process.execPath,['--input-type=module','-e',"await import('./server/config.mjs');try{await fetch('https://example.com');process.exit(1)}catch(e){if(e.code!=='SANDBOX_EXTERNAL_DISABLED')throw e}"],{cwd,env,encoding:'utf8'});assert.equal(blocked.status,0,blocked.stderr)
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
})
test('isolated live accounts: GPS, trip, expense proof, role guards and clean reset',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sandbox-live-')),root=path.join(dir,'kcs-sandbox'),probe=net.createServer()
 await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r))
 const base=`http://127.0.0.1:${port}`,env={...process.env,KCS_SANDBOX_ROOT:root,KCS_API_PORT:String(port),KCS_HTTPS:'0',KCS_SANDBOX_ORIGIN:base}
 const sentinel=path.join(dir,'production-sentinel');fs.writeFileSync(sentinel,'production unchanged')
 const child=spawn(process.execPath,['scripts/sandbox.mjs'],{cwd,env,stdio:['ignore','pipe','pipe']})
 let output='',db;child.stdout.on('data',x=>output+=x);child.stderr.on('data',x=>output+=x)
 async function ready(){for(let n=0;n<160;n++){try{if((await fetch(base+'/api/environment')).ok)return}catch{}if(child.exitCode!==null)break;await sleep(50)}throw Error(output)}
 const cookies={};let passwords
 async function call(url,user,body,headers={}){return fetch(base+url,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(user?{Cookie:cookies[user]}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})})}
 async function ok(url,user,body,status=200){const r=await call(url,user,body),text=await r.text();assert.equal(r.status,status,text);return JSON.parse(text)}
 async function login(user){const r=await call('/api/auth/login',null,{username:user,password:passwords[user]});assert.equal(r.status,200,await r.clone().text());cookies[user]=r.headers.get('set-cookie').split(';')[0];assert.match(cookies[user],/^kcs_test_session=/);return(await r.json()).account}
 try{
 await ready();passwords=JSON.parse(fs.readFileSync(path.join(root,'accounts.json')))
 assert.equal((fs.statSync(path.join(root,'accounts.json')).mode&0o777),0o600)
 assert.deepEqual(await ok('/api/environment'),{mode:'sandbox',origin:base})
 for(const [user,role] of [['test-admin','owner_admin'],['test-driver','driver'],['test-crew','crew']])assert.equal((await login(user)).role,role)
 assert.equal((await call('/api/sandbox/status',null)).status,401)
 assert.equal((await call('/api/auth/bootstrap',null,{})).status,403)
 assert.equal((await call('/api/integrations/jodoo/webhook',null,{})).status,403)
 assert.equal((await call('/api/sandbox/location','test-admin',{confirmed:true,latitude:1,longitude:110},{Origin:'https://dispatch.leesaiker.com'})).status,403)
 assert.equal((await(await call('/api/auth/session',null,null,{Cookie:cookies['test-driver'].replace('kcs_test_session','kcs_session')})).json()).account,null)
 const state=await ok('/api/sandbox/status','test-admin'),oldRun=path.join(root,'runs',state.generation)
 db=new DatabaseSync(path.join(oldRun,'kcs-dispatch.db'))
 assert.equal(db.prepare('SELECT COUNT(*) n FROM auth_accounts').get().n,3)
 for(const user of ['test-driver','test-crew']){
 assert.equal((await call('/api/sandbox/reset',user,{generation:state.generation,confirmation:'RESET TEST'})).status,403)
 assert.equal((await call('/api/sandbox/location',user,{confirmed:true,latitude:1,longitude:110})).status,403)
 }
 assert.equal((await call('/api/sandbox/reset','test-admin',{generation:state.generation,confirmation:'yes'})).status,409)
 await ok('/api/sandbox/location','test-admin',{latitude:1.56,longitude:110.36,confirmed:true})
 for(const user of ['test-driver','test-crew'])assert.ok((await ok('/api/mobile/attendance',user,{latitude:1.56,longitude:110.36,accuracyM:5,deviceCapturedAt:new Date().toISOString()})).record)
 for(const user of ['test-driver','test-crew']){
 const today=await ok('/api/mobile/today',user);assert.equal(today.trips.length,1);assert.ok(JSON.stringify(today).includes('TEST Branch'))
 const tomorrow=await ok('/api/mobile/tomorrow',user);assert.equal(tomorrow.trips.length,1)
 }
 const trip=db.prepare('SELECT id FROM dispatch_trips ORDER BY id LIMIT 1').get().id
 await ok(`/api/mobile/trips/${trip}/start`,'test-driver',{})
 const stop=db.prepare('SELECT id FROM dispatch_stops WHERE dispatch_trip_id=? ORDER BY stop_sequence LIMIT 1').get(trip).id
 await ok(`/api/mobile/stops/${stop}/arrive`,'test-driver',{latitude:1.56,longitude:110.36,accuracy:5,captured_at:new Date().toISOString()})
 const expense=await ok('/api/mobile/cash-float/expenses','test-driver',{amount:10,category:'Other',description:'TEST parking',companyName:'TEST Merchant',referenceNumber:'TEST-ONLY',paymentProof:photo},201)
 assert.match(expense.documentNumber,/^TEST-E/)
 assert.equal(db.prepare("SELECT COUNT(*) n FROM cash_float_transactions WHERE transaction_type='expense'").get().n,1)
 const proof=db.prepare("SELECT payment_proof_storage_key key FROM cash_float_transactions WHERE transaction_type='expense'").get().key
 assert.ok(fs.existsSync(path.join(oldRun,'uploads',proof)))
 const weight=await ok('/api/mobile/unloading-weights/recognize','test-driver',{tripId:trip,photo},201)
 const batch=db.prepare('SELECT id FROM cargo_batches ORDER BY id DESC LIMIT 1').get().id
 await ok(`/api/mobile/unloading-weights/${weight.id}/confirm`,'test-driver',{weightKg:1250,batchId:batch,unloadMode:'full',ticketNumber:'TEST-TN-001',factoryKey:'TEST Factory',deliveryDate:state.seededDate})
 const found=await ok('/api/mobile/crew-tickets/lookup?ticketNumber=TEST-TN-001','test-crew')
 assert.equal(found.weightKg,1250)
 const claim={recordId:weight.id,ticketNumber:'TEST-TN-001',revision:found.revision,confirmed:true}
 await ok('/api/mobile/crew-tickets/claim','test-crew',claim)
 assert.equal((await ok('/api/mobile/crew-tickets/claim','test-crew',claim)).replayed,true)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM cargo_ticket_crew_claims').get().n,1)
 assert.equal(fs.readFileSync(sentinel,'utf8'),'production unchanged')
 db.close();db=null
 await ok('/api/sandbox/reset','test-admin',{generation:state.generation,confirmation:'RESET TEST'},202)
 let changed=false;for(let n=0;n<160;n++){await sleep(100);try{if(JSON.parse(fs.readFileSync(path.join(root,'active.json'))).generation!==state.generation){changed=true;break}}catch{}}
 assert.ok(changed,output);await ready()
 assert.equal((await ok('/api/auth/session','test-driver')).account,null)
 assert.ok(!fs.existsSync(oldRun));assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'accounts.json'))),passwords)
 await login('test-admin');const next=await ok('/api/sandbox/status','test-admin');assert.notEqual(next.generation,state.generation)
 db=new DatabaseSync(path.join(root,'runs',next.generation,'kcs-dispatch.db'))
 assert.equal(db.prepare("SELECT COUNT(*) n FROM cash_float_transactions WHERE transaction_type='expense'").get().n,0)
 assert.equal(db.prepare('SELECT COUNT(*) n FROM attendance_records').get().n,0)
 assert.equal(fs.readFileSync(sentinel,'utf8'),'production unchanged')
 }finally{db?.close();child.kill();await new Promise(r=>child.exitCode!==null?r():child.once('exit',r));fs.rmSync(dir,{recursive:true,force:true})}
})
