import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {sandboxMarker,assertSandboxConfiguration} from '../server/sandboxConfig.mjs'
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),root=path.resolve(process.env.KCS_SANDBOX_ROOT||'/var/lib/kcs-sandbox')
if(path.basename(root)!=='kcs-sandbox'||root.startsWith('/var/lib/kcs/'))throw Error('Separate sandbox root required')
function provision(){
 if(!fs.existsSync(root))fs.mkdirSync(root,{recursive:true,mode:0o700})
 if(fs.realpathSync(root)!==root)throw Error('Sandbox root cannot be a symlink')
 const marker=path.join(root,'.sandbox')
 if(!fs.existsSync(marker)){
  if(fs.readdirSync(root).length)throw Error('Refusing an unmarked nonempty sandbox directory')
  fs.writeFileSync(marker,sandboxMarker,{flag:'wx',mode:0o600})
 }
 if(fs.readFileSync(marker,'utf8').trim()!==sandboxMarker)throw Error('Invalid sandbox marker')
 const accounts=path.join(root,'accounts.json')
 if(!fs.existsSync(accounts)){
  if(fs.existsSync(path.join(root,'active.json')))throw Error('Missing existing credentials; refusing to rotate them silently')
  const values=Object.fromEntries(['test-admin','test-driver','test-crew'].map(name=>[name,crypto.randomBytes(18).toString('base64url')]))
  fs.writeFileSync(accounts,JSON.stringify(values),{flag:'wx',mode:0o600})
  fs.writeFileSync(path.join(root,'accounts.txt'),Object.entries(values).map(([name,password])=>`${name}: ${password}`).join('\n')+'\n',{flag:'wx',mode:0o600})
 }
 fs.mkdirSync(path.join(root,'runs'),{recursive:true,mode:0o700})
}
provision()
if(process.argv.includes('--init')){console.log('Sandbox initialized; credentials are in '+path.join(root,'accounts.txt'));process.exit(0)}
const baseEnv={...process.env,KCS_SANDBOX:'1',KCS_SANDBOX_ROOT:root,KCS_API_HOST:'127.0.0.1',KCS_API_PORT:process.env.KCS_API_PORT||'8788',KCS_HTTPS:process.env.KCS_HTTPS||'1',KCS_SANDBOX_ORIGIN:process.env.KCS_SANDBOX_ORIGIN||'https://dispatch.leesaiker.com:8443'}
// No production .env or external integration credentials are inherited.
for(const key of Object.keys(baseEnv))if(/^(JODOO_|OPENAI_API_KEY$|GOOGLE_|KCS_GOOGLE_|AWS_|AZURE_|SMTP_|SENDGRID_|TWILIO_)/.test(key))delete baseEnv[key]
let child,stopping=false
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{stopping=true;child?.kill(signal)})
const run=(script,env)=>new Promise((resolve,reject)=>{child=spawn(process.execPath,[path.join(app,script)],{cwd:app,env,stdio:'inherit'});child.once('error',reject);child.once('exit',code=>{child=null;resolve(code)})})
const envFor=id=>({...baseEnv,KCS_DATA_DIR:path.join(root,'runs',id),KCS_DB_PATH:path.join(root,'runs',id,'kcs-dispatch.db')})
const activeFile=path.join(root,'active.json'),resetFile=path.join(root,'reset-request.json')
let active=fs.existsSync(activeFile)?JSON.parse(fs.readFileSync(activeFile,'utf8')).generation:null
while(!stopping){
 const reset=fs.existsSync(resetFile)?JSON.parse(fs.readFileSync(resetFile,'utf8')):null
 if(reset&&reset.generation!==active)throw Error('Stale sandbox reset request; no data changed')
 if(!active||reset){
  const next='run-'+crypto.randomUUID(),env=envFor(next)
  fs.mkdirSync(env.KCS_DATA_DIR,{mode:0o700});assertSandboxConfiguration(env)
  if(await run('scripts/seed-sandbox.mjs',env)!==0)throw Error('Sandbox seed failed; existing active data retained')
  if(stopping)break
  fs.writeFileSync(activeFile+'.next',JSON.stringify({generation:next}),{mode:0o600});fs.renameSync(activeFile+'.next',activeFile)
  if(reset)fs.unlinkSync(resetFile)
  if(active){const previous=envFor(active);assertSandboxConfiguration(previous);fs.rmSync(previous.KCS_DATA_DIR,{recursive:true})}
  active=next
 }
 const env=envFor(active);assertSandboxConfiguration(env)
 const exit=await run('server/index.mjs',env)
 if(stopping)break
 if(exit!==75||!fs.existsSync(resetFile))process.exit(exit||1)
}
