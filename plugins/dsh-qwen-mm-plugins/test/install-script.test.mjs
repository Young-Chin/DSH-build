// Modified by DSH-build: isolate the DSH CLI and verify no profile patch mutation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
test('installer delegates to DSH, refuses legacy rows, never bootstraps uv or rewrites profile files', { skip: process.platform === 'win32' }, async t => {
  const home = await mkdtemp(join(tmpdir(), 'qwen-bundle-install-'));
  const { rm } = await import('node:fs/promises');
  t.after(() => rm(home, {recursive: true, force: true}));
  const dir = join(home, 'profiles', 'test'); await mkdir(dir, {recursive: true});
  const patch = join(dir, 'cordis.patch.yml'), manifest = join(dir, 'package.json');
  const cli = join(home, 'stub-dsh'), log = join(home, 'args');
  await writeFile(cli, `#!${process.execPath}\nrequire('node:fs').writeFileSync(process.env.ARGS,JSON.stringify(process.argv.slice(2)))`, { mode: 0o700 });
  const run = (...args) => spawnSync(process.execPath, [join(root,'install.js'),'--profile','test', ...args], {env: {...process.env, DSH_HOME: home, DSH_CLI: cli, ARGS: log}, encoding: 'utf8'});
  await writeFile(manifest, '{}');
  assert.equal(run('--dry-run').status, 0); await assert.rejects(readFile(log), {code:'ENOENT'});
  assert.equal(run('--offline').status, 0);
  assert.deepEqual(JSON.parse(await readFile(log)), ['plugin','--profile','test','add','--offline',`file:${root}`]);
  await assert.rejects(readFile(patch), {code:'ENOENT'});
  const legacy = "- insert:\n    - id: qwen-mm-plugins\n      name: dsh-qwen-mm-plugins\n";
  await writeFile(patch, legacy); assert.notEqual(run().status, 0);
  assert.equal(await readFile(patch,'utf8'), legacy); assert.equal(await readFile(manifest,'utf8'), '{}');
});
