import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { checkLegacy } from '../install.js';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const pkg = 'dsh-agent-memory';
const spec = 'link:' + await realpath(root);
const legacy = '- insert:\n    - id: dsh-agent-memory\n      name: dsh-agent-memory\n      config: {}\n';
const disabled = '# 留下这条备注\n- id: dsh-agent-memory\n  disabled: true\n';

test('preflight distinguishes a top-level GUI override from old or ambiguous inserts', () => {
  for (const patch of [legacy, legacy.replace('- id: dsh-agent-memory', '- id: custom'),
    legacy.replace('name: dsh-agent-memory', 'name: other'), '- insert: [{ name: "dsh-agent-memory", id: odd }]']) {
    assert.throws(() => checkLegacy(patch), /旧 insert/);
  }
  assert.throws(() => checkLegacy(`- id: ${pkg}\n  name: different\n`), /name 断言/);
  for (const patch of ['[]', '# dsh-agent-memory\n[]', disabled, `- id: ${pkg}\n  name: ${pkg}\n`, disabled.replace(pkg, `"${pkg}"`),
    '- insert:\n    - id: mine\n      name: my-other-plugin\n']) assert.doesNotThrow(() => checkLegacy(patch));
});

async function fixture(manifest, patch) {
  const home = await mkdtemp(join(tmpdir(), 'memory-preflight-'));
  const dir = join(home, 'profiles', 'example');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify(manifest));
  await writeFile(join(dir, 'cordis.patch.yml'), patch);
  const fake = join(home, 'cli.mjs');
  await writeFile(fake, `#!/usr/bin/env node\nimport {writeFileSync,appendFileSync} from 'node:fs';\nwriteFileSync(${JSON.stringify(join(home, 'argv'))},JSON.stringify(process.argv.slice(2)));\nappendFileSync(${JSON.stringify(join(dir, 'cordis.patch.yml'))},'# concurrent editor\\n');\n`, { mode: 0o700 });
  return { home, dir, run: (...args) => spawnSync(process.execPath, [join(root, 'install.js'), '--profile', 'example', ...args],
    { encoding: 'utf8', env: { ...process.env, DSH_CLI: fake, DSH_HOME: home } }) };
}

test('dry run and refusal leave both files untouched and never call DSH', async () => {
  for (const [manifest, patch, args, status] of [[{}, disabled, ['--dry-run'], 0], [{}, legacy, [], 1],
    [{ dependencies: { [pkg]: 'latest' } }, '[]', [], 1], [{ devDependencies: { [pkg]: spec } }, '[]', [], 1]]) {
    const { dir, home, run } = await fixture(manifest, patch);
    const result = run(...args);
    assert.equal(result.status, status, result.stderr);
    assert.equal(await readFile(join(dir, 'cordis.patch.yml'), 'utf8'), patch);
    assert.equal(await readFile(join(dir, 'package.json'), 'utf8'), JSON.stringify(manifest));
    await assert.rejects(readFile(join(home, 'argv')), { code: 'ENOENT' });
  }
});

test('reinstall delegates one official command; no stale write after an overlapping edit', { skip: process.platform === 'win32' }, async () => {
  const { dir, home, run } = await fixture({ dependencies: { [pkg]: spec }, dsh: { profile: { bundles: [] } } }, disabled);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(await readFile(join(home, 'argv'), 'utf8')), ['plugin', '--profile', 'example', 'add', '--offline', spec]);
  assert.equal(await readFile(join(dir, 'cordis.patch.yml'), 'utf8'), disabled + '# concurrent editor\n');
});
