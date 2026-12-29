import {sandboxMode,assertSandboxConfiguration} from './sandboxConfig.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
if(sandboxMode){
  assertSandboxConfiguration()
  globalThis.fetch=async()=>{throw Object.assign(Error('External services are disabled in the test system'),{code:'SANDBOX_EXTERNAL_DISABLED',statusCode:403})}
}else try {
  process.loadEnvFile(path.join(projectDir, '.env'))
} catch (error) {
  if (error?.code !== 'ENOENT') throw error
}
