import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir} from 'node:os';
import {readFile,writeFile,stat,rename} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';

const pkg='dsh-agent-memory';
export function addPatch(text) {
  const lines=text.split(/\r?\n/);
  // Only accept the canonical DSH list form. Preserve user overrides verbatim.
  if(lines.some(l=>/^\s*name:\s*['"]?dsh-agent-memory['"]?\s*(?:#.*)?$/.test(l)))return text;
  if(lines.some(l=>/^\s*(?:-\s+)?id:\s*['"]?dsh-agent-memory['"]?\s*(?:#.*)?$/.test(l)))throw Error('插件 id 已被占用；请手工核对。');
  const top=lines.filter(l=>l.trim()&&!l.trimStart().startsWith('#')&&!/^\s/.test(l));
  if(top.length && !(top.length===1 && /^\[\]\s*(#.*)?$/.test(top[0])) && !top.every(l=>l.startsWith('- ')))throw Error('不支持此 patch 结构；请按 README 手工挂载。');
  const nl=text.includes('\r\n')?'\r\n':'\n';
  const base=lines.filter(l=>!/^\[\]\s*(#.*)?$/.test(l)).join(nl).trimEnd();
  return [base,'- insert:', '    - id: '+pkg,'      name: '+pkg,'      config: {}',''].filter((v,i)=>i!==0||v).join(nl);
}
async function main(args){
  const [flag,profile,mode,...rest]=args;
  if(flag!=='--profile'||!/^([a-zA-Z0-9_-]+)$/.test(profile??'')||(mode!==undefined&&mode!=='--dry-run')||rest.length)throw Error('用法: node install.js --profile <已有 profile> [--dry-run]');
  const dir=join(process.env.DSH_HOME||join(homedir(),'.dsh'),'profiles',profile);
  const where=dirname(fileURLToPath(import.meta.url));
  const patch=join(dir,'cordis.patch.yml');
  const source=await readFile(patch,'utf8');const target=addPatch(source);
  const manifest=JSON.parse(await readFile(join(dir,'package.json'),'utf8'));
  const spec='link:'+where;const existing=manifest.dependencies?.[pkg];
  if(existing && existing!==spec)throw Error('已绑定其他来源，请手工核对后再安装。');
  const cli=process.env.DSH_CLI||'dsh';
  if(mode==='--dry-run'){console.log('预览：',profile,existing?'已有本地依赖':'添加本地依赖',source===target?'保留已有 patch':'追加一个插件条目');return;}
  // Always let the host package manager resolve/link the package (no registry download).
  const run=spawnSync(cli,['plugin','--profile',profile,'add','--offline',spec],{stdio:'inherit'});
  if(run.error||run.status!==0)throw Error('DSH 安装依赖失败（可设 DSH_CLI）；未写入插件 patch。');
  if(source!==target){
    if(await readFile(patch,'utf8')!==source)throw Error('patch 已并发变更；依赖已添加，请重试或手工核对。');
    const tmp=patch+'.agent-memory-'+randomUUID();
    await writeFile(tmp,target,{flag:'wx',mode:(await stat(patch)).mode&0o777});await rename(tmp,patch);
  }
  console.log('插件已接线。请在目标 profile 中检查插件状态，再输入 /memory check。');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
