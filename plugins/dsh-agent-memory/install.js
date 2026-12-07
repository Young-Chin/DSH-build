import { spawnSync } from 'node:child_process';
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = 'dsh-agent-memory';
const here = dirname(fileURLToPath(import.meta.url));

// The old installer emitted a literal insert row. Never rewrite it: other
// entries, comments, disables and customized config all belong to the user.
// Recognize the canonical top-level GUI override; ambiguous mentions (e.g.
// flow YAML) require review, rather than relying on a partial YAML rewriter.
export function checkLegacy(patch) {
  let ownOverride = false;
  for (const line of patch.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    if (/^\S/.test(line)) {
      ownOverride = /^- id:\s*(?:dsh-agent-memory|'dsh-agent-memory'|"dsh-agent-memory")\s*(?:#.*)?$/.test(line);
      if (ownOverride) continue;
    }
    if (ownOverride && /^  name:/.test(line)) {
      if (/^  name:\s*(?:dsh-agent-memory|'dsh-agent-memory'|"dsh-agent-memory")\s*(?:#.*)?$/.test(line)) continue;
      throw Error('标准 id 上已有其他 name 断言；未安装，请核对目标 profile。');
    }
    if (line.includes(pkg)) throw Error('检测到旧 insert、同名条目或无法判定的引用；未安装。请先按 README 的旧版迁移说明核对，不要删除自定义配置。');
  }
}

async function main([flag, profile, mode, ...extra]) {
  if (flag !== '--profile' || !/^[A-Za-z0-9_-]+$/.test(profile ?? '') ||
      (mode !== undefined && mode !== '--dry-run') || extra.length) {
    throw Error('用法：node install.js --profile <已有 profile> [--dry-run]');
  }
  const configured = process.env.DSH_HOME?.trim() ? process.env.DSH_HOME : join(homedir(), '.dsh');
  const home = resolve(configured.replace(/^~(?=$|[\\/])/, () => homedir()));
  const dir = join(home, 'profiles', profile);
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  const source = await realpath(here);
  const existing = manifest.dependencies?.[pkg];
  if ([manifest.devDependencies, manifest.optionalDependencies, manifest.peerDependencies].some(deps => deps && Object.hasOwn(deps, pkg)) ||
      (existing !== undefined && !(typeof existing === 'string' && existing.startsWith('link:') &&
      await realpath(resolve(dir, existing.slice(5))).catch(() => null) === source))) {
    throw Error('已有不同来源或非普通依赖声明；未安装，请核对目标 profile。');
  }
  const patch = await readFile(join(dir, 'cordis.patch.yml'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return '';
  });
  checkLegacy(patch);
  const args = ['plugin', '--profile', profile, 'add', '--offline', `link:${source}`];
  if (mode === '--dry-run') {
    console.log('预览（未写入）：', JSON.stringify([process.env.DSH_CLI || 'dsh', ...args]));
    return;
  }
  // DSH owns the lock, dependency and ordered bundle selection. Re-adding
  // the same dependency does not select a previously disabled bundle.
  const run = spawnSync(process.env.DSH_CLI || 'dsh', args, { stdio: 'inherit', env: { ...process.env, DSH_HOME: home } });
  if (run.error) throw run.error;
  if (run.status !== 0) throw Error(`DSH 安装失败（${run.status ?? run.signal}），请检查上述诊断。`);
  console.log('DSH 已完成包操作；未改写个人 patch。请到插件管理确认启用状态。');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
