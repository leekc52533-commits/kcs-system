import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {ensureEmployeePointsSchema} from '../server/employeePointsSchema.mjs'
test('points deployment stages before stopping and preserves database on activation rollback',()=>{
 for(const failure of ['build','health','']){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'points-deploy-test-')),app=path.join(root,'app'),dbPath=path.join(root,'source.db'),uploads=path.join(root,'uploads'),bin=path.join(root,'bin'),backupRoot=path.join(root,'backups'),previous='a'.repeat(40),target='b'.repeat(40)
  try{
   for(const d of [app,path.join(app,'dist'),uploads,bin,backupRoot])fs.mkdirSync(d,{recursive:true})
   fs.writeFileSync(path.join(app,'dist/index.html'),'ORIGINAL FRONTEND');fs.writeFileSync(path.join(uploads,'original.jpg'),'ORIGINAL PROOF');fs.writeFileSync(path.join(root,'head'),previous);fs.writeFileSync(path.join(root,'service'),'active')
   const db=new DatabaseSync(dbPath);db.exec('CREATE TABLE employees(id INTEGER PRIMARY KEY); CREATE TABLE schema_meta(version INTEGER); INSERT INTO schema_meta VALUES(86); CREATE TABLE protected_wages(amount INTEGER);INSERT INTO protected_wages VALUES(99999)');ensureEmployeePointsSchema(db);db.close()
   const mocks={
    id:'echo 0',chown:':',sleep:':',
    runuser:'shift 3; exec "$@"',
    install:'args=(); while (($#)); do case "$1" in -o|-g) shift 2;; *) args+=("$1"); shift;; esac; done; exec /usr/bin/install "${args[@]}"',
    npm:'[[ "$*" != *"run build"* || "$FAIL_STAGE" != build ]]',
    git:`shift 2; case "$1" in rev-parse) cat "$MOCK_ROOT/head";; status) :;; worktree) if [[ "$2" = add ]]; then mkdir -p "$4/dist/assets"; echo NEW_FRONTEND > "$4/dist/index.html"; echo ASSET > "$4/dist/assets/new.js"; fi;; checkout) echo "$3" > "$MOCK_ROOT/head";; *) :;; esac`,
    systemctl:'echo "$*" >> "$MOCK_ROOT/actions"; case "$1" in is-active) cat "$MOCK_ROOT/service";; stop) echo inactive > "$MOCK_ROOT/service";; start) echo active > "$MOCK_ROOT/service";; esac',
    curl:'if [[ "$FAIL_STAGE" = health && "$(cat "$MOCK_ROOT/head")" = "$EXPECTED_COMMIT" ]]; then exit 22; fi; echo \'{"status":"ok"}\''
   }
   for(const [name,code] of Object.entries(mocks))fs.writeFileSync(path.join(bin,name),'#!/bin/bash\nset -e\n'+code+'\n',{mode:0o755})
   let script=fs.readFileSync(new URL('../scripts/apply-employee-points-production.sh',import.meta.url),'utf8');script=script.replace('APP=/opt/kcs-app',`APP=${app}`).replace('DB=/var/lib/kcs/data/kcs-dispatch.db',`DB=${dbPath}`).replace('UPLOADS=/var/lib/kcs/uploads',`UPLOADS=${uploads}`).replaceAll('/var/lib/kcs/data/backups',backupRoot).replace('/var/lock/kcs-deployment.lock',path.join(root,'lock')).replace('/var/tmp/kcs-points-build-XXXXXX',path.join(root,'stage-XXXXXX'))
   const file=path.join(root,'deploy.sh');fs.writeFileSync(file,script)
   const result=spawnSync('bash',[file],{encoding:'utf8',timeout:20000,env:{...process.env,PATH:bin+':'+process.env.PATH,MOCK_ROOT:root,EXPECTED_COMMIT:target,FAIL_STAGE:failure}})
   assert.equal(result.status,failure?1:0,result.stdout+'\n'+result.stderr)
   const actions=fs.readFileSync(path.join(root,'actions'),'utf8');assert.equal(fs.readFileSync(path.join(root,'service'),'utf8').trim(),'active')
   if(failure==='build')assert(!actions.includes('stop kcs-api'))
   else {const backups=fs.readdirSync(backupRoot);assert.equal(backups.length,1);assert(fs.existsSync(path.join(backupRoot,backups[0],'database.sqlite')));assert(fs.existsSync(path.join(backupRoot,backups[0],'uploads.tar.gz')))}
   assert.equal(fs.readFileSync(path.join(root,'head'),'utf8').trim(),failure?previous:target)
   assert.equal(fs.readFileSync(path.join(app,'dist/index.html'),'utf8').trim(),failure?'ORIGINAL FRONTEND':'NEW_FRONTEND')
   const check=new DatabaseSync(dbPath);assert.equal(check.prepare('SELECT amount FROM protected_wages').get().amount,99999);check.close();assert.equal(fs.readFileSync(path.join(uploads,'original.jpg'),'utf8'),'ORIGINAL PROOF')
  }finally{fs.rmSync(root,{recursive:true,force:true})}
 }
})
