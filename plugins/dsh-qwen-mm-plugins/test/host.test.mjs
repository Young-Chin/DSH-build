// DSH-build modification: offline runtime regression in an exclusively owned temp directory.
import { strict as assert } from 'node:assert';
import { mkdtemp, writeFile, rm, mkdir, chmod, realpath } from 'node:fs/promises';
import { dirname, join, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { test } from 'node:test';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { apply, Config, CREDENTIAL_REF } from '../lib/index.js';
import { venvTool } from '../lib/util.js';

test('offline host wiring, capability lifecycle and credential rotation', async (t) => {
  const parent = await realpath(tmpdir());
  const root = await mkdtemp(join(parent, 'qmp-test-'));
  const MODELS_FILE = join(root, 'models.json');
  const VENV_DIR = join(root, 'venv');
  const cleanups = [];
  const originalEnv = process.env;
  process.env = { PATH: root, HOME: root, USERPROFILE: root, DSH_HOME: root };
  t.after(async () => {
    process.env = originalEnv;
    for (const cleanup of cleanups) await cleanup();
    t.mock.restoreAll();
    syncBuiltinESMExports();
    assert.equal(dirname(await realpath(root)), parent);
    assert.ok(basename(root).startsWith('qmp-test-'));
    await rm(root, { recursive: true });
  });
  const baseUrl = 'https://gateway.invalid/v1';
  const fetches = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    fetches.push([url, init.headers.Authorization]);
    return { ok: false, status: 503 }; // deterministic catalog fallback
  });
  t.mock.method(childProcess, 'spawnSync', (file, args) => {
    assert.equal(file, venvTool(VENV_DIR, 'python'));
    assert.equal(args[0], '-I');
    return { status: 0 };
  });
  t.mock.method(childProcess, 'spawn', () => { throw Error('unexpected process spawn'); });
  syncBuiltinESMExports();
  await mkdir(dirname(venvTool(VENV_DIR, 'python')), { recursive: true });
  await writeFile(join(VENV_DIR, 'pyvenv.cfg'), 'home = fixture');
  for (const stub of ['api', 'search', 'video-edit', 'video-memory', 'core', 'blender', 'freecad'].map(id => `qwen-mm-plugins-${id}`).concat('python')) {
    const bin = venvTool(VENV_DIR, stub);
    await writeFile(bin, 'fixture');
    await chmod(bin, 0o700);
  }
  // ── 1. Config schema ────────────────────────────────────────────────────────
  const cfg = Config({
    venvPath: VENV_DIR, configFilePath: join(root, 'absent'), baseUrl,
    gitTag: 'qwen-mm-plugins-api-v1.0.3',
    modelsFilePath: MODELS_FILE,
  });
  assert.equal(cfg.serverName, 'qwen-mm-plugins-api');
  assert.equal(cfg.vlModel, 'qwen3.7-plus');
  console.log('[1] Config schema OK');

  // ── shared stub machinery ───────────────────────────────────────────────────
  function makeCtx(initialCredential) {
    const stored = { [CREDENTIAL_REF]: initialCredential ?? '' };
    const onHandlers = {};
    const ctx = {
      logger: console,
      credentials: {
        resolve: async (ref) => (stored[String(ref)] ? { value: stored[String(ref)], source: 'test' } : undefined),
        describe: async (ref) => ({ configured: Boolean(stored[String(ref)]), writable: true }),
        set: async (ref, value) => {
          stored[String(ref)] = value;
          onHandlers['credentials/updated']?.(ref);
        },
      },
      on: (name, cb) => ((onHandlers[name] = cb), () => {}),
      plugin(_entry, config) {
        ctx.lastMount = config;
        ctx.mounts.push(config);
        return { state: 2, dispose: async () => ctx.stopped.push(config) };
      },
      stopped: [],
      effect(fn) {
        cleanups.push(fn());
      },
      skills: { registerProvider: (fn) => (ctx.skillFactory = fn) },
      commands: { register: (cmd) => (ctx.command = cmd) },
      sessionProjections: { register: (unit) => (ctx.projections[unit.key] = unit) },
      lastMount: null,
      mounts: [],
      skillFactory: null,
      command: null,
      projections: {},
    };
    return ctx;
  }

  // ── 2. apply(): credential → MCP mount env, skills, command ─────────────────
  const ctx = makeCtx('sk-test-123');
  await apply(ctx, cfg);
  assert.ok(ctx.lastMount, 'mount happened');
  assert.equal(ctx.lastMount.serverName, 'qwen-mm-plugins-api');
  assert.equal(ctx.lastMount.env.DASHSCOPE_API_KEY, 'sk-test-123');
  assert.equal(ctx.lastMount.env.QWEN_MM_API_VL_MODEL, 'qwen3.7-plus');
  assert.equal(ctx.lastMount.command, venvTool(VENV_DIR, 'qwen-mm-plugins-api'));
  assert.equal(ctx.lastMount.cwd, process.cwd());
  assert.ok(ctx.skillFactory, 'skill provider registered');
  assert.equal(ctx.command.name, 'qwen-mm');
  console.log('[2] apply wiring OK (mount env carries credential + model defaults)');

  // ── 3. bundled skill provider: list + get ───────────────────────────────────
  const provider = ctx.skillFactory();
  const skills = await provider.list();
  assert.ok(skills.length >= 1, 'at least one bundled skill');
  const apiSkill = skills.find((s) => s.name === 'qwen-mm-plugins-api');
  assert.ok(apiSkill, 'qwen-mm-plugins-api skill discovered');
  const def = await provider.get(apiSkill);
  assert.ok(def.content.includes('#'), 'skill body loaded');
  assert.equal(def.provider, 'qwen-mm-plugins');
  console.log('[3] skill provider OK:', skills.map((s) => s.name).join(', '));

  // ── 4. credentials/updated triggers live remount ────────────────────────────
  await ctx.credentials.set(CREDENTIAL_REF, 'sk-test-456');
  await new Promise((r) => setTimeout(r, 450)); // debounce is 200ms
  assert.equal(ctx.lastMount.env.DASHSCOPE_API_KEY, 'sk-test-456', 'remounted child carries the new key');
  console.log('[4] credentials/updated remounts child with new env OK');

  // ── 5. legacy config-file key migration into the credential store ───────────
  const legacy = join(root, 'legacy-config');
  await writeFile(legacy, 'DASHSCOPE_API_KEY=sk-legacy-999\n');
  const ctx2 = makeCtx('');
  await apply(
    ctx2,
    Config({ venvPath: VENV_DIR, configFilePath: legacy, modelsFilePath: MODELS_FILE, baseUrl }),
  );
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(ctx2.lastMount.env.DASHSCOPE_API_KEY, 'sk-legacy-999', 'migrated key reaches the child env');
  console.log('[5] legacy config key migration OK');


  // ── 6. capability projection + command surface ──────────────────────────────
  const ctx3 = makeCtx('sk-test');
  await apply(ctx3, cfg);
  const capsProjection = ctx3.projections['qwen-mm-caps'];
  assert.ok(capsProjection, 'qwen-mm-caps projection registered');
  assert.equal(capsProjection.stateVersion, 2, 'command-lifecycle fold invalidates old projection checkpoints');
  assert.equal(typeof capsProjection.stateSchema.parse, 'function', 'projection state uses a Zod schema');
  assert.equal(typeof capsProjection.wire?.viewSchema.parse, 'function', 'DSH 0.2.2 publishes only via wire');
  const snapshot = capsProjection.init();
  assert.deepEqual(capsProjection.wire.viewSchema.parse(capsProjection.wire.view(snapshot)), snapshot, 'projection snapshot passes its wire schema');
  assert.equal(snapshot.caps.length, 8, '8 capabilities listed');
  const byId = Object.fromEntries(snapshot.caps.map((c) => [c.id, c]));
  assert.equal(byId.api.mounted, true, 'api is mounted by default');
  assert.equal(byId.api.core, true, 'api is the plugin core');
  assert.equal(byId['edu-agent'].skillOnly, true, 'edu-agent is skill-only');
  for (const c of snapshot.caps) {
    assert.equal(typeof c.installed, 'boolean');
    assert.equal(typeof c.mounted, 'boolean');
  }
  const folded = capsProjection.apply(snapshot, { type: 'command/run', data: { name: 'qwen-mm', args: 'caps' } });
  assert.ok(folded !== snapshot, 'command/run event (data.name) re-folds status');
  const notFolded = capsProjection.apply(snapshot, { type: 'command/run', name: 'qwen-mm' });
  assert.equal(notFolded, snapshot, 'wrong event shape does not refold');
  const doneFolded = capsProjection.apply(snapshot, {
    type: 'command/done',
    data: { commandId: 'command-test', kind: 'success' },
  });
  assert.ok(doneFolded !== snapshot, 'command/done re-folds post-effect capability status');
  console.log('[6] capability projection OK (8 caps; built-in command lifecycle re-fold)');

  const capsText = (await ctx3.command.handler({ rawInput: 'caps' })).text;
  for (const id of ['core', 'api', 'search', 'video-memory', 'video-edit', 'blender', 'freecad', 'edu-agent']) {
    assert.ok(capsText.includes(id), `caps output mentions ${id}`);
  }
  const disableApi = await ctx3.command.handler({ rawInput: 'disable api' });
  assert.equal(disableApi.kind, 'error', 'core capability cannot be disabled');
  const installUnknown = await ctx3.command.handler({ rawInput: 'install bogus' });
  assert.equal(installUnknown.kind, 'error', 'unknown capability rejected');
  console.log('[7] command surface OK (caps / disable guard / install guard)');

  // ── 8. the exact flows the user exercised: enable / disable cycles ──────────
  const appended = [];
  const agentStub = { session: { append: (type, data) => appended.push({ type, data }) } };
  // search is "installed but not mounted" in the real venv (binary exists).
  const mountsBefore = ctx3.mounts.length;
  const disableIdle = await ctx3.command.handler({ agent: agentStub, rawInput: 'disable search' });
  assert.equal(disableIdle.kind, 'success');
  assert.ok(disableIdle.text.includes('nothing to disable'), 'disabling an idle capability reports the truth');
  assert.equal(ctx3.mounts.length, mountsBefore, 'no mount churn on idle disable');

  const enableSearch = await ctx3.command.handler({ agent: agentStub, rawInput: 'install search' });
  assert.equal(enableSearch.kind, 'success');
  assert.equal(ctx3.mounts.length, mountsBefore + 1, 'enable mounts the capability server');
  assert.equal(ctx3.mounts[ctx3.mounts.length - 1].serverName, 'qwen-mm-plugins-search');

  const disableLive = await ctx3.command.handler({ agent: agentStub, rawInput: 'disable search' });
  assert.equal(disableLive.kind, 'success');
  assert.ok(disableLive.text.includes('stopped and its tools removed'), 'disabling a mounted capability stops it');
  assert.deepEqual(appended, [], 'plugin never appends out-of-tree event types to the durable session log');
  console.log('[8] enable/disable lifecycle OK (without custom durable events)');

  // ── 9. model configuration card surface ─────────────────────────────────────
  const modelsProjection = ctx3.projections['qwen-mm-models'];
  assert.ok(modelsProjection, 'qwen-mm-models projection registered');
  assert.equal(typeof modelsProjection.wire?.viewSchema.parse, 'function', 'models projection publishes via wire');
  assert.equal(modelsProjection.stateVersion, 2, 'catalog-carrying state bumps the checkpoint version');
  const initialModels = modelsProjection.init();
  assert.deepEqual(initialModels, { vl: 'qwen3.7-plus', omni: 'qwen3.5-omni-plus', options: [], rev: 0 }, 'defaults when no models file exists');
  assert.ok(ctx3.command.input && typeof ctx3.command.input.hint === 'string', 'command declares an input hint so arguments are intercepted by the composer');

  const modelsText = (await ctx3.command.handler({ rawInput: 'model' })).text;
  assert.ok(modelsText.includes('vl=qwen3.7-plus') && modelsText.includes('omni=qwen3.5-omni-plus'), 'model command reports defaults');

  const setVl = await ctx3.command.handler({ rawInput: 'model set vl qwen-vl-max' });
  assert.equal(setVl.kind, 'success', 'model set vl succeeds');
  await new Promise((r) => setTimeout(r, 450)); // remount debounce is 200ms
  assert.equal(ctx3.lastMount.env.QWEN_MM_API_VL_MODEL, 'qwen-vl-max', 'remounted child carries the new VL model');

  const setBad = await ctx3.command.handler({ rawInput: 'model set bogus x' });
  assert.equal(setBad.kind, 'error', 'unknown model kind rejected');
  const setInvalid = await ctx3.command.handler({ rawInput: 'model set vl "bad id!"' });
  assert.equal(setInvalid.kind, 'error', 'invalid model id rejected');

  const afterModels = modelsProjection.apply(initialModels, { type: 'command/done', data: { commandId: 'c', kind: 'success' } });
  assert.equal(afterModels.vl, 'qwen-vl-max', 'models projection re-folds post-effect value');
  console.log('[9] model card surface OK (get/set via command, projection re-fold, live remount)');

  // All and only key-bearing servers rotate, including removal of a credential.
  const local = ['search', 'core', 'blender', 'freecad'];
  const keyed = ['video-memory', 'video-edit'];
  for (const id of [...local, ...keyed]) {
    await ctx3.command.handler({ rawInput: `install ${id}` });
    assert.deepEqual(ctx3.lastMount.env.DASHSCOPE_API_KEY, local.includes(id) ? undefined : 'sk-test');
  }
  for (const value of ['rotated-fixture', '']) {
    const n = ctx3.mounts.length;
    const old = ['api', ...keyed].map(id => ctx3.mounts.findLast(c => c.serverName === `qwen-mm-plugins-${id}`));
    await ctx3.credentials.set(CREDENTIAL_REF, value);
    await new Promise(r => setTimeout(r, 450));
    assert.ok(old.every(c => ctx3.stopped.includes(c)), 'all old key-bearing generations were disposed');
    const next = ctx3.mounts.slice(n);
    assert.deepEqual(next.map(c => c.serverName).sort(), ['api', ...keyed].map(id => `qwen-mm-plugins-${id}`).sort());
    assert.ok(next.every(c => c.env.DASHSCOPE_API_KEY === (value || undefined)));
  }
  assert.ok(fetches.length && fetches.every(([url]) => url === `${baseUrl}/models`));
});
