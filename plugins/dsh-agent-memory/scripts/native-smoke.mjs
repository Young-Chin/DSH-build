// Standalone acceptance test against the installed DSH CLI. No model or Web server.
import {mkdtemp,mkdir,writeFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';
const home=await realpath(await mkdtemp(join(tmpdir(),'dsh-memory-smoke-')));
const cli=process.env.DSH_CLI||'dsh';const root=dirname(dirname(fileURLToPath(import.meta.url)));
const env={...process.env,DSH_HOME:home,DSH_AGENTS_HOME:join(home,'agents-home'),DSH_CLI:cli};
function run(exe,args,cwd=home){const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});if(r.error||r.status!==0)throw Error((r.error?.message||'exit '+r.status)+' '+r.stdout?.slice(-1000)+' '+r.stderr?.slice(-3000));return r.stdout;}
console.log('临时 DSH_HOME:',home);
run(cli,['--profile','memory-test','--from-default-profile','headless','--dump-config']);
run(process.execPath,[join(root,'install.js'),'--profile','memory-test']);
const dir=join(home,'profiles','memory-test','node_modules','dsh-memory-proof');await mkdir(dir,{recursive:true});
await writeFile(join(dir,'package.json'),JSON.stringify({name:'dsh-memory-proof',type:'module',main:'index.js'}));
await writeFile(join(dir,'index.js'),
  "export const name='dsh-memory-proof';export const inject=['skills','commands','agents','workingDirectory'];export function apply(ctx){(async()=>{await ctx.get('loader')?.await();const cwd=process.cwd();const {agent}=await ctx.agents.create({sessionId:'session-proof-'+Date.now(),meta:{cwd},agentOptions:{}});await agent.whenIdle();const signal=new AbortController().signal;const skill=await ctx.skills.get('agents-md-style',{cwd,scope:agent,signal});const reply=await ctx.commands.execute(agent,'/memory check',[],signal);if(reply?.result?.kind!=='success'||!skill?.content?.includes('200'))throw Error('missing memory skill or command: '+JSON.stringify(reply));console.log('NATIVE_MEMORY_PROOF',skill.provider,reply.result.text);ctx.get('appExit')(0);})().catch(e=>{console.error(e);ctx.get('appExit')(1)});}");
const overlay=join(home,'test-overlay.yml');await writeFile(overlay,'- id: headless-runner\n  disabled: true\n- insert:\n    - id: memory-proof\n      name: dsh-memory-proof\n');
const work=join(home,'project');await mkdir(work);await writeFile(join(work,'AGENTS.md'),'- [P1] **验收**（2026-12-07）：只读。→ [详情](fact.md)\n');await writeFile(join(work,'fact.md'),'# 小结\n');
function prove(){const text=run(cli,['--profile','memory-test','--patch',overlay,'smoke'],work);if(!text.includes('NATIVE_MEMORY_PROOF')||!text.includes('0 个问题'))throw Error(text.slice(-3000));return text;}
const first=prove();if(!first.includes('bundled / dsh-agent-memory'))throw Error(first);console.log(first.slice(first.indexOf('NATIVE_MEMORY_PROOF')).trim());
const local=join(work,'.dsh','skills','agents-md-style');await mkdir(local,{recursive:true});await writeFile(join(local,'SKILL.md'),'---\nname: agents-md-style\ndescription: workspace fixture\n---\n# fixture 200\n');
const second=prove();if(!second.includes('project-dsh'))throw Error(second);console.log(second.slice(second.indexOf('NATIVE_MEMORY_PROOF')).trim());
