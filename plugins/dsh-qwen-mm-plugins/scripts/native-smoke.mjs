// Opt-in acceptance test for the installed DSH CLI; never start a cloud MCP or a GUI.
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const home = await realpath(await mkdtemp(join(tmpdir(), 'qwen-bundle-smoke-')));
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = process.env.DSH_CLI || 'dsh';
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DSH_'))), HOME: home, USERPROFILE: home, DSH_HOME: home, DSH_AGENTS_HOME: join(home,'agents-home'), QMP_DASHSCOPE_API_KEY: '', DASHSCOPE_API_KEY: '', DSH_CLI: cli };
const profile = ['--profile','qwen-test'];
function run(exe, args) {
  const r = spawnSync(exe, args, { cwd: home, env, encoding: 'utf8', timeout: 60_000, maxBuffer: 8*1024*1024 });
  assert.equal(r.status, 0, [r.error?.message,r.stderr?.slice(-3000),r.stdout?.slice(-3000)].join('\n'));
  return r.stdout;
}
if (process.platform === 'win32') throw Error('This optional stdio stub requires POSIX.');
console.log('Scratch profile:', home);
const baseline = run(cli, [...profile,'--from-default-profile','headless','--dump-config']);
run(process.execPath, [join(root,'install.js'),...profile]);
run(process.execPath, [join(root,'install.js'),...profile,'--offline']);
const dir = join(home,'profiles','qwen-test');
assert.ok(JSON.parse(await readFile(join(dir,'package.json'))).dsh.profile.bundles.includes('dsh-qwen-mm-plugins'));
const venv = join(home, 'stub-venv'); await mkdir(join(venv,'bin'), {recursive:true});
await writeFile(join(venv,'pyvenv.cfg'), 'home = /offline-stub\n');
await writeFile(join(venv,'bin','python'), '#!/bin/sh\nexit 0\n', {mode: 0o700});
// Even a regression selecting the uvx fallback cannot contact the network.
await writeFile(join(venv,'bin','uvx'), '#!/bin/sh\nexit 1\n', {mode: 0o700});
env.PATH = join(venv,'bin') + ':' + env.PATH;
const bin = join(venv,'bin','qwen-mm-plugins-api');
const handshake = join(home, 'tools-listed');
await writeFile(bin, `#!${process.execPath}
const rl = require('node:readline').createInterface({input: process.stdin});
rl.on('line', line => {
  const m = JSON.parse(line);
  if (m.id === undefined) return;
  if (m.method === 'tools/list') require('node:fs').writeFileSync(${JSON.stringify(handshake)}, 'ok');
  const result = m.method === 'initialize'
    ? {protocolVersion: m.params.protocolVersion, serverInfo: {name:'offline-stub',version:'1.0'}, capabilities:{tools:{}}}
    : m.method === 'tools/list' ? {tools:[]} : {};
  console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result}));
});
`); await chmod(bin,0o700);
const proof = join(root, 'scripts','proof-plugin.mjs');
const overlay = join(home,'probe.yml');
await writeFile(overlay, `- id: headless-runner\n  disabled: true\n- id: credentials\n  disabled: false\n- id: qwen-mm-plugins\n  config:\n    venvPath: ${JSON.stringify(venv)}\n    configFilePath: ${JSON.stringify(join(home,'absent-legacy-key'))}\n    baseUrl: 'http://127.0.0.1:1'\n- insert:\n    - id: qwen-smoke-proof\n      name: ${JSON.stringify(proof)}\n`);
assert.match(run(cli,[...profile,'--patch',overlay,'smoke']), /QWEN_NATIVE_OK/);
assert.equal(await readFile(handshake,'utf8'), 'ok');
run(cli,['plugin',...profile,'remove','dsh-qwen-mm-plugins']);
assert.equal(run(cli,[...profile,'--dump-config']),baseline);
console.log('Bundle selected, offline status command exercised, uninstall restored baseline.');
