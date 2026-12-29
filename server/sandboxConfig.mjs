import fs from 'node:fs'
import path from 'node:path'
export const sandboxMode=process.env.KCS_SANDBOX==='1'
export const sessionCookieName=sandboxMode?'kcs_test_session':'kcs_session'
export const sandboxMarker='kcs-isolated-sandbox-v1'
export function sandboxPaths(env=process.env){
 const root=path.resolve(env.KCS_SANDBOX_ROOT||'/var/lib/kcs-sandbox')
 const data=path.resolve(env.KCS_DATA_DIR||''),database=path.resolve(env.KCS_DB_PATH||'')
 return {root,data,database}
}
export function assertSandboxConfiguration(env=process.env){
 const {root,data,database}=sandboxPaths(env)
 if(path.basename(root)!=='kcs-sandbox'||root.startsWith('/var/lib/kcs/')||root==='/var/lib/kcs')throw Error('Sandbox requires a separate kcs-sandbox root')
 if(!fs.existsSync(root)||fs.realpathSync(root)!==root||fs.readFileSync(path.join(root,'.sandbox'),'utf8').trim()!==sandboxMarker)throw Error('Sandbox root is not provisioned')
 if(path.dirname(data)!==path.join(root,'runs')||!/^run-[a-f0-9-]{36}$/.test(path.basename(data))||database!==path.join(data,'kcs-dispatch.db'))throw Error('Sandbox data paths must belong to one isolated run')
 if(fs.realpathSync(data)!==data)throw Error('Sandbox paths may not be symlinks')
 for(const target of [database,path.join(data,'uploads')])if(fs.existsSync(target)&&(fs.lstatSync(target).isSymbolicLink()||fs.realpathSync(target)!==target||fs.statSync(target).isFile()&&fs.statSync(target).nlink!==1))throw Error('Sandbox storage must not link to other storage')
 if(env.KCS_API_HOST!=='127.0.0.1'||!Number(env.KCS_API_PORT)||Number(env.KCS_API_PORT)===8787)throw Error('Sandbox requires a separate loopback API port')
 const origin=new URL(env.KCS_SANDBOX_ORIGIN||'invalid:')
 if(!((origin.protocol==='https:'&&origin.port==='8443')||(origin.protocol==='http:'&&origin.hostname==='127.0.0.1'&&origin.port===env.KCS_API_PORT))||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw Error('Sandbox origin must be its own HTTPS test port')
 if(Object.keys(env).some(k=>/^(JODOO_|OPENAI_API_KEY$|GOOGLE_|KCS_GOOGLE_|AWS_|AZURE_|SMTP_|SENDGRID_|TWILIO_)/.test(k)&&env[k]))throw Error('Sandbox must not inherit external integration credentials')
 return {root,data,database,origin:origin.origin}
}
export function assertSandboxDatabase(db,wasPresent){
 if(!sandboxMode)return
 const has=db.prepare("SELECT 1 FROM sqlite_master WHERE name='sandbox_identity'").get()
 if(wasPresent&&(!has||db.prepare('SELECT marker FROM sandbox_identity WHERE id=1').get()?.marker!==sandboxMarker))throw Error('Refusing a non-sandbox database')
 db.exec('CREATE TABLE IF NOT EXISTS sandbox_identity(id INTEGER PRIMARY KEY CHECK(id=1),marker TEXT NOT NULL)')
 db.prepare('INSERT OR IGNORE INTO sandbox_identity VALUES(1,?)').run(sandboxMarker)
}
