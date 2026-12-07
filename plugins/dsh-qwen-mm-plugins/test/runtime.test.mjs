// DSH-build: offline regressions for safe provisioning, platform paths, and extras detection.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, mkdtemp, rm, chmod, symlink, writeFile, readFile, realpath } from 'node:fs/promises';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { Config } from '../lib/index.js';
import { McpChildManager } from '../lib/mcp-child.js';
import { CapabilityManager } from '../lib/capability-manager.js';
import { setupEnv, venvTool } from '../lib/util.js';

async function fixture(t) {
  const parent = await realpath(tmpdir());
  const root = await mkdtemp(join(parent, 'qmp-runtime-'));
  t.after(async () => {
    assert.equal(dirname(await realpath(root)), parent);
    assert.ok(basename(root).startsWith('qmp-runtime-'));
    await rm(root, { recursive: true });
  });
  return root;
}
const ctx = { logger: { warn() {}, info() {} } };
async function binary(root, name) {
  const file = venvTool(root, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, 'test fixture');
  await chmod(file, 0o700);
}

test('never runs uv in existing directories, files, or links; retains user data', async (t) => {
  const root = await fixture(t);
  const user = join(root, 'user');
  await mkdir(user);
  await writeFile(join(user, 'precious'), 'keep');
  const empty = join(root, 'empty');
  await mkdir(empty);
  const paths = [user, empty, join(user, 'precious'), 'relative-venv'];
  if (process.platform !== 'win32') {
    for (const target of [user, join(root, 'absent')]) {
      const link = join(root, `link-${basename(target)}`);
      await symlink(target, link);
      paths.push(link);
    }
  }
  const calls = [];
  for (const venvPath of paths) {
    const child = new McpChildManager(ctx, { venvPath }, null, null, (...args) => calls.push(args), () => 'uv');
    await child.ensureVenv();
    assert.equal(child.spawnSpec().command, 'uvx');
  }
  assert.equal(await readFile(join(user, 'precious'), 'utf8'), 'keep');
  assert.deepEqual(calls, []);
});

test('only one owner provisions a new root; a failed install is not cleared on retry', async (t) => {
  const root = join(await fixture(t), 'parent', 'venv');
  const calls = [];
  const run = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'venv') {
      await writeFile(join(root, 'sentinel'), 'keep partial');
      return { code: 0 };
    }
    return { code: 1, error: 'offline fake failure' };
  };
  const create = () => new McpChildManager(ctx, { venvPath: root, installSource: 'fixture' }, null, null, run, () => 'uv');
  await Promise.all([create().ensureVenv(), create().ensureVenv()]);
  await create().ensureVenv();
  assert.deepEqual(calls, [
    ['uv', 'venv', '--allow-existing', '--python', '>=3.10', root],
    ['uv', 'pip', 'install', '--python', venvTool(root, 'python'), 'fixture[api]'],
  ]);
  assert.equal(await readFile(join(root, 'sentinel'), 'utf8'), 'keep partial');
});

test('default and explicit paths, Windows venv layout, limited setup env', () => {
  assert.equal(basename(Config({}).venvPath), 'qwen-mm-plugins');
  assert.equal(Config({ venvPath: '' }).venvPath, '');
  assert.equal(venvTool('C:\\test', 'python', 'win32'), 'C:\\test\\Scripts\\python.exe');
  assert.equal(venvTool('C:\\test', 'qwen-mm-plugins-api', 'win32'), 'C:\\test\\Scripts\\qwen-mm-plugins-api.exe');
  assert.equal(venvTool('/test', 'python', 'linux'), '/test/bin/python');
  assert.ok(Object.keys(setupEnv()).every(k => !/API_KEY|TOKEN|DSH_|UV_/i.test(k)));
});

test('an entry point alone does not skip installation; a failed post-install probe never mounts', async (t) => {
  const root = await fixture(t);
  const id = 'search';
  await writeFile(join(root, 'pyvenv.cfg'), 'fixture');
  await binary(root, 'python');
  await binary(root, 'qwen-mm-plugins-search');
  let ready = false;
  t.mock.method(childProcess, 'spawnSync', (file, args) => {
    assert.equal(file, venvTool(root, 'python'));
    assert.deepEqual(args.slice(-2), ['requests', 'PySocks']);
    return { status: ready ? 0 : 1 };
  });
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  const mounts = [], runs = [];
  const cap = new CapabilityManager({ ...ctx, plugin(_, cfg) { mounts.push(cfg); return { state: 2 }; } },
    { venvPath: root, installSource: 'fixture' }, () => assert.fail('search must not resolve the DashScope key'),
    async (...args) => { runs.push(args); return { code: 0 }; });
  assert.equal(cap.statusOf(id).installed, false);
  assert.deepEqual(await cap.install(id), { started: true });
  await new Promise(setImmediate);
  assert.match(cap.statusOf(id).installError, /dependencies/);
  assert.equal(mounts.length, 0);
  assert.equal(runs.length, 1);
  ready = true;
  assert.equal((await cap.install(id)).already, true);
  assert.equal(cap.statusOf(id).installed, true);
  assert.deepEqual(mounts[0].env, {});
});

test('optional MCP activation must succeed before publishing mounted status', async (t) => {
  const root = await fixture(t);
  await writeFile(join(root, 'pyvenv.cfg'), 'fixture');
  await binary(root, 'python');
  await binary(root, 'qwen-mm-plugins-blender');
  let resolve, reject, disposed = 0;
  const manager = new CapabilityManager({ ...ctx, plugin(_, cfg) {
    assert.equal(cfg.failOnStartupError, true);
    const ready = new Promise((yes, no) => { resolve = yes; reject = no; });
    return Object.assign(ready, { dispose() { disposed++; } });
  } }, { venvPath: root }, () => ({}), undefined, 30);
  for (const phase of ['reject', 'pending', 'timeout', 'success']) {
    const enabling = manager.install('blender');
    await new Promise(setImmediate);
    assert.equal(manager.statusOf('blender').mounted, false);
    if (phase === 'reject') reject(new Error('initial connection failed'));
    if (phase === 'pending') resolve({ state: 0 });
    if (phase === 'success') resolve({ state: 2 });
    const result = await enabling;
    if (phase === 'success') {
      assert.equal(result.ok, true);
      assert.equal(manager.statusOf('blender').mounted, true);
      assert.equal(manager.statusOf('blender').installError, undefined);
    } else {
      assert.match(result.error, /initial connection failed|did not activate|timed out/);
      assert.equal(manager.statusOf('blender').installError, result.error);
      assert.equal(manager.statusOf('blender').mounted, false);
      if (phase === 'timeout') resolve({ state: 2 }); // late success cannot republish
    }
  }
  assert.equal(disposed, 3);
  await manager.disposeAll();
  assert.equal(disposed, 4);
});
