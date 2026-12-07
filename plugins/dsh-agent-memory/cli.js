import {resolve} from 'node:path';
import {checkMemory} from './lib/check.js';
const [root, cwd, ...extra] = process.argv.slice(2);
if (!root || extra.length || root==='--help') {
  console.error('用法: node cli.js <工作区根> [当前子目录，相对根或绝对路径]');
  process.exitCode = root==='--help'?0:2;
} else {
  try {
    const report = await checkMemory(resolve(root), cwd ? {cwd:resolve(root,cwd)} : {});
    console.log(JSON.stringify(report,null,2));
    process.exitCode = report.issues.length ? 1 : 0;
  } catch {console.error('无法检查：请确认根目录和子目录存在且当前用户可读。');process.exitCode=2;}
}
