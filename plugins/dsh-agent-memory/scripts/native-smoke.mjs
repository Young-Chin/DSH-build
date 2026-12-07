// Exercise the real package CLI and the same Host service the GUI toggles.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, writeFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = process.env.DSH_CLI || 'dsh';
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const home = await realpath(await mkdtemp(join(tmpdir(), 'dsh-memory-smoke-')));
const profile = 'memory-test';
const dir = join(home, 'profiles', profile);
const patch = join(dir, 'cordis.patch.yml');
const overlay = join(home, 'proof.yml');
const work = join(home, 'workspace');
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DSH_'))),
  HOME: home, USERPROFILE: home, XDG_CACHE_HOME: join(home, 'cache'), XDG_DATA_HOME: join(home, 'data'),
  XDG_CONFIG_HOME: join(home, 'config'), XDG_STATE_HOME: join(home, 'state'),
  DSH_CLI: cli, DSH_HOME: home, DSH_AGENTS_HOME: join(home, 'agents-home'), MEMORY_SMOKE_HOME: home };
function run(exe, args, mode) {
  const result = spawnSync(exe, args, { cwd: work, env: { ...env, MEMORY_SMOKE_MODE: mode ?? '' },
    encoding: 'utf8', timeout: 90000, maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw Error([result.error?.message ?? `exit ${result.status}`, result.stdout, result.stderr].join('\n').slice(-5000));
  return result.stdout;
}
const install = () => run(process.execPath, [join(root, 'install.js'), '--profile', profile]);
function prove(mode) {
  const text = run(cli, ['--profile', profile, '--patch', overlay, 'smoke'], mode);
  assert.ok(text.includes('NATIVE_MEMORY_PROOF ' + mode), text.slice(-2000));
  console.log('NATIVE_MEMORY_PROOF ' + mode);
}
console.log('临时 DSH_HOME:', home);
await mkdir(work);
run(cli, ['--profile', profile, '--from-default-profile', 'headless', '--dump-config']);
const custom = '# Preserve this comment and unrelated override.\n- id: session-title\n  config: { fallbackMaxWords: 9 }\n';
await writeFile(patch, custom);
install(); install();
assert.equal(await readFile(patch, 'utf8'), custom);
await writeFile(overlay, `- id: headless-runner\n  disabled: true\n- insert:\n    - id: memory-proof\n      name: ${JSON.stringify(join(root, 'scripts', 'proof-plugin.mjs'))}\n`);
await writeFile(join(work, 'AGENTS.md'), '- [P1] **验收**（2026-12-07）：只读。→ [详情](fact.md)\n');
await writeFile(join(work, 'fact.md'), '# 小结\n');
prove('bundled');
const local = join(work, '.dsh', 'skills', 'agents-md-style');
await mkdir(local, { recursive: true });
await writeFile(join(local, 'SKILL.md'), '---\nname: agents-md-style\ndescription: workspace fixture\n---\n# fixture 200\n');
prove('project');
prove('disable-row');
const disabled = await readFile(patch, 'utf8');
install();
assert.equal(await readFile(patch, 'utf8'), disabled);
prove('row-off');
prove('disable-bundle');
install();
assert.equal(await readFile(patch, 'utf8'), disabled);
prove('bundle-off');
